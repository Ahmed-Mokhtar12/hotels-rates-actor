// A normal Chrome for hotel websites that only answer a browser: it opens the hotel's own booking page and reads the data that page loads.
// No proxy, no disguise, no solving of checks: a refusal ends it. Started on first use, because most runs do not need it.
import { log } from 'apify';
import { BlockedError } from './http.js';
import { createPacer } from './reliability.js';

const REFUSED = new Set([401, 403, 405, 429, 430]);
// Not needed for a price: pictures, and the hosts of adverts and visitor statistics. Set on Chrome itself, because request interception switches its cache off.
const ADS = ['*.doubleclick.net', '*.google-analytics.com', '*.googleadservices.com', '*.googlesyndication.com', '*.facebook.net', '*.facebook.com', '*.snapchat.com', '*.pinterest.com', '*.pinimg.com', '*.demdex.net', '*.qualtrics.com', '*.tiktok.com', '*.hotjar.com', '*.clarity.ms', '*.adsrvr.org', '*.bing.com', '*.criteo.com', '*.optimizely.com'];
const ARGS = ['--blink-settings=imagesEnabled=false', `--host-resolver-rules=${ADS.map((h) => `MAP ${h} ~NOTFOUND`).join(', ')}`];

const siteOf = (u) => new URL(u).hostname.split('.').slice(-2).join('.');
const sameSite = (a, b) => { try { return siteOf(a) === siteOf(b); } catch { return false; } };

// The answer, or `other` when it takes longer than ms or fails
const within = async (promise, ms, other) => { let t; try { return await Promise.race([promise, new Promise((r) => { t = setTimeout(r, ms, other); })]); } catch { return other; } finally { clearTimeout(t); } };

export function createBrowser({ maxPages = 1, minDelayMs = 3000, launch = null } = {}) {
    let starting = null; let shared = null; let open = 0; const waiting = []; const pacer = createPacer(minDelayMs); const refusedSites = new Set(); let visits = 0;
    const start = () => (starting ||= (async () => {
        if (launch) return launch();
        const { chromium } = await import('playwright');
        return chromium.launch({ channel: 'chrome', headless: false, args: ARGS });
    })().catch((e) => { starting = null; throw new Error(`Chrome did not start: ${e.message.split('\n')[0]}`); }));
    const enter = async () => { if (open >= maxPages) await new Promise((r) => waiting.push(r)); else open++; };
    const stop = async () => { const b = await starting?.catch(() => null); starting = null; shared = null; if (b) await within(b.close(), 8000, null); };
    const exit = () => { const next = waiting.shift(); if (next) next(); else open--; };

    // wants: name → test(url, method) of the answers to keep. Returns { status, url, answers: { name: { url, sent, data } } } as soon as all of `need` are there, or what came until timeoutMs.
    // need can also be a test of the answers. shown(html, answers): reads the page itself, for sites that send their data another way; its first result ends the wait and comes back as `shown`.
    // quietMs: give up earlier, once the page has stopped changing for that long. scroll: many sites load their scripts only when the page is scrolled.
    async function read(url, { wants = {}, need = Object.keys(wants), shown = null, quietMs = 0, scroll = false, timeoutMs = 45000 }) {
        const enough = typeof need === 'function' ? need : (a) => need.every((k) => a[k]); const missing = (a) => (typeof need === 'function' ? Object.keys(wants) : need).filter((k) => !a[k]); let found = null; let over = false;
        await enter(); let page = null; let timer = null;
        try {
            await pacer.wait(new URL(url).host);
            // Visits already waiting in line when the site refuses must not reach it any more
            if (refusedSites.has(siteOf(url))) throw new BlockedError(`${new URL(url).host} refused earlier in this run`);
            visits++;
            const browser = await start(); const t0 = Date.now();
            // One visitor for the whole run, as a person would be: scripts already loaded are not loaded again
            const context = await (shared ||= browser.newContext({ locale: 'en-US', viewport: { width: 1366, height: 900 } }));
            page = await context.newPage(); const answers = {}; let refusal = null; let wake; const settled = new Promise((r) => { wake = r; });
            const seen = []; // the page's own data calls, for the log when an answer is missing
            page.on('response', async (res) => {
                const q = res.request(); if (/^(xhr|fetch|document)$/.test(q.resourceType()) && sameSite(q.url(), url)) seen.push(`${Math.round((Date.now() - t0) / 1000)}s ${res.status()} ${q.method()} ${q.url().replace(/^https:\/\/[^/]+/, '').replace(/(operationName=\w+).*/, '$1').slice(0, 70)}`);
                const name = Object.keys(wants).find((k) => wants[k](q.url(), q.method())); if (!name) return;
                if (REFUSED.has(res.status())) { refusal = res.status(); wake(); return; }
                if (res.status() >= 400) return;
                try { answers[name] = { url: q.url(), sent: q.postData(), data: await res.json() }; } catch { return; }
                if (!shown && enough(answers)) wake();
            });
            const main = await page.goto(url, { waitUntil: 'commit', timeout: timeoutMs });
            const status = main?.status() || 0;
            if (REFUSED.has(status)) refusal = status;
            if (shown && !refusal && status < 400) (async () => {
                let size = -1; let since = Date.now(); let turns = 0; let loaded = !quietMs; if (!loaded) page.waitForLoadState('load', { timeout: timeoutMs }).then(() => { loaded = true; since = Date.now(); }, () => {}); // while scripts are still on their way, a page that does not change is not finished
                while (!over && !found) {
                    await new Promise((r) => setTimeout(r, 500)); if (scroll && (++turns === 2 || turns === 5)) await within(page.mouse.wheel(0, 500), 2000, null); const html = await within(page.content(), 5000, ''); found = (html && shown(html, answers)) || null;
                    if (html.length !== size) { size = html.length; since = Date.now(); } else if (quietMs && loaded && html && Date.now() - since >= quietMs) break;
                }
                wake();
            })().catch(() => {});
            if (!refusal && status < 400) await Promise.race([settled, new Promise((r) => { timer = setTimeout(r, Math.max(0, timeoutMs - (Date.now() - t0))); })]);
            if (refusal) { refusedSites.add(siteOf(url)); throw new BlockedError(`${new URL(url).host} returned ${refusal}`, refusal); }
            log.debug(`Chrome: ${new URL(url).host} ${status}, ${Object.keys(answers).join('+') || 'nothing'} in ${Date.now() - t0} ms`);
            if (shown ? !found && !quietMs : !enough(answers)) log.info(`${new URL(url).host}: no ${shown ? 'prices' : missing(answers).join(' and ')} from the page (status ${status}, title "${(await within(page.title(), 2000, '')).slice(0, 80)}")`, { calls: seen.slice(-12).join(' | ') });
            return { status, url: page.url(), answers, shown: found };
        } finally { over = true; clearTimeout(timer); const t1 = Date.now(); if (page && await within(page.close(), 8000, 'stuck') === 'stuck') { log.info(`Chrome: a page did not close in ${Date.now() - t1} ms, starting Chrome again`); await stop(); } exit(); }
    }
    return { read, get visits() { return visits; }, close: stop };
}
