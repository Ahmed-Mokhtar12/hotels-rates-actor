// Phase 0 probe (private). Plain HTTP + Apify DATACENTER proxy only. No stealth, no CAPTCHA, no residential.
// Modes: detect (engine share over homepages), discover (log BE XHR endpoints with plain headless Chromium), google (official-site price check).
import { Actor, log } from 'apify';
import { ProxyAgent } from 'undici';
import { detectFromHtml, bookLinks } from './signatures.js';
import { replayOne } from './replay.js';
import { brand } from './brand.js';
import { googleUrl, parseGooglePage, entityKeys, entityPricesUrl } from './google.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const WAF = /(cf-chl|challenge-platform|Attention Required|captcha|px-captcha|_Incapsula_|akamai.*denied|Access Denied|datadome)/i;

await Actor.init();
const input = (await Actor.getInput()) || {};
const { mode = 'detect', urls = [], maxItems = 200, useProxy = true, concurrency = 6 } = input;
const proxy = useProxy ? await Actor.createProxyConfiguration({ groups: ['AUTO'] }).catch(() => null) : null;
const kv = await Actor.openKeyValueStore();
let n = 0;
const keyOf = (s) => s.replace(/^https?:\/\//, '').replace(/[^\w.-]+/g, '_').slice(0, 200);

async function get(url, { timeoutMs = 25000 } = {}) {
    const dispatcher = proxy ? new ProxyAgent(await proxy.newUrl(`p${++n}`)) : undefined;
    const t = Date.now();
    try {
        const res = await fetch(url, { dispatcher, redirect: 'follow', signal: AbortSignal.timeout(timeoutMs),
            headers: { 'user-agent': UA, 'accept-language': 'en-US,en;q=0.9', accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8' } });
        const text = await res.text();
        return { status: res.status, finalUrl: res.url, text, ms: Date.now() - t, waf: WAF.test(text.slice(0, 20000)) };
    } catch (e) {
        return { status: 0, finalUrl: url, text: '', ms: Date.now() - t, error: String(e.message || e).slice(0, 200) };
    }
}

async function pool(items, fn) {
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
        while (i < items.length) { const it = items[i++]; try { await fn(it); } catch (e) { log.warning(`${it}: ${e.message}`); } }
    }));
}

async function detect(url) {
    const home = await get(url);
    const row = { mode, url, status: home.status, finalUrl: home.finalUrl, ms: home.ms, bytes: home.text.length, waf: home.waf, error: home.error || null, hop: 0, engines: [], chain: null };
    if (home.text) {
        let d = detectFromHtml(home.text, home.finalUrl);
        row.engines = d.engines; row.chain = d.chain;
        if (!d.engines.length) {
            for (const link of bookLinks(home.text, home.finalUrl).slice(0, 2)) {
                const fromLink = detectFromHtml(link, link);
                if (fromLink.engines.length) { row.engines = fromLink.engines.map((e) => ({ ...e, beUrl: e.beUrl || link })); row.hop = 1; break; }
                if (new URL(link).host !== new URL(home.finalUrl).host) continue;
                const p = await get(link);
                d = detectFromHtml(p.text, p.finalUrl);
                if (d.engines.length || d.chain) { row.engines = d.engines; row.chain = row.chain || d.chain; row.hop = 1; row.hopUrl = link; break; }
            }
        }
    }
    await Actor.pushData(row);
}

async function discover(urls) {
    const { chromium } = await import('playwright');
    const proxyUrl = proxy ? await proxy.newUrl('disc') : null;
    const p = proxyUrl ? new URL(proxyUrl) : null;
    const browser = await chromium.launch({ headless: true, proxy: p ? { server: `${p.protocol}//${p.host}`, username: decodeURIComponent(p.username), password: decodeURIComponent(p.password) } : undefined });
    for (const url of urls) {
        const ctx = await browser.newContext({ userAgent: UA, locale: 'en-US' });
        const page = await ctx.newPage();
        const calls = [];
        page.on('response', async (res) => {
            const req = res.request();
            if (!['xhr', 'fetch'].includes(req.resourceType())) return;
            const ct = res.headers()['content-type'] || '';
            let body = null;
            if (/json|text\/plain|graphql/.test(ct)) { try { body = (await res.text()).slice(0, 40000); } catch { /* gone */ } }
            let hdrs = null; try { hdrs = await req.allHeaders(); } catch { /* none */ }
            calls.push({ hdrs, url: req.url(), method: req.method(), status: res.status(), ct, post: (req.postData() || '').slice(0, 4000), priceLike: body ? /"(price|amount|rate|total|averageRate|totalPrice)"/i.test(body) : false, body });
        });
        let status = 0; let err = null;
        try { const r = await page.goto(url, { waitUntil: input.waitUntil || 'networkidle', timeout: 45000 }); status = r?.status() || 0; } catch (e) { err = String(e.message).slice(0, 200); }
        await page.waitForTimeout(input.waitMs || 4000);
        let clicked = null; const navs = [];
        page.on('framenavigated', (f) => { if (f === page.mainFrame()) navs.push(f.url()); });
        if (input.clickText) {
            try {
                for (const re of [].concat(input.clickText)) {
                    const loc = page.getByText(new RegExp(re, 'i')).filter({ visible: true }).first();
                    if (await loc.count()) { clicked = re; await loc.click({ timeout: 8000 }); await page.waitForTimeout(input.waitMs || 12000); }
                }
            } catch (e) { err = (err ? `${err} | ` : '') + `click: ${String(e.message).slice(0, 150)}`; }
        }
        const html = await page.content().catch(() => '');
        await kv.setValue(`disc_${keyOf(url)}`, { url, status, err, clicked, navs, finalUrl: page.url(), calls });
        if (input.saveHtml) await kv.setValue(`html_${keyOf(url)}`, html, { contentType: 'text/html' });
        await Actor.pushData({ mode, url, status, err, clicked, finalUrl: page.url(), navs, waf: WAF.test(html.slice(0, 20000)), calls: calls.length,
            priceCalls: calls.filter((c) => c.priceLike).map((c) => `${c.method} ${c.url}`.slice(0, 300)) });
        await ctx.close();
    }
    await browser.close();
}

async function google(q) {
    // q = "Hotel Name, City|YYYY-MM-DD|nights"
    const [name, checkIn = '2027-01-08', nights = '1'] = q.startsWith('http') ? [q] : q.split('|');
    const out = new Date(new Date(checkIn).getTime() + Number(nights) * 864e5).toISOString().slice(0, 10);
    const url = q.startsWith('http') ? q : `https://www.google.com/travel/search?q=${encodeURIComponent(name)}&hl=en&gl=ae&curr=USD&checkin=${checkIn}&checkout=${out}&adults=2`;
    const r = await get(url);
    const sorry = /\/sorry\/|unusual traffic/i.test(r.finalUrl + r.text.slice(0, 5000));
    const consent = /consent\.google\./i.test(r.finalUrl);
    const official = (r.text.match(/Official site/gi) || []).length;
    const defaultDays = (r.text.match(/data-default-days="([^"]+)"/) || [])[1] || null;
    const prices = (r.text.match(/(US\$|\$)\s?\d[\d,]*/g) || []).slice(0, 10);
    await kv.setValue(`g_${keyOf(name)}`, r.text, { contentType: 'text/html' });
    await Actor.pushData({ mode, q, url, status: r.status, finalUrl: r.finalUrl, sorry, consent, officialMentions: official, defaultDays, prices, bytes: r.text.length, ms: r.ms, error: r.error || null });
}


async function render(urls) {
    // Rendered detection: JS-loaded widgets/iframes. Plain headless Chromium, no stealth. Images/fonts/media blocked.
    const { chromium } = await import('playwright');
    const proxyUrl = proxy ? await proxy.newUrl('rnd') : null;
    const p = proxyUrl ? new URL(proxyUrl) : null;
    const browser = await chromium.launch({ headless: true, proxy: p ? { server: `${p.protocol}//${p.host}`, username: decodeURIComponent(p.username), password: decodeURIComponent(p.password) } : undefined });
    async function visit(ctx, url) {
        const page = await ctx.newPage();
        const seen = [];
        await page.route('**/*', (r) => (['image', 'font', 'media'].includes(r.request().resourceType()) ? r.abort() : r.continue()));
        page.on('request', (r) => seen.push(r.url()));
        let status = 0; let err = null;
        try { const r = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 }); status = r?.status() || 0; await page.waitForTimeout(6000); } catch (e) { err = String(e.message).slice(0, 150); }
        const html = await page.content().catch(() => '');
        const frames = page.frames().map((f) => f.url());
        await page.close();
        return { status, err, html, blob: [...seen, ...frames].join('\n') + '\n' + html, finalUrl: page.url() };
    }
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(concurrency, urls.length) }, async () => {
        while (i < urls.length) {
            const url = urls[i++];
            const ctx = await browser.newContext({ userAgent: UA, locale: 'en-US' });
            try {
                const v = await visit(ctx, url);
                let d = detectFromHtml(v.blob, url); let hop = 0; let hopUrl = null;
                if (!d.engines.length && v.html) {
                    for (const link of bookLinks(v.html, url).slice(0, 2)) {
                        const fl = detectFromHtml(link, link);
                        if (fl.engines.length) { d = fl; hop = 1; hopUrl = link; break; }
                        try { if (new URL(link).host !== new URL(url).host) continue; } catch { continue; }
                        const v2 = await visit(ctx, link);
                        const d2 = detectFromHtml(v2.blob, link);
                        if (d2.engines.length || d2.chain) { d = { ...d2, chain: d.chain || d2.chain }; hop = 1; hopUrl = link; break; }
                    }
                }
                await Actor.pushData({ mode, url, status: v.status, err: v.err, waf: WAF.test(v.html.slice(0, 20000)), hop, hopUrl, chain: d.chain, engines: d.engines });
            } catch (e) { log.warning(`${url}: ${e.message}`); }
            await ctx.close();
        }
    }));
    await browser.close();
}

async function replay(targets) {
    const stays = (input.stays || []);
    const req = async (url, opt = {}) => {
        const dispatcher = proxy ? new ProxyAgent(await proxy.newUrl(`r${++n}`)) : undefined;
        const t0 = Date.now();
        try {
            const res = await fetch(url, { method: opt.method || 'GET', body: opt.body, dispatcher, signal: AbortSignal.timeout(30000),
                headers: { 'user-agent': UA, 'accept-language': 'en-US,en;q=0.9', accept: 'application/json, text/plain, */*', ...(opt.headers || {}) } });
            const text = await res.text();
            let data = null; try { data = JSON.parse(text); } catch { /* html */ }
            const blocked = [401, 403, 429, 430].includes(res.status) || /captcha-delivery|cf-chl|_Incapsula_|px-captcha/i.test(text.slice(0, 5000));
            return { status: res.status, text, data, blocked, ms: Date.now() - t0 };
        } catch (e) { return { status: 0, text: '', data: null, blocked: false, ms: Date.now() - t0, error: String(e.message).slice(0, 150) }; }
    };
    for (const t of targets) {
        for (const st of stays) {
            const out = await replayOne(t, st, req).catch((e) => ({ cls: 'error', note: e.message }));
            const key = `rp_${t.engine}_${t.hotel || t.code}_${st.ci}_${st.adults}a${st.children.length}c`;
            if (out.r?.text) await kv.setValue(keyOf(key), out.r.text, { contentType: 'application/json' });
            await Actor.pushData({ mode, engine: t.engine, target: t.hotel || t.code, pid: t.pid || null, ci: st.ci, adults: st.adults, children: st.children.length,
                cls: out.cls, n: out.n ?? null, sample: out.sample || null, status: out.r?.status ?? null, ms: out.r?.ms ?? null, bytes: out.r?.text?.length ?? 0, note: out.note || out.r?.error || null });
            await new Promise((r) => setTimeout(r, 700));
        }
    }
}

async function chains(qs) {
    // qs: [{chain, city, q, brand}] → Google city search → top entities → entity Prices page → official offer + provider.
    const ci = input.checkIn || '2027-02-10'; const co = input.checkOut || '2027-02-12'; const perQuery = input.perQuery || 5;
    const brandOf = (re) => new RegExp(re, 'i');
    await pool(qs, async (c) => {
        const s = await get(googleUrl({ query: c.q, checkIn: ci, checkOut: co }));
        const sorry = /\/sorry\/|unusual traffic/i.test(s.finalUrl + s.text.slice(0, 5000));
        const keys = sorry ? [] : entityKeys(s.text).slice(0, perQuery);
        if (!keys.length) { await Actor.pushData({ mode, chain: c.chain, city: c.city, q: c.q, kind: 'search', status: s.status, sorry, entities: 0 }); return; }
        for (const key of keys) {
            await new Promise((r) => setTimeout(r, 1500));
            const r = await get(entityPricesUrl(key, { checkIn: ci, checkOut: co }));
            const pg = parseGooglePage(r.text || '');
            const off = pg.offers.find((o) => o.official) || null;
            const otas = pg.offers.filter((o) => !o.official && o.nightlyInclTax).map((o) => o.nightlyInclTax);
            const nameIsBrand = brandOf(c.brand).test(pg.entityName || '');
            await kv.setValue(keyOf(`ch_${c.chain}_${key}`), r.text || '', { contentType: 'text/html' });
            await Actor.pushData({ mode, chain: c.chain, city: c.city, key, kind: 'entity', status: r.status, gstatus: pg.status, entityName: pg.entityName, nameIsBrand,
                website: pg.website, officialProvider: off?.provider || null, officialNightly: off?.nightlyInclTax ?? null, providerIsBrand: off ? brandOf(c.prov || c.brand).test(off.provider || '') : false, websiteIsBrand: brandOf(c.prov || c.brand).test(pg.website || ''),
                otaMin: otas.length ? Math.min(...otas) : null, offers: pg.offers.length, providers: pg.offers.map((o) => o.provider).slice(0, 12) });
        }
        await new Promise((r) => setTimeout(r, 1000));
    });
}

const list = urls.slice(0, maxItems);
log.info(`mode=${mode} items=${list.length} proxy=${!!proxy}`);
if (mode === 'detect') await pool(list, detect);
else if (mode === 'discover') await discover(list);
else if (mode === 'render') await render(list);
else if (mode === 'brand') await brand(input.items || [], { concurrency, waitMs: input.waitMs });
else if (mode === 'chains') await chains(input.queries || []);
else if (mode === 'replay') await replay(input.targets || []);
else if (mode === 'post') { // one plain data request per address, nothing borrowed from a browser visit; a refusal is not tried again
    for (const it of input.items || []) {
        const res = await fetch(it.url, { method: 'POST', body: JSON.stringify(it.body), signal: AbortSignal.timeout(30000), headers: { 'content-type': 'application/json', accept: 'application/json' } }).catch((e) => ({ status: 0, text: async () => String(e.message) }));
        const text = await res.text(); log.info(`${res.status} ${it.url} ${text.length}`); await kv.setValue(keyOf(it.url), `${res.status}\n${text}`, { contentType: 'text/plain' });
    }
}
else if (mode === 'fetch') { for (const u of list) { const r = await get(u, { timeoutMs: 60000 }); log.info(`${r.status} ${u} ${r.text.length}`); await kv.setValue(keyOf(u), `${r.status} ${r.finalUrl}\n${r.text}`, { contentType: 'text/plain' }); } }
else if (mode === 'google') { for (const q of list) { await google(q); await new Promise((r) => setTimeout(r, 3000)); } }
await Actor.exit();
