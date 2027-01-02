// Paid service that reads the hotel's own booking page for hotels this Actor cannot read itself (independent hotels; key in env SCRAPERCOMPANY_API_KEY).
// One call per hotel and stay. A call that gives no price is free; the answer's header says what a call cost.
import { createGuard } from './reliability.js';

const BASE = process.env.TEST_BOOKING_API || 'https://api.scrapercompany.com/v1';
export const CALL_CREDITS = 4; // most hotels; a few cost 19
const CURRENCIES = new Set('AED ARS AUD BRL CAD CHF CLP CNY COP CZK DKK EGP EUR GBP HKD HUF IDR ILS INR JPY KRW MXN MYR NOK NZD PEN PHP PLN QAR RON SAR SEK SGD THB TRY TWD USD VND ZAR'.split(' '));
export const askedCurrency = (c) => (CURRENCIES.has(String(c).toUpperCase()) ? String(c).toUpperCase() : 'USD');

export function createBookingApi(key, { log, spent = 0, onCredits, atOnce = 4, retryMs = Number(process.env.RETRY_DELAY_MS) || 20_000, // the variable is for tests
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
            // Its own speed limit, all its workers in use, or a stumble of the service: free, asked again after a wait. "The hotel website refused" is also a 503 and is never asked again
            const busy = res.status === 503 && /worker|retry shortly/i.test(text) && !/refused/i.test(text);
            if (((res.status === 429 || busy) && attempt < 3) || ([502, 504].includes(res.status) && !attempt)) { await new Promise((r) => setTimeout(r, retryMs * (busy ? attempt + 1 : 1))); continue; }
            add(Number(res.headers.get('x-credits-charged')) || 0);
            const rest = res.headers.get('x-credits-remaining'); if (rest) left = Number(rest);
            let json = null; try { json = JSON.parse(text); } catch { /* handled below */ }
            if (res.ok && json) return json;
            throw Object.assign(new Error(`booking service ${res.status}: ${clean(typeof json?.detail === 'string' ? json.detail : JSON.stringify(json?.detail ?? text))}`), { status: res.status || 500, busy });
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

// Are more credits left than the reserve kept for paying customers? Asked only when there is a reserve; not known counts as no
export const enoughLeft = async (api, reserve) => !reserve || api.account().then((a) => a.available > reserve).catch(() => false);

// ---- What an answer is worth. Rules from the test of 31 Dec 2026 (17 hotels): no price is better than a doubtful one.
// Rates not everyone can book although the service calls them public
const NOT_EVERYONE = /\bresidents?\b|\bresidency\b|\begyptians?\b|\bnationals?\b|\bcitizens?\b|\blocals? (only|rate|offer)|\bgcc\b|\bcorporate\b|\bcompany rate\b|\bgovernment\b|\bmilitary\b|\bveterans?\b|\bsenior|\baaa\b|\baarp\b|\bstudents?\b|\bteachers?\b|\bemployees?\b|\bstaff\b|\bfriends (and|&) family\b|\bpromo(tional)? code|\bcoupon|\bvoucher|\bcrew\b|\bmobile only\b|\btravel agents?\b/i;
const MEMBER = /\bmembers?('s)?\b|\bmembership\b|\bloyalty\b|\brewards\b/i;
const NO_NIGHT = /\bday[- ]?(use|room|pass|stay)\b|\bhourly\b|\b\d+ hours?\b/i;
const NOT_A_ROOM = /\bdorm(itory)?\b|\bbed in\b|\bshared (room|dorm)|\bmeeting room\b|\bconference\b|\bparking\b/i;

// Does `price` mean one night or the whole stay? The same rooms and rates asked for one night tell: the same figure is a night's price, about `nights` times as much is the stay's. null: not known
export function priceMeaning(json, one, nights) {
    const list = (j) => { const m = new Map(); for (const room of j?.rooms || []) for (const r of room.rates || []) { const k = [room.name, r.rate_plan, r.meal_plan, r.access_type, r.currency].join('|'); if (r.price > 0 && !(m.get(k) <= r.price)) m.set(k, r.price); } return m; };
    const [a, b] = [list(json), list(one)]; const ratios = [...a].filter(([k]) => b.has(k)).map(([k, p]) => p / b.get(k)); if (!(nights > 1) || !ratios.length || Number(one?.nights) !== 1) return null;
    const near = (x) => ratios.filter((r) => r > x * 0.75 && r < x * 1.3).length / ratios.length >= 0.8;
    return near(1) ? 'night' : near(nights) ? 'stay' : null;
}

// Some booking pages ignore the currency asked for, and the answer still carries its name: 4,810 baht came back as 4,810 dollars (2 Jan 2027).
// The name is put right only when the figure is far from the ruler as named and close to it in the currency of the hotel's country. Currencies of about the same value cannot be told apart this way.
const FAR = 2.5;
const factor = async (rate, from, to) => (from === to ? 1 : (await Promise.resolve(rate(from, to)).catch(() => null))?.rate);
async function rightCurrency(json, stay, { ruler, local, rate }) {
    const asked = json?.search_parameters?.currency; if (!(ruler?.total > 0) || !local || !asked || local === asked || !Array.isArray(json.rooms)) return json;
    const sums = json.rooms.filter((r) => r.available !== false).flatMap((r) => r.rates || []).filter((r) => r.currency === asked && r.price > 0).map((r) => (r.price_total > 0 ? r.price_total : r.price)); if (!sums.length) return json;
    const [named, real] = [await factor(rate, asked, ruler.currency), await factor(rate, local, ruler.currency)]; if (!(named > 0) || !(real > 0)) return json;
    const low = Math.min(...sums) / ruler.total; const far = low * named; const near = low * real;
    if (!(far > FAR || far < 1 / FAR) || near < 0.5 || near > 2) return json;
    return { ...json, rooms: json.rooms.map((room) => ({ ...room, rates: (room.rates || []).map((r) => (r.currency === asked ? { ...r, currency: local } : r)) })) };
}

// stay: { checkIn, checkOut, nights, adults }. official: { total, currency }, the hotel's own price for the same stay on Google when it shows one: only a ruler, never a price in the results.
// market: { total, currency }, the lowest price any site shows for the same stay, used in the same way when Google shows no price of the hotel's own. local: the currency of the hotel's country.
// rate(from, to): exchange rate.  -> { status, rows, currency, bookingUrl }; status 'ok', 'sold_out' or why the answer is not used
export async function readAnswer(json, stay, { official = null, market = null, local = null, rate = async () => null, meaning = null } = {}) {
    json = await rightCurrency(json, stay, { ruler: official || market, local, rate });
    const { nights } = stay; const no = (status) => ({ status, rows: [], currency: null, bookingUrl: json?.booking_url || null });
    if (!json || !Array.isArray(json.rooms)) return no('unreadable');
    if (json.check_in !== stay.checkIn || json.check_out !== stay.checkOut || Number(json.nights) !== nights || (json.search_parameters?.adults ?? stay.adults) !== stay.adults) return no('other_stay');
    const all = json.rooms.filter((r) => r.available !== false).flatMap((room) => (room.rates || []).map((r) => ({ room, r })));
    if (json.sold_out) return no('sold_out');
    if (!all.length) return no('no_answer'); // an empty answer is not the same as a full hotel
    // Without one total for the stay nothing says whether `price` is for a night or for the stay: answers read from the hotel's own page (four of four) gave the stay's price
    const unclear = !all.some(({ r }) => r.price_total > 0);
    // The ruler: the lowest price for everyone against the hotel's own offer on Google
    const against = async (to, { rows, currency }) => {
        const open = rows.filter((x) => x.priceCondition === 'public').map((x) => x.priceTotalInclTax ?? x.priceBeforeTax); if (!(to?.total > 0) || !open.length) return null;
        const fx = await factor(rate, currency, to.currency); return fx > 0 ? (Math.min(...open) * fx) / to.total : null;
    };
    const measure = (read) => against(official, read);
    const proven = (x) => x != null && x >= 0.7 && x <= 1.03;
    let read = readRows(all, stay, meaning === 'stay'); if (!read.rows.length) return no('no_usable_rate');
    let ratio = await measure(read);
    if (unclear && nights > 1 && !meaning && !proven(ratio)) { const whole = readRows(all, stay, true); const other = await measure(whole); if (proven(other)) { read = whole; ratio = other; } }
    let { rows } = read; const { currency } = read;
    // No price of the hotel's own to compare with, and far from what every other site asks: wrong currency, room or dates
    if (ratio == null) { const m = await against(market, read); if (m != null && (m < 1 / FAR || m > FAR)) return no('unproven'); }
    const known = meaning || nights === 1 || (!unclear && !read.basisUnclear); // night or stay is no question
    if ((unclear || read.basisUnclear || read.taxUnclear) && !(known && !proven(ratio))) {
        if (!proven(ratio)) return no('unproven');
        // Under the price with everything in it: a tax or fee is missing, so it is not called a total with tax. The same figure as the hotel's full price has it all
        const full = ratio >= 0.985; const value = (x) => x.priceTotalInclTax ?? x.priceBeforeTax;
        rows = rows.map((x) => ({ ...x, priceBeforeTax: full ? null : value(x), taxesAndFees: null, priceTotalInclTax: full ? value(x) : null }));
    } else if (ratio != null && (ratio < 0.5 || ratio > 2)) return no('unproven');
    else if (ratio != null && ratio < 0.9) rows = rows.map((x) => (x.taxUnknown || x.taxOnlySaid ? { ...x, priceTaxNotStated: x.priceTotalInclTax ?? x.priceBeforeTax, priceBeforeTax: null, priceTotalInclTax: null } : x)); // "tax included", but clearly under the hotel's own full price: not repeated as a fact
    else rows = rows.map((x) => (x.taxUnknown ? { ...x, priceTaxNotStated: x.priceBeforeTax, priceBeforeTax: null } : x));
    return { status: 'ok', rows: rows.map(({ currency: _, taxUnknown: __, taxOnlySaid: ___, ...x }) => x), currency, bookingUrl: json.booking_url || null };
}

// whole: `price` is read as the price of the whole stay, not of one night
function readRows(all, stay, whole) {
    const { nights } = stay; let rows = []; let basisUnclear = false; let taxUnclear = false; const people = stay.adults + (stay.children || 0);
    for (const { room, r } of all) {
        const plan = String(r.rate_plan || ''); const text = `${room.name || ''} ${plan}`;
        if (!(r.price > 0) || !/^[A-Z]{3}$/.test(r.currency || '') || !/^(public|member)$/.test(r.access_type) || NO_NIGHT.test(text) || NOT_A_ROOM.test(room.name || '')) continue;
        if (room.max_occupancy != null && room.max_occupancy < people) continue;
        const nightly = whole ? r.price : r.price * nights; const total = r.price_total > 0 ? r.price_total : r.tax_inclusive === true ? nightly : null;
        // `price` is for one night and `price_total` for the stay. When both are the same for several nights, one of them has another meaning
        const flat = !whole && nights > 1 && total != null && Math.abs(total / r.price - 1) < 0.02;
        if (flat) basisUnclear = true; else if (total != null && (total < nightly * 0.98 || total > nightly * 2.5)) continue;
        // Tax: said to be in the total, or the total is more than the nights cost, or a tax figure of zero
        const withTax = total != null && (r.tax_inclusive === true || total > nightly * 1.001 || r.tax === 0);
        if (!withTax && r.tax_inclusive == null) taxUnclear = true;
        const member = r.access_type === 'member' || MEMBER.test(plan);
        rows.push({ roomName: room.name, ratePlan: plan, memberRate: member, priceCondition: member ? 'member' : NOT_EVERYONE.test(text) || /^(qualified|promo_code|corporate)$/.test(r.rate_category || '') ? 'condition_unknown' : 'public', roomGuests: room.max_occupancy ?? null, roomsLeft: room.quantity ?? null,
            mealPlan: r.meal_plan || null, refundable: r.refundable ?? null, priceBeforeTax: flat || r.tax_inclusive ? null : nightly, taxesAndFees: !flat && withTax && !r.tax_inclusive ? total - nightly : null, priceTotalInclTax: withTax ? total : null, currency: r.currency, taxUnknown: !withTax && r.tax_inclusive == null, taxOnlySaid: withTax && r.tax_inclusive === true && !(r.tax > 0) && total <= nightly * 1.001 });
    }
    if (!rows.some((x) => x.priceCondition !== 'condition_unknown')) rows = [];
    // One answer, one currency: the one most rates are in
    const count = {}; for (const x of rows) count[x.currency] = (count[x.currency] || 0) + 1;
    const currency = Object.keys(count).sort((a, b) => count[b] - count[a])[0]; rows = rows.filter((x) => x.currency === currency);
    return { rows, currency, basisUnclear, taxUnclear };
}
