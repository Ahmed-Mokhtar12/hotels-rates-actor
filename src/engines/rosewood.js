// Rosewood's own website (rosewoodhotels.com): the room list its booking page loads, as plain JSON over HTTP.
// Hotel ids are the names in the web address (rosewood-hotels.json, taken from the site's own hotel list).
import { readFileSync } from 'node:fs';
import { freeCancel, priceCondition } from './rateterms.js';

export const HOTELS = JSON.parse(readFileSync(new URL('./rosewood-hotels.json', import.meta.url), 'utf8'));
export const site = 'rosewoodhotels.com';
export const oneSite = true; // one server for every hotel: a refusal counts for all of them

export function parseTarget(url) {
    try {
        const u = new URL(url);
        if (!/(^|\.)rosewoodhotels\.com$/i.test(u.hostname)) return null;
        const code = u.pathname.toLowerCase().match(/^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?([a-z-]+)(?:\/|$)/)?.[1];
        return code && Object.hasOwn(HOTELS, code) ? { engine: 'rosewood', code } : null;
    } catch { return null; }
}
// The site converts prices for the visitor's country and keeps the hotel's own amount next to them: only that one is exact
const money = (m) => { const x = m?.original || m; return x && x.amount != null && x.currency ? { amount: Number(x.amount), currency: x.currency } : null; };

export function parseRooms(data, { checkIn, checkOut, today }) {
    const rows = []; let otherDates = 0;
    for (const room of data?.rooms || []) {
        const a = room.availability || {};
        if (a.available === false) continue;
        if (a.startDate !== checkIn || a.endDate !== checkOut) { otherDates++; continue; }
        for (const q of room.roomRates || []) {
            const t = q.prices?.total; const all = money(t?.total?.amountWithTaxesFees);
            if (!(all?.amount > 0)) continue;
            const extras = [t.taxes?.total, t.fees?.total].map(money);
            const extra = extras.every((x) => x && x.currency === all.currency) ? extras[0].amount + extras[1].amount : null;
            const cancel = (q.policies || []).find((p) => p.type === 'cancel')?.description;
            rows.push({ roomName: room.name || null, ratePlan: q.name || q.code || null, memberRate: /\bmembers?\b/i.test(q.name || ''), priceCondition: priceCondition(q.name), currency: all.currency,
                priceTotalInclTax: all.amount, priceBeforeTax: extra == null ? null : all.amount - extra, taxesAndFees: extra,
                refundable: freeCancel(cancel, checkIn, today), mealPlan: /breakfast/i.test(q.name || '') ? 'breakfast' : null });
        }
    }
    return { rows, otherDates };
}

export async function fetchRates(target, stay, { http, httpDirect }) {
    const name = HOTELS[target.code]; const { checkIn, checkOut, adults } = stay;
    const bookingUrl = `https://www.rosewoodhotels.com/en/${target.code}/reservations/room-availability?hotelId=${target.code}&checkInDate=${checkIn}&checkOutDate=${checkOut}&adults=${adults}`;
    const none = (status) => ({ status, hotelName: name, rows: [], bookingUrl });
    if (stay.childrenAges?.length) return none('children_not_supported');
    const q = new URLSearchParams({ hotelId: target.code, checkInDate: checkIn, checkOutDate: checkOut, numRooms: '1', adults: String(adults), adultsPerRoom: String(adults), displayAccessibleRoomsFiltersEnabled: 'true', geoTargetEnabled: 'true', deviceType: 'Desktop' });
    const r = await (httpDirect || http).request(`https://www.rosewoodhotels.com/api/catalog/v1/room?${q}`, { headers: { accept: 'application/json' }, timeoutMs: 45000, answers: [404, 422] });
    if (r.status === 404) return none('not_on_sale'); // a hotel that is not open yet
    if (r.status === 422) return none(/MINIMUM_STAY/.test(r.data?.errorCode) ? 'min_stay' : /MAXIMUM_STAY/.test(r.data?.errorCode) ? 'max_stay' : 'no_availability');
    if (!Array.isArray(r.data?.rooms)) return none('unparseable');
    const { rows, otherDates } = parseRooms(r.data, stay);
    if (!rows.length) return none(otherDates ? 'unparseable' : 'no_availability');
    return { status: 'ok', hotelName: name, rows, currency: rows[0].currency, bookingUrl };
}
