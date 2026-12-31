// Langham and Cordis: their own booking page answers a plain request with every room and rate of the stay.
import { createRequire } from 'node:module';
import { freeCancel, priceCondition } from './rateterms.js';

const HOTELS = createRequire(import.meta.url)('./brand-hotels.json').langham; // number → name, from the site's own hotel list, 29 Dec 2026
const API = 'https://reservations.brilliantbylangham.com/api/booking/availability';
export const site = 'langhamhotels.com';
export const oneSite = true;

const slugOf = (s) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// "The Langham, New York" → langhamhotels.com/en/the-langham/new-york, "Cordis Hong Kong" → cordishotels.com/en/hong-kong
const PAGES = Object.fromEntries(Object.entries(HOTELS).map(([id, name]) => [name.replace(/^The Langham,? /, 'the-langham/').replace(/^Langham Place,? /, 'langham-place/').replace(/^Cordis,? /, 'cordis/'), id]).map(([k, id]) => [k.split('/').map(slugOf).join('/'), id]));

export function parseTarget(url) {
    try {
        const u = new URL(url); const host = u.hostname.toLowerCase().replace(/^www\./, ''); const path = u.pathname.toLowerCase().replace(/^\/[a-z]{2}(-[a-z]{2})?\//, '/').split('/').filter(Boolean);
        const code = host === 'reservations.brilliantbylangham.com' ? u.searchParams.get('hotel') : host === 'langhamhotels.com' ? PAGES[path.slice(0, 2).join('/')] : host === 'cordishotels.com' ? PAGES[`cordis/${path[0]}`] : null;
        return Object.hasOwn(HOTELS, code || '') ? { engine: 'langham', code, site: host.startsWith('cordis') ? host : site } : null;
    } catch { return null; }
}

export function parseRooms(a, stay) {
    const rows = []; const names = new Map((a.rates || []).map((r) => [r.code, r.name]));
    for (const { room, rates } of a.roomRates || []) for (const r of rates || []) {
        const t = r.amounts || {}; const name = names.get(r.code)?.trim() || r.code || null;
        if (!(t.afterTaxTotal > 0) || room?.remainingCount === 0) continue; // 0 = paid with points
        rows.push({ roomName: room?.name?.trim() || null, ratePlan: name, memberRate: /\bmembers?\b/i.test(name || ''), priceCondition: priceCondition(name), priceTotalInclTax: t.afterTaxTotal, priceBeforeTax: t.beforeTaxTotal ?? null, taxesAndFees: t.taxAndFeeTotal ?? null,
            refundable: freeCancel((r.cancelPolicies || []).map((p) => p.description).join(' '), stay.checkIn, stay.today), mealPlan: /breakfast/i.test(name || '') ? 'breakfast' : null, roomsLeft: room?.remainingCount ?? null });
    }
    return rows;
}

export async function fetchRates(target, stay, { http, httpDirect }) {
    const { checkIn, checkOut, adults, childrenAges = [] } = stay; const { code } = target;
    const none = (status) => ({ status, hotelName: HOTELS[code] || null, rows: [], bookingUrl: `https://reservations.brilliantbylangham.com/?chain=10316&config=brilliant&theme=brilliant&hotel=${code}&level=hotel&arrive=${checkIn}&depart=${checkOut}&adult=${adults}` });
    if (childrenAges.length) return none('children_not_supported');
    const { data } = await (httpDirect || http).request(API, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ hotelCode: code, startDate: checkIn, endDate: checkOut, adults, children: 0 }), timeoutMs: 45000 });
    const a = data?.data?.availability; if (!Array.isArray(a?.roomRates)) return none('unparseable');
    const days = a.roomRates.flatMap((r) => (r.rates || []).map((x) => x.dailyCharges || [])).filter((d) => d.length);
    if (days.some((d) => d[0].date !== checkIn || (stay.nights && d.length !== stay.nights))) return none('unparseable'); // another stay
    const rows = parseRooms(a, stay); if (rows.length && !a.currency) return none('unparseable');
    return { ...none(rows.length ? 'ok' : 'no_availability'), rows, currency: a.currency || null };
}
