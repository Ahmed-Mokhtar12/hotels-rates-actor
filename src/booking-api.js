// Paid service that reads the hotel's own booking page for hotels this Actor cannot read itself (independent hotels; key in env SCRAPERCOMPANY_API_KEY).
// One call per hotel and stay. A call that gives no price is free; the answer's header says what a call cost.
import { createGuard } from './reliability.js';

const BASE = process.env.TEST_BOOKING_API || 'https://api.scrapercompany.com/v1';
export const CALL_CREDITS = 4; // most hotels; a few cost 19
const CURRENCIES = new Set('AED ARS AUD BRL CAD CHF CLP CNY COP CZK DKK EGP EUR GBP HKD HUF IDR ILS INR JPY KRW MXN MYR NOK NZD PEN PHP PLN QAR RON SAR SEK SGD THB TRY TWD USD VND ZAR'.split(' '));
export const askedCurrency = (c) => (CURRENCIES.has(String(c).toUpperCase()) ? String(c).toUpperCase() : 'USD');

export function createBookingApi(key, { log, spent = 0, onCredits, atOnce = 4, retryMs = 20_000,
    // An answer can take two minutes. 422 and 503 speak about one hotel's website, not about the service
    guard = createGuard({ budgetMs: 25 * 60_000, quickMs: 60_000, counts: (e) => ![422, 503].includes(e.status) }) } = {}) {
    let credits = spent; let left = null; let running = 0; const waiting = [];
    const clean = (t) => String(t).split(key).join('***').slice(0, 200); // the key never reaches a log or a row, whatever the service answers
    const headers = { 'x-api-key': key, 'content-type': 'application/json', accept: 'application/json' };
    const add = (n) => { if (n > 0) { credits += n; onCredits?.(credits); } };
    async function send(body) {
        for (let attempt = 0; ; attempt++) {
            let res; let text;
            try { res = await fetch(`${BASE}/official`, { method: 'POST', signal: AbortSignal.timeout(280_000), headers, body: JSON.stringify(body) }); text = await res.text(); } catch (e) {
                if (e.name === 'TimeoutError') add(CALL_CREDITS); // the service finishes and counts a call nobody waits for
                throw new Error(`booking service: ${clean(e.message)}`);
            }
            if ((res.status === 429 && attempt < 3) || ([502, 504].includes(res.status) && !attempt)) { await new Promise((r) => setTimeout(r, retryMs)); continue; } // its own speed limit, or a stumble of the service: free, asked once more
            add(Number(res.headers.get('x-credits-charged')) || 0);
            const rest = res.headers.get('x-credits-remaining'); if (rest) left = Number(rest);
            let json = null; try { json = JSON.parse(text); } catch { /* handled below */ }
            if (res.ok && json) return json;
            throw Object.assign(new Error(`booking service ${res.status}: ${clean(typeof json?.detail === 'string' ? json.detail : JSON.stringify(json?.detail ?? text))}`), { status: res.status || 500 });
        }
    }
    return {
        get credits() { return credits; },
        get left() { return left; },
        get dead() { return guard.dead; },
        // Credits that calls still on their way will take at least
        get reserved() { return (running + waiting.length) * CALL_CREDITS; },
        async rates({ url, checkIn, nights, adults, childrenAges = [], currency }) {
            if (running >= atOnce) await new Promise((r) => waiting.push(r)); else running++;
            try {
                return await guard.run(() => send({ url, check_in: checkIn, nights, adults, ...(childrenAges.length ? { children: childrenAges.length, children_ages: childrenAges } : {}), currency: askedCurrency(currency) }));
            } finally { const next = waiting.shift(); if (next) next(); else running--; }
        },
        async account() {
            const res = await fetch(`${BASE}/billing`, { signal: AbortSignal.timeout(20_000), headers }); if (!res.ok) throw new Error(`booking service ${res.status}: ${clean(await res.text())}`);
            const j = await res.json(); left = j.credits?.available ?? left; return { plan: j.plan?.code, available: j.credits?.available, topup: j.credits?.topup, used: j.credits?.credits_used, periodEnd: j.period?.end };
        },
    };
}

// ---- What an answer is worth. Rules from the test of 31 Dec 2026 (17 hotels): no price is better than a doubtful one.
// Rates not everyone can book although the service calls them public
const NOT_EVERYONE = /\bresidents?\b|\bresidency\b|\begyptians?\b|\bnationals?\b|\bcitizens?\b|\blocals? (only|rate|offer)|\bgcc\b|\bcorporate\b|\bcompany rate\b|\bgovernment\b|\bmilitary\b|\bveterans?\b|\bsenior|\baaa\b|\baarp\b|\bstudents?\b|\bteachers?\b|\bemployees?\b|\bstaff\b|\bfriends (and|&) family\b|\bpromo(tional)? code|\bcoupon|\bvoucher|\bcrew\b|\bmobile only\b|\btravel agents?\b/i;
const MEMBER = /\bmembers?('s)?\b|\bmembership\b|\bloyalty\b|\brewards\b/i;
const NO_NIGHT = /\bday[- ]?(use|room|pass|stay)\b|\bhourly\b|\b\d+ hours?\b/i;
const NOT_A_ROOM = /\bdorm(itory)?\b|\bbed in\b|\bshared (room|dorm)|\bmeeting room\b|\bconference\b|\bparking\b/i;
// The service names the hotel's own page instead of a booking page: four of four such answers gave the price of the whole stay as the price of one night, one of them far off
const sameUrl = (a, b) => { const f = (u) => String(u || '').replace(/^https?:\/\/(www\.)?/i, '').replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase(); return f(a) === f(b); };
const WHOLE_STAY = /backhotelengine/i;
const BOOKING_HOST = /synxis|secure-hotel-booking|simplebooking|mirai\.com|travelclick|ihotelier|profitroom|mews|cloudbeds|direct-book|siteminder|webhotelier|reservation|booking|book\./i;
const hostOf = (u) => { try { return new URL(u).hostname; } catch { return ''; } };

// stay: { checkIn, checkOut, nights, adults }. official: { total, currency }, the hotel's own price for the same stay on Google when it shows one: only a ruler, never a price in the results.
// rate(from, to): exchange rate. asked: 'link' when the question was the hotel's booking link instead of its website. -> { status, rows, currency, bookingUrl }; status 'ok', 'sold_out' or why the answer is not used
export async function readAnswer(json, stay, { official = null, rate = async () => null, asked = 'website' } = {}) {
    const { nights } = stay; const no = (status) => ({ status, rows: [], currency: null, bookingUrl: json?.booking_url || null });
    if (!json || !Array.isArray(json.rooms)) return no('unreadable');
    if (json.check_in !== stay.checkIn || json.check_out !== stay.checkOut || Number(json.nights) !== nights || (json.search_parameters?.adults ?? stay.adults) !== stay.adults) return no('other_stay');
    const all = json.rooms.filter((r) => r.available !== false).flatMap((room) => (room.rates || []).map((r) => ({ room, r })));
    if (json.sold_out) return no('sold_out');
    if (!all.length) return no('no_answer'); // an empty answer is not the same as a full hotel
    const ownPage = WHOLE_STAY.test(json.booking_url) || (asked === 'website' && sameUrl(json.source_url, json.booking_url) && !BOOKING_HOST.test(hostOf(json.booking_url)));
    let rows = []; let basisUnclear = ownPage; let taxUnclear = false; const people = stay.adults + (stay.children || 0);
    for (const { room, r } of all) {
        const plan = String(r.rate_plan || ''); const text = `${room.name || ''} ${plan}`;
        if (!(r.price > 0) || !/^[A-Z]{3}$/.test(r.currency || '') || !/^(public|member)$/.test(r.access_type) || NO_NIGHT.test(text) || NOT_A_ROOM.test(room.name || '')) continue;
        if (room.max_occupancy != null && room.max_occupancy < people) continue;
        const nightly = ownPage ? r.price : r.price * nights; const total = r.price_total > 0 ? r.price_total : null;
        // `price` is for one night and `price_total` for the stay. When both are the same for several nights, one of them has another meaning
        const flat = !ownPage && nights > 1 && total != null && Math.abs(total / r.price - 1) < 0.02;
        if (flat) basisUnclear = true; else if (total != null && (total < nightly * 0.98 || total > nightly * 2.5)) continue;
        // Tax: said to be in the total, or the total is more than the nights cost, or a tax figure of zero
        const withTax = total != null && (r.tax_inclusive === true || total > nightly * 1.001 || r.tax === 0);
        if (!withTax && r.tax_inclusive == null) taxUnclear = true;
        const member = r.access_type === 'member' || MEMBER.test(plan);
        rows.push({ roomName: room.name, ratePlan: plan, memberRate: member, priceCondition: member ? 'member' : NOT_EVERYONE.test(text) || /^(qualified|promo_code|corporate)$/.test(r.rate_category || '') ? 'condition_unknown' : 'public', roomGuests: room.max_occupancy ?? null, roomsLeft: room.quantity ?? null,
            mealPlan: r.meal_plan || null, refundable: r.refundable ?? null, priceBeforeTax: flat || r.tax_inclusive ? null : nightly, taxesAndFees: !flat && withTax && !r.tax_inclusive ? total - nightly : null, priceTotalInclTax: withTax ? total : null, currency: r.currency });
    }
    if (!rows.some((x) => x.priceCondition !== 'condition_unknown')) return no('no_usable_rate');
    // One answer, one currency: the one most rates are in
    const count = {}; for (const x of rows) count[x.currency] = (count[x.currency] || 0) + 1;
    const currency = Object.keys(count).sort((a, b) => count[b] - count[a])[0]; rows = rows.filter((x) => x.currency === currency);
    // The ruler: the lowest price for everyone against the hotel's own offer on Google
    const open = rows.filter((x) => x.priceCondition === 'public').map((x) => x.priceTotalInclTax ?? x.priceBeforeTax); let ratio = null;
    if (official?.total > 0 && open.length) { const fx = official.currency === currency ? 1 : (await Promise.resolve(rate(currency, official.currency)).catch(() => null))?.rate; if (fx > 0) ratio = (Math.min(...open) * fx) / official.total; }
    if (basisUnclear || taxUnclear) {
        if (ratio == null || ratio < 0.7 || ratio > 1.03) return no('unproven');
        // Under the price with everything in it: a tax or fee is missing, so it is not called a total with tax. The same figure as the hotel's full price has it all
        const full = ratio >= 0.985; const value = (x) => x.priceTotalInclTax ?? x.priceBeforeTax;
        rows = rows.map((x) => ({ ...x, priceBeforeTax: full ? null : value(x), taxesAndFees: null, priceTotalInclTax: full ? value(x) : null }));
    } else if (ratio != null && (ratio < 0.5 || ratio > 2)) return no('unproven');
    return { status: 'ok', rows: rows.map(({ currency: _, ...x }) => x), currency, bookingUrl: json.booking_url || null };
}
