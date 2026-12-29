// Brand-site check: does the hotel's own booking page answer an ordinary visitor from Apify's own address?
// One plain HTTP request and one visit with a normal Chrome. No proxy, no residential addresses, no stealth, no CAPTCHA solving,
// no changed browser identity. A refusal is recorded and not asked again.
import { Actor, log } from 'apify';
import { robotsAllows } from './robots.js';

const TRACK = /^(utm_|cm_mmc|cid$|src$|gclid|ssob|iata|trso|mc$|meta$|pmf$|gpa$|gmp$|gal$|subchan|userlistid|clk|tt_|s_is_ad|campaign|merchantid|sourceid|partnerId|user_?listid|clickid|wt\.)/i;
export function clean(url) { const u = new URL(url); for (const k of [...u.searchParams.keys()]) if (TRACK.test(k)) u.searchParams.delete(k); return u.href; }
const WALL = /access denied|pardon our interruption|captcha|px-captcha|cf-chl|just a moment|attention required|datadome|awswaf|unusual traffic|_Incapsula_|kpsdk|request unsuccessful|verify you are (a )?human|bot detection|reference&#32;&#35;/i;
const LINKERS = /derbysoftca|triptease|secure-hotel-tracker|koddi|doubleclick|ireshotels|metro-booking|mirai\.com\/Forwarder|backhotelengine\.com\/hpa/i;

async function hops(url) {
    const chain = [url]; let cur = url;
    for (let i = 0; i < 6 && LINKERS.test(cur); i++) {
        const r = await fetch(cur, { redirect: 'manual', signal: AbortSignal.timeout(20000) });
        let next = r.headers.get('location');
        if (!next) { const t = await r.text(); next = (t.match(/(?:location(?:\.href)?\s*=\s*|url=)["']?(https?:[^"'\s>]+)/i) || [])[1]; }
        if (!next) break;
        cur = new URL(next.replace(/&amp;/g, '&'), cur).href; chain.push(cur);
    }
    return chain;
}
const moneyRe = /(?:AED|SAR|USD|EUR|GBP|QAR|US\$|\$|€|£)\s?\d[\d,.]*|\d[\d,.]*\s?(?:AED|SAR|USD|EUR|GBP|QAR)\b/g;

export async function brand(items, { concurrency = 3, waitMs = 12000 } = {}) {
    const { chromium } = await import('playwright');
    const kv = await Actor.openKeyValueStore();
    const browser = await chromium.launch({ channel: 'chrome', headless: false }).catch(() => chromium.launch({ headless: false }));
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
        while (i < items.length) {
            const n = i++; const it = items[n]; const row = { mode: 'brand', id: it.id, hotel: it.hotel || null };
            const key = `b_${it.id}`.replace(/[^\w.-]+/g, '_');
            try {
                const path = it.resolve ? await hops(it.url) : [it.url];
                row.hops = path.map((x) => x.slice(0, 600)); row.url = clean(path[path.length - 1]);
                const host = new URL(row.url).origin;
                try { const r = await fetch(`${host}/robots.txt`, { signal: AbortSignal.timeout(15000) }); const t = await r.text(); row.robots = r.status; if (r.status === 200 && !/<html/i.test(t.slice(0, 500))) { const a = robotsAllows(t, row.url); row.robotsAllowed = a.allowed; row.robotsRule = a.rule; } await kv.setValue(`${key}_robots`, t.slice(0, 60000), { contentType: 'text/plain' }); } catch (e) { row.robots = String(e.cause?.code || e.message).slice(0, 80); }
                if (row.robotsAllowed === false && !it.robotsOk) { row.skipped = 'robots.txt'; await Actor.pushData(row); continue; }
                if (it.http !== false) try {
                    const t0 = Date.now(); const r = await fetch(row.url, { signal: AbortSignal.timeout(25000), headers: { accept: 'text/html,application/xhtml+xml', 'accept-language': 'en-US,en;q=0.9' } }); const t = await r.text();
                    row.http = { status: r.status, bytes: t.length, ms: Date.now() - t0, wall: WALL.test(t.slice(0, 30000)), money: [...new Set(t.match(moneyRe) || [])].slice(0, 8), final: r.url.slice(0, 300) };
                    await kv.setValue(`${key}_http`, t.slice(0, 3e6), { contentType: 'text/plain' });
                } catch (e) { row.http = { error: String(e.cause?.code || e.message).slice(0, 120) }; }
                const ctx = await browser.newContext({ locale: 'en-US', viewport: { width: 1366, height: 900 } }); let page = await ctx.newPage(); const calls = [];
                // A click may lead to a page that robots.txt closes (often the booking page itself): stop there and record it.
                const rules = new Map();
                const mayOpen = async (u) => { const o = new URL(u).origin; if (!rules.has(o)) rules.set(o, fetch(`${o}/robots.txt`, { signal: AbortSignal.timeout(10000) }).then(async (r) => (r.status === 200 ? r.text() : '')).then((t) => (/<html/i.test(t.slice(0, 500)) ? '' : t)).catch(() => '')); return robotsAllows(await rules.get(o), u).allowed; };
                await ctx.route('**/*', async (r) => {
                    const q = r.request(); const type = q.resourceType();
                    if (it.light && ['image', 'font', 'media'].includes(type)) return r.abort();
                    if (type === 'document' && !it.robotsOk && /^https?:/.test(q.url()) && !q.frame().parentFrame() && !(await mayOpen(q.url()))) { (row.navBlocked ||= []).push(q.url().slice(0, 500)); return r.abort(); }
                    return r.continue();
                });
                ctx.on('response', async (res) => {
                    const q = res.request(); if (!['xhr', 'fetch', 'document'].includes(q.resourceType())) return;
                    const c = { url: q.url().slice(0, 900), method: q.method(), status: res.status(), type: q.resourceType(), ct: res.headers()['content-type'] || '' }; calls.push(c);
                    if (/json|graphql/.test(c.ct)) { try { const b = await res.text(); c.bytes = b.length; c.price = /"(?:[\w]*(?:price|amount|rate|total)[\w]*)"\s*:\s*"?\d/i.test(b); if (c.price) c.body = b.slice(0, 400000); c.post = (q.postData() || '').slice(0, 3000); } catch { /* gone */ } }
                });
                try { const r = await page.goto(row.url, { waitUntil: 'domcontentloaded', timeout: 45000 }); row.status = r?.status() || 0; row.statuses = [row.status]; } catch (e) { row.err = String(e.message).slice(0, 150); }
                const t1 = Date.now();
                const priced = async () => { for (let k = 0; k < (it.waitMs || waitMs) / 500; k++) { await page.waitForTimeout(500); const t = await page.evaluate(() => document.body?.innerText || '').catch(() => ''); if (new Set(t.match(moneyRe) || []).size >= (it.min || 3)) return true; } return false; };
                let ok = false;
                if (!it.click) ok = await priced();
                else {
                    await page.waitForTimeout(5000); row.clicks = [];
                    for (const re of it.click) {
                        try {
                            const loc = (re.startsWith('css=') ? page.locator(re.slice(4)) : page.locator('a,button,[role=button],input[type=submit]').filter({ hasText: new RegExp(re, 'i') })).filter({ visible: true }).first();
                            if (!(await loc.count())) { row.clicks.push(`no ${re}`); continue; }
                            const pop = ctx.waitForEvent('page', { timeout: 6000 }).catch(() => null);
                            await loc.click({ timeout: 6000 }); const np = await pop; if (np) page = np;
                            await page.waitForTimeout(3500); row.clicks.push(`${re} -> ${page.url().slice(0, 400)}`);
                        } catch (e) { row.clicks.push(`${re}: ${String(e.message).slice(0, 80)}`); }
                    }
                    ok = await priced();
                }
                row.msToPrice = ok ? Date.now() - t1 : null; if (ok) await page.waitForTimeout(1500);
                if (it.click) row.buttons = [...new Set(await page.evaluate(() => [...document.querySelectorAll('a,button,[role=button],input[type=submit]')].filter((b) => b.offsetParent).map((b) => (b.innerText || b.value || b.getAttribute('aria-label') || '').trim().slice(0, 40)).filter(Boolean)).catch(() => []))].slice(0, 60);
                const html = await page.content().catch(() => ''); const plain = await page.evaluate(() => document.body?.innerText || '').catch(() => '');
                // Booking pages made of web components keep their rooms in shadow roots, which innerText leaves out.
                const inside = await page.evaluate(() => { const out = []; const walk = (n) => { for (const e of n.querySelectorAll('*')) if (e.shadowRoot) { for (const c of e.shadowRoot.children) if (c.innerText && !/^(style|script)$/i.test(c.tagName)) out.push(c.innerText); walk(e.shadowRoot); } }; walk(document); return out.join('\n'); }).catch(() => ''); const text = inside ? `${plain}\n${inside}` : plain;
                row.finalUrl = page.url().slice(0, 500); row.title = await page.title().catch(() => ''); row.textLen = text.length;
                row.wall = WALL.test(text.slice(0, 5000)) || WALL.test(row.title || '');
                row.money = [...new Set(text.match(moneyRe) || [])].slice(0, 12);
                row.priceCalls = calls.filter((c) => c.price).map((c) => `${c.status} ${c.method} ${c.url.slice(0, 220)}`).slice(0, 12);
                row.refused = calls.filter((c) => [401, 403, 429].includes(c.status)).map((c) => `${c.status} ${c.url.slice(0, 120)}`).slice(0, 6);
                row.book = [...new Set(await page.evaluate(() => [...document.querySelectorAll('a[href]')].map((a) => a.href).filter((h) => /book|reserv|synxis|availab|rate/i.test(h))).catch(() => []))].slice(0, 12).map((x) => x.slice(0, 300));
                await kv.setValue(`${key}_text`, text.slice(0, 300000), { contentType: 'text/plain' });
                await kv.setValue(`${key}_html`, html.slice(0, 3e6), { contentType: 'text/plain' });
                await kv.setValue(`${key}_calls`, calls);
                const shot = await page.screenshot({ type: 'jpeg', quality: 50 }).catch(() => null); if (shot) await kv.setValue(`${key}_shot`, shot, { contentType: 'image/jpeg' });
                await ctx.close();
            } catch (e) { row.err = String(e.message).slice(0, 200); }
            log.info(`${row.id}: http ${row.http?.status ?? row.http?.error} browser ${row.status} wall ${row.wall} money ${row.money?.length || 0} priceCalls ${row.priceCalls?.length || 0}`);
            await Actor.pushData(row);
        }
    }));
    await browser.close();
}
