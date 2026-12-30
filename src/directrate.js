import { createGuard } from './reliability.js';

// directrate.dev chain-rate API (paid, key in env DIRECTRATE_API_KEY). Brand-direct rates for 11 chains.
// Docs: https://directrate.dev/llms.txt. Billing: X-Credits-Charged per response; /hotels 1 credit, /compset 0.25/hotel (min 1).
const BASE = 'https://api.directrate.dev/v1';
// shop weight per chain (credits); a 1-credit shop is used to get the public rate when a comp set returns only the member rate
export const DR_SHOP_CREDITS = { marriott: 1, hilton: 1, hyatt: 1, ihg: 1, choice: 1, melia: 1, premierinn: 1, iprefer: 1, radisson: 3, bestwestern: 5, wyndham: 6 };
// Chains whose group answer holds the member rate only (seen 30 Dec 2026). One call per hotel gives the public and the member rate together.
export const DR_MEMBER_ONLY = new Set(['marriott']);
// one hotel in a comp set (credits, at least 1 per call)
export const compsetCredits = (chain, n) => Math.max(1, n * ({ radisson: 0.5, bestwestern: 0.5, wyndham: 0.5 }[chain] || 0.25));
export const DR_CHAINS = { marriott: 'marriott', hilton: 'hilton', hyatt: 'hyatt', ihg: 'ihg', wyndham: 'wyndham', choice: 'choice', radisson: 'radisson', melia: 'melia', bestwestern: 'bestwestern', premierinn: 'premierinn', iprefer: 'iprefer' };

// Their prices did not pass the check against the official price on two dates (30 Dec 2026, 31 and 24 hotel-stays): Radisson's figure has tax in it at some
// hotels and not at others, and nothing in the answer tells which; Wyndham's is up to 40% under the official price. Meliá (18 hotel-stays in 4 cities): right in London, but without the city tax in Paris (0 of 7), without the $49 a night
// facility fee in New York, 27% above in Dubai. No price is better than a doubtful one.
export const DR_UNPROVEN = new Set(['radisson', 'wyndham', 'melia']);

// The hotel's own page address carries the chain's hotel code. Reading it there is exact and saves the paid lookup.
const CODE_IN_URL = {
    marriott: /\/hotels\/(?:travel\/)?([a-z0-9]{5})(?:-|\/|$)/i,
    hilton: /\/hotels\/([a-z0-9]{7})(?:-|\/|$)/i,
    hyatt: /\/([a-z0-9]{5})(?:-[^/?]*)?\/?(?:\?|$)/i,
    ihg: /\/([a-z0-9]{5})\/hoteldetail/i,
    choice: /\/([a-z]{2}[a-z0-9]{3})(?:\/?(?:\?|$))/i,
    bestwestern: /(?:propertyCode\.|hotel-rooms\.|\/hotel\/|-)(\d{5})(?=\.html|\/|\?|$)/i,
    wyndham: /[?&]CID=LC:[^&]*:(\d{3,6})(?:&|$)/i,
};
const CHAIN_HOST = { marriott: /(marriott|ritzcarlton)\.com$/, hilton: /hilton\.com$/, hyatt: /hyatt\.com$/, ihg: /ihg\.com$/, choice: /choicehotels\.com$/, bestwestern: /bestwestern\.(com|co\.uk|fr)$/, wyndham: /wyndhamhotels\.com$/ };
export function chainCodeFromUrl(chain, url) {
    if (!DR_CHAINS[chain] || !url) return null;
    let u; try { u = new URL(url); } catch { return null; }
    const q = { radisson: /(?:^|\+|\s)h:([A-Z0-9]{5,10})/.exec(u.searchParams.get('cid') || ''), hilton: /-([A-Z0-9]{7})$/.exec(u.searchParams.get('SEO_id') || ''), bestwestern: /^(\d{5})$/.exec(u.searchParams.get('HotelCode') || ''),
        // the address these two chains give Google carries the hotel's code as a campaign word
        premierinn: /(^|\.)premierinn\.com$/.test(u.hostname) && /^GLBC_([A-Z0-9]{6})$/i.exec(u.searchParams.get('cid') || ''), melia: /(^|\.)melia\.com$/.test(u.hostname) && u.searchParams.get('utm_campaign') === 'google' && /^(\d{4,5})$/.exec(u.searchParams.get('utm_content') || '') }[chain];
    if (q) return q[1].toUpperCase();
    if (!CHAIN_HOST[chain]?.test(u.hostname)) return null;
    const m = CODE_IN_URL[chain].exec(chain === 'wyndham' || chain === 'hyatt' ? u.pathname + u.search : u.pathname);
    return m ? m[1].toUpperCase() : null;
}

// Per-night figures of one comp-set answer, with the tax meaning checked against Google's brand.com prices (Dec 2026):
// Radisson's "after tax" figure has no tax in it; Best Western has one figure, tax included where the law asks for it (UK, EU);
// Hyatt and IHG give one figure, tax included, so there is no before-tax price.
// Meliá's figure is for the whole stay (239 for one night, 641 for three, 30 Dec 2026); all others are per night.
export function perNightRate(chain, lo, currency, nights = 1) {
    if (chain === 'melia' && nights > 1) lo = Object.fromEntries(Object.entries(lo).map(([k, v]) => [k, typeof v === 'number' ? v / nights : v]));
    const member = lo.bar == null && lo.member != null;
    const base = (member ? lo.member : lo.bar) ?? null; const after = (member ? lo.member_after_tax : lo.bar_after_tax) ?? null;
    if (chain === 'radisson') return { member, base: base ?? after, total: null };
    if (chain === 'bestwestern' && after == null && /^(GBP|EUR)$/.test(currency || '')) return { member, base: null, total: base };
    if (after != null && (base == null || base === after)) return { member, base: null, total: after };
    return { member, base, total: after };
}

export const NOT_SOLD = /does not sell this hotel/i; // the service's words for a hotel its chain does not offer on the dates

// `spent`: credits this run used before a restart. `onCredits`: told after every call that cost something.
export function createDirectrate(key, { log, guard = createGuard({ counts: (e) => !NOT_SOLD.test(e.message) }), spent = 0, onCredits } = {}) {
    let credits = spent;
    const clean = (t) => String(t).split(key).join('***').slice(0, 200); // the key never reaches a log or a row, whatever the service answers
    // /usage is free and tells whether there are credits left, so it is always allowed
    const call = (method, path, body) => (path === '/usage' ? send(method, path, body) : guard.run(() => send(method, path, body)));
    async function send(method, path, body) {
        for (let attempt = 0; attempt < 3; attempt++) {
            const res = await fetch(BASE + path, { method, signal: AbortSignal.timeout(path === '/usage' ? 15000 : 60000),
                headers: { 'x-api-key': key, 'content-type': 'application/json', accept: 'application/json' }, body: body ? JSON.stringify(body) : undefined });
            const c = Number(res.headers.get('x-credits-charged') || 0); if (c) { credits += c; onCredits?.(credits); }
            const text = await res.text();
            const quota = res.status === 429 && /quota/i.test(text); // free credits used up: waiting does not help
            if (res.status === 429 && !quota && attempt < 2) { const ra = Number(res.headers.get('retry-after') || 5); log?.warning(`directrate 429, retry in ${ra}s`); await new Promise((r) => setTimeout(r, Math.min(ra, 60) * 1000)); continue; }
            let json = null; try { json = JSON.parse(text); } catch { /* keep text */ }
            if (!res.ok) { const e = new Error(`directrate ${path} HTTP ${res.status}: ${clean(json?.error?.message || text)}`); e.status = res.status; e.quota = quota; throw e; }
            return { json, credits: c };
        }
        throw new Error('directrate: rate limited');
    }
    return {
        get credits() { return credits; },
        get dead() { return guard.dead; },
        hotels: (chain, q) => call('GET', `/hotels?chain=${encodeURIComponent(chain)}&q=${encodeURIComponent(q)}`),
        compset: ({ chain, codes, checkIn, nights, adults = 2, currency }) => call('POST', '/compset',
            { chain, hotel_codes: codes, checkin: checkIn, los: nights, occupancy: { adults }, ...(currency ? { currency } : {}), rates: 'lowest' }),
        shop: ({ chain, code, checkIn, nights, adults = 2, filters = ['bar', 'member'] }) => call('POST', '/shop', { chain, hotel_code: code, checkin: checkIn, los: nights, occupancy: { adults, children: [], rooms: 1 }, ...(filters ? { rate_filters: filters } : {}) }),
        usage: () => call('GET', '/usage'),
    };
}
