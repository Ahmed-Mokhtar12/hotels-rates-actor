// Aman's own booking page (aman.com/book, served by newbooking.azds.com): rates of one stay as plain JSON over HTTP.
import { freeCancel, priceCondition } from './rateterms.js';

const API = 'https://newbooking.azds.com/api/hotel/';
export const site = 'aman.com';
export const oneSite = true; // one server for every hotel: a refusal counts for all of them

export function parseTarget(url) {
    try {
        const u = new URL(url);
        const code = /(^|\.)(aman|janu)\.com$/i.test(u.hostname) ? u.pathname.toLowerCase().match(/^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?(?:hotels?|resorts?|book)\/((?:aman|janu)[a-z-]*)(?:\/|$)/)?.[1] : null;
        return code ? { engine: 'aman', code } : null;
    } catch { return null; }
}
export function parseRates(data, stay, roomNames = {}) {
    const rows = [];
    for (const x of (Array.isArray(data) ? data : data?.rates) || []) {
        const t = x.tax || {}; const total = Number(t.totalWithTaxesAndFees); // of the whole stay; basePrice… is the average night
        if (x.isHideForGuest || !(total > 0) || !x.currency) continue;
        const base = t.totalAmountBeforeTax ?? null;
        rows.push({ roomName: roomNames[x.roomCode] || x.roomCode || null, ratePlan: x.description || x.code || null, memberRate: x.memberRate === true, priceCondition: priceCondition(x.description), currency: x.currency,
            priceTotalInclTax: total, priceBeforeTax: base, taxesAndFees: base == null ? null : total - base,
            refundable: freeCancel(x.cancellationText, stay.checkIn, stay.today), mealPlan: /daily breakfast|breakfast (is )?included/i.test(x.text || '') ? 'breakfast' : null, roomsLeft: x.numberOfUnits ?? null });
    }
    return rows;
}
const usDate = (d) => encodeURIComponent(`${d.slice(5, 7)}/${d.slice(8)}/${d.slice(0, 4)}`);
const names = new Map(); // hotel → { hotel name, room names }, asked once per run
async function hotelInfo(code, ask) {
    const list = async (path) => { try { return (await ask(`${code}/${path}?lang=en`)).data; } catch (e) { if (e.name === 'BlockedError') throw e; return null; } };
    const rooms = await list('rooms'); const config = await list('configuration');
    return { name: config?.name || null, rooms: Object.fromEntries((rooms?.rooms || []).map((r) => [r.code, r.name])) };
}

export async function fetchRates(target, stay, { http, httpDirect }) {
    const { code } = target; const { checkIn, checkOut, adults } = stay;
    const bookingUrl = `https://www.aman.com/book/${code}`;
    const none = (status) => ({ status, hotelName: names.get(code)?.name || null, rows: [], bookingUrl });
    if (stay.childrenAges?.length) return none('children_not_supported');
    const ask = (path) => (httpDirect || http).request(API + path, { headers: { accept: 'application/json' }, timeoutMs: 45000, answers: [404] });
    const r = await ask(`${code}/rates?from=${usDate(checkIn)}&to=${usDate(checkOut)}&adults=${adults}&children=0&lang=en`);
    if (r.status === 404) return none('not_on_sale');
    if (!Array.isArray(r.data) && !Array.isArray(r.data?.rates)) return none('unparseable');
    if (!parseRates(r.data, stay).length) return none('no_availability');
    if (!names.has(code)) names.set(code, await hotelInfo(code, ask));
    const info = names.get(code); const rows = parseRates(r.data, stay, info.rooms);
    return { status: 'ok', hotelName: info.name, rows, currency: rows[0].currency, bookingUrl };
}
