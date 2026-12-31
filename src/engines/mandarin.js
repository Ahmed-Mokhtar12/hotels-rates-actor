// Mandarin Oriental's own booking page: its room search answers a plain request with every room and rate of the stay.
import { createRequire } from 'node:module';
import { freeCancel, priceCondition } from './rateterms.js';

const HOTELS = createRequire(import.meta.url)('./brand-hotels.json').mandarin; // hotel page → [number, name], from the site's own hotel list, 29 Dec 2026
const NAMES = Object.fromEntries(Object.values(HOTELS));
const API = 'https://www.mandarinoriental.com/api/v1/booking/check-room-availability';
export const site = 'mandarinoriental.com';
export const oneSite = true;

export function parseTarget(url) {
    try {
        const u = new URL(url); if (!/^(www\.)?mandarinoriental\.com$/i.test(u.hostname)) return null;
        const code = `${u.search}${u.hash}`.match(/[?&]hotelCode=(\d+)/i)?.[1] || (() => { const slug = u.pathname.toLowerCase().match(/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?([a-z-]+\/[a-z-]+)(?:\/|$)/)?.[1]; return Object.hasOwn(HOTELS, slug || '') ? HOTELS[slug][0] : null; })();
        return code ? { engine: 'mandarin', code } : null;
    } catch { return null; }
}
const iso = (d) => { const m = String(d || '').match(/^(\d+)\/(\d+)\/(\d{4})/); return m ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : null; };

export function parseRooms(data, stay) {
    const rows = [];
    for (const room of data.roomStays || []) for (const r of room.rates || []) {
        const nights = r.nightlyRates || []; const base = nights.reduce((s, n) => s + (n.price || 0), 0);
        if (!(r.total > 0) || !nights.length) continue;
        const name = String(r.itemName || r.title || '').replace(/ - [A-Z0-9]{4,8}$/, '').trim() || r.synXisID || null;
        rows.push({ roomName: room.title || room.itemName || null, ratePlan: name, memberRate: /\bfans? of m\.?o|\bmembers?\b/i.test(name || ''), priceCondition: priceCondition(name),
            priceTotalInclTax: r.total, priceBeforeTax: base || null, taxesAndFees: base ? Math.round((r.total - base) * 100) / 100 : null, refundable: freeCancel(r.restrictionPolicy, stay.checkIn, stay.today), mealPlan: /breakfast/i.test(name || '') ? 'breakfast' : null, roomsLeft: null });
    }
    return rows;
}

export async function fetchRates(target, stay, { http, httpDirect }) {
    const { checkIn, checkOut, adults, childrenAges = [] } = stay; const { code } = target;
    const none = (status) => ({ status, hotelName: NAMES[code] || null, rows: [], bookingUrl: `https://www.mandarinoriental.com/en/reservation#/booking?hotelCode=${code}&adultGuestCount=${adults}&childGuestCount=0&roomQuantity=1&stayDateStart=${checkIn}&stayDateEnd=${checkOut}` });
    if (childrenAges.length) return none('children_not_supported');
    const body = { hotelCode: code, roomCodes: null, roomName: null, bedType: null, rateCode: null, adultGuestCount: String(adults), childGuestCount: '0', roomQuantity: '1', aditionalGuests: [], stayDateStart: checkIn, stayDateEnd: checkOut,
        iataNumber: null, groupCode: null, promotionCode: null, jumpMonth: null, bookingEditMode: null, primaryLanguageId: 'en' };
    const { data } = await (httpDirect || http).request(API, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body), timeoutMs: 45000 });
    if (data?.countStays === 0 && !data.roomStays) return none('no_availability'); // the site's answer for a full hotel
    if (!Array.isArray(data?.roomStays)) return none('unparseable');
    const rates = data.roomStays.flatMap((s) => (s.rates || []).map((r) => r.nightlyRates || [])).filter((n) => n.length);
    if (rates.some((n) => iso(n[0].date) !== checkIn || (stay.nights && n.length !== stay.nights)) || data.roomStays.some((s) => s.propertyID && String(s.propertyID) !== code)) return none('unparseable'); // another stay or hotel
    const rows = parseRooms(data, stay);
    if (rows.length && !data.currencyCode) return none('unparseable');
    return { ...none(rows.length ? 'ok' : 'no_availability'), rows, currency: data.currencyCode || null };
}
