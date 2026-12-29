// A normal Chrome for hotel websites that only answer a browser: it opens the hotel's own booking page and reads the data that page loads.
// No proxy, no disguise, no solving of checks: a refusal ends it. Started on first use, because most runs do not need it.
import { log } from 'apify';
import { BlockedError } from './http.js';
import { createPacer } from './reliability.js';

const REFUSED = new Set([401, 403, 405, 429, 430]);
const HEAVY = new Set(['image', 'font', 'media']);
const ADS = /doubleclick|googletagmanager|google-analytics|googleadservices|facebook|snapchat|pinterest|demdex|qualtrics|tiktok|hotjar|clarity\.ms|adsrvr|bing\.com|criteo|optimizely/i;

export function createBrowser({ maxPages = 2, minDelayMs = 3000, launch = null } = {}) {
    let starting = null; let open = 0; const waiting = []; const pacer = createPacer(minDelayMs); let visits = 0;
    const start = () => (starting ||= (async () => {
        if (launch) return launch();
        const { chromium } = await import('playwright');
        return chromium.launch({ channel: 'chrome', headless: false });
    })().catch((e) => { starting = null; throw new Error(`Chrome did not start: ${e.message.split('\n')[0]}`); }));
    const enter = async () => { if (open >= maxPages) await new Promise((r) => waiting.push(r)); else open++; };
    const exit = () => { const next = waiting.shift(); if (next) next(); else open--; };

    // wants: name → test(url, method) of the answers to keep. Returns { status, url, answers: { name: { url, sent, data } } } as soon as all of `need` are there, or what came until timeoutMs.
    async function read(url, { wants, need = Object.keys(wants), timeoutMs = 45000 }) {
        await enter(); let context = null;
        try {
            await pacer.wait(new URL(url).host); visits++;
            const browser = await start(); const t0 = Date.now();
            context = await browser.newContext({ locale: 'en-US', viewport: { width: 1366, height: 900 } });
            await context.route('**/*', (r) => (HEAVY.has(r.request().resourceType()) || ADS.test(new URL(r.request().url()).hostname) ? r.abort() : r.continue()).catch(() => {}));
            const page = await context.newPage(); const answers = {}; let refusal = null; let wake; const settled = new Promise((r) => { wake = r; });
            page.on('response', async (res) => {
                const q = res.request(); const name = Object.keys(wants).find((k) => wants[k](q.url(), q.method())); if (!name) return;
                if (REFUSED.has(res.status())) { refusal = res.status(); wake(); return; }
                if (res.status() >= 400) return;
                try { answers[name] = { url: q.url(), sent: q.postData(), data: await res.json() }; } catch { return; }
                if (need.every((k) => answers[k])) wake();
            });
            const main = await page.goto(url, { waitUntil: 'commit', timeout: timeoutMs });
            const status = main?.status() || 0;
            if (REFUSED.has(status)) refusal = status;
            if (!refusal && status < 400) await Promise.race([settled, new Promise((r) => { setTimeout(r, Math.max(0, timeoutMs - (Date.now() - t0))).unref?.(); })]);
            if (refusal) throw new BlockedError(`${new URL(url).host} returned ${refusal}`, refusal);
            log.debug(`Chrome: ${new URL(url).host} ${status}, ${Object.keys(answers).join('+') || 'nothing'} in ${Date.now() - t0} ms`);
            return { status, url: page.url(), answers };
        } finally { await context?.close().catch(() => {}); exit(); }
    }
    return { read, get visits() { return visits; }, close: async () => { const b = await starting?.catch(() => null); starting = null; await b?.close().catch(() => {}); } };
}
