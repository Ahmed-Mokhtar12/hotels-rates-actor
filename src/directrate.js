// directrate.dev chain-rate API (paid, key in env DIRECTRATE_API_KEY). Brand-direct rates for 11 chains.
// Docs: https://directrate.dev/llms.txt. Billing: X-Credits-Charged per response; /hotels 1 credit, /compset 0.25/hotel (min 1).
const BASE = 'https://api.directrate.dev/v1';
// shop weight per chain (credits); a 1-credit shop is used to get the public rate when a comp set returns only the member rate
export const DR_SHOP_CREDITS = { marriott: 1, hilton: 1, hyatt: 1, ihg: 1, choice: 1, melia: 1, premierinn: 1, iprefer: 1, radisson: 3, bestwestern: 5, wyndham: 6 };
export const DR_CHAINS = { marriott: 'marriott', hilton: 'hilton', hyatt: 'hyatt', ihg: 'ihg', wyndham: 'wyndham', choice: 'choice', radisson: 'radisson', melia: 'melia', bestwestern: 'bestwestern', premierinn: 'premierinn', iprefer: 'iprefer' };

export function createDirectrate(key, { log } = {}) {
    let credits = 0;
    async function call(method, path, body) {
        for (let attempt = 0; attempt < 3; attempt++) {
            const res = await fetch(BASE + path, { method, signal: AbortSignal.timeout(90000),
                headers: { 'x-api-key': key, 'content-type': 'application/json', accept: 'application/json' }, body: body ? JSON.stringify(body) : undefined });
            const c = Number(res.headers.get('x-credits-charged') || 0); credits += c;
            const text = await res.text();
            if (res.status === 429 && attempt < 2) { const ra = Number(res.headers.get('retry-after') || 5); log?.warning(`directrate 429, retry in ${ra}s`); await new Promise((r) => setTimeout(r, Math.min(ra, 60) * 1000)); continue; }
            let json = null; try { json = JSON.parse(text); } catch { /* keep text */ }
            if (!res.ok) { const e = new Error(`directrate ${path} HTTP ${res.status}: ${(json?.error?.message || text).slice(0, 200)}`); e.status = res.status; e.body = json; throw e; }
            return { json, credits: c };
        }
        throw new Error('directrate: rate limited');
    }
    return {
        get credits() { return credits; },
        hotels: (chain, q) => call('GET', `/hotels?chain=${encodeURIComponent(chain)}&q=${encodeURIComponent(q)}`),
        compset: ({ chain, codes, checkIn, nights, adults = 2, currency }) => call('POST', '/compset',
            { chain, hotel_codes: codes, checkin: checkIn, los: nights, occupancy: { adults }, ...(currency ? { currency } : {}), rates: 'lowest' }),
        shop: ({ chain, code, checkIn, nights, adults = 2, filters = ['bar', 'member'] }) => call('POST', '/shop', { chain, hotel_code: code, checkin: checkIn, los: nights, occupancy: { adults, children: [], rooms: 1 }, ...(filters ? { rate_filters: filters } : {}) }),
        usage: () => call('GET', '/usage'),
    };
}
