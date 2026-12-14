// Phase 0 probe (private). Plain HTTP + Apify DATACENTER proxy only. No stealth, no CAPTCHA, no residential.
// Modes: detect (engine share over homepages), discover (log BE XHR endpoints with plain headless Chromium), google (official-site price check).
import { Actor, log } from 'apify';
import { ProxyAgent } from 'undici';
import { detectFromHtml, bookLinks } from './signatures.js';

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
            calls.push({ url: req.url(), method: req.method(), status: res.status(), ct, post: (req.postData() || '').slice(0, 4000), priceLike: body ? /"(price|amount|rate|total|averageRate|totalPrice)"/i.test(body) : false, body });
        });
        let status = 0; let err = null;
        try { const r = await page.goto(url, { waitUntil: 'networkidle', timeout: 45000 }); status = r?.status() || 0; } catch (e) { err = String(e.message).slice(0, 200); }
        await page.waitForTimeout(4000);
        const html = await page.content().catch(() => '');
        await kv.setValue(`disc_${keyOf(url)}`, { url, status, err, calls });
        await Actor.pushData({ mode, url, status, err, waf: WAF.test(html.slice(0, 20000)), calls: calls.length,
            priceCalls: calls.filter((c) => c.priceLike).map((c) => `${c.method} ${c.url}`.slice(0, 300)) });
        await ctx.close();
    }
    await browser.close();
}

async function google(q) {
    // q = "Hotel Name, City|YYYY-MM-DD|nights"
    const [name, checkIn, nights = '1'] = q.split('|');
    const out = new Date(new Date(checkIn).getTime() + Number(nights) * 864e5).toISOString().slice(0, 10);
    const url = `https://www.google.com/travel/search?q=${encodeURIComponent(name)}&hl=en&gl=ae&curr=USD&checkin=${checkIn}&checkout=${out}&adults=2`;
    const r = await get(url);
    const sorry = /\/sorry\/|unusual traffic/i.test(r.finalUrl + r.text.slice(0, 5000));
    const consent = /consent\.google\./i.test(r.finalUrl);
    const official = (r.text.match(/Official site/gi) || []).length;
    const prices = (r.text.match(/(US\$|\$)\s?\d[\d,]*/g) || []).slice(0, 10);
    await kv.setValue(`g_${keyOf(name)}`, r.text, { contentType: 'text/html' });
    await Actor.pushData({ mode, q, url, status: r.status, finalUrl: r.finalUrl, sorry, consent, officialMentions: official, prices, bytes: r.text.length, ms: r.ms, error: r.error || null });
}

const list = urls.slice(0, maxItems);
log.info(`mode=${mode} items=${list.length} proxy=${!!proxy}`);
if (mode === 'detect') await pool(list, detect);
else if (mode === 'discover') await discover(list);
else if (mode === 'google') { for (const q of list) { await google(q); await new Promise((r) => setTimeout(r, 3000)); } }
await Actor.exit();
