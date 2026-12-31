// Plain HTTP client (adapted from hotels-reviews-actor). No stealth/impersonation/CAPTCHA.
// Apify DATACENTER proxy on every request when available; per-host min delay; 1 attempt (503 → 1 retry after 2s).
import { Actor, log } from 'apify';
import { ProxyAgent } from 'undici';
import { createPacer } from './reliability.js';

export class BlockedError extends Error { constructor(msg, status) { super(msg); this.name = 'BlockedError'; this.status = status; } }
export const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const BLOCK_STATUS = new Set([401, 403, 405, 429, 430]);
const WAF = /captcha-delivery|cf-chl|challenge-platform|_Incapsula_|px-captcha|The request could not be satisfied/i;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function createHttp({ useProxy = true, minDelayMs = 400 } = {}) {
    let proxyConfig = null;
    for (let i = 0; useProxy && !proxyConfig && i < 2; i++) {
        if (i) await sleep(3000);
        try { proxyConfig = await Actor.createProxyConfiguration({ groups: ['AUTO'] }) || null; } catch (e) { log.warning(`proxy not available: ${e.message}`); }
    }
    const pacer = createPacer(minDelayMs); let session = 0;
    async function request(url, { method = 'GET', headers = {}, body, timeoutMs = 30000, allow404 = false, answers = [], sessionId = null, signal = null, onStart = null } = {}) {
        const host = new URL(url).host;
        await pacer.wait(host); signal?.throwIfAborted(); onStart?.();
        for (let attempt = 0; attempt < 2; attempt++) {
            const dispatcher = proxyConfig ? new ProxyAgent(await proxyConfig.newUrl(sessionId || `s${++session}`)) : undefined;
            let res; let text; const t0 = Date.now(); // the wait for a free slot does not count
            try {
                res = await fetch(url, { method, dispatcher, body, redirect: 'follow', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs),
                    headers: { 'user-agent': UA, 'accept-language': 'en-US,en;q=0.9', accept: '*/*', ...headers } });
                text = await res.text();
            } finally { dispatcher?.destroy().catch(() => {}); } // free sockets/buffers of the one-off proxy agent
            if (res.status === 503 && attempt === 0) { await sleep(2000); continue; }
            if (BLOCK_STATUS.has(res.status) || res.status === 503 || WAF.test(text.slice(0, 5000))) throw new BlockedError(`${host} returned ${res.status}`, res.status);
            if (res.status === 404 && allow404) return { status: 404, text, data: null, url: res.url };
            if (res.status >= 400 && !answers.includes(res.status)) throw new Error(`${host} HTTP ${res.status}`);
            let data = null; try { data = JSON.parse(text); } catch { /* html */ }
            return { status: res.status, text, data, url: res.url, ms: Date.now() - t0 };
        }
        throw new BlockedError(`${host} 503`, 503);
    }
    return { request, slower: () => pacer.slower(), faster: () => pacer.faster(), share: (n) => pacer.share(n), atLeast: (ms) => pacer.atLeast(ms), hasProxy: !!proxyConfig };
}
