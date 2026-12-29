// Travelodge UK's own website: the hotel page with the dates in its address holds the rooms and prices in the page itself, over plain HTTP.
// Its search page is closed by robots.txt and is not used.
import { priceCondition } from './rateterms.js';

export const site = 'travelodge.co.uk';
export const oneSite = true;
export function parseTarget(url) {
    try {
        const u = new URL(url); const m = /^(www\.)?travelodge\.co\.uk$/i.test(u.hostname) && u.pathname.match(/^\/hotels\/(\d+)\/([\w-]+)/);
        return m ? { engine: 'travelodge', code: m[1], slug: m[2] } : null;
    } catch { return null; }
}
const text = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

// The page's own data block: `rebaseObj.cardRates = {...};`
export function cardRates(html) {
    const at = html.search(/rebaseObj\.cardRates\s*=\s*\{/); if (at < 0) return null;
    const from = html.indexOf('{', at); let depth = 0; let quoted = false;
    for (let i = from; i < html.length; i++) {
        const c = html[i];
        if (quoted) { if (c === '\\') i++; else if (c === '"') quoted = false; continue; }
        if (c === '"') quoted = true; else if (c === '{') depth++; else if (c === '}' && --depth === 0) { try { return JSON.parse(html.slice(from, i + 1)); } catch { return null; } }
    }
    return null;
}
export function parseRooms(hotel) {
    const rows = [];
    for (const type of hotel?.rooms?.[0]?.roomType || []) for (const r of type.rates || []) {
        const total = Number(r.price?.value); if (!(total > 0) || r.isStaffUser || r.availability === 0) continue;
        // UK room prices are shown with VAT
        rows.push({ roomName: text(type.findOutMore?.roomFullName || type.roomFullName || type.name) || null, ratePlan: r.name || null, memberRate: false, priceCondition: priceCondition(r.name), priceTotalInclTax: total, priceBeforeTax: null, taxesAndFees: null,
            refundable: /^\s*non[- ]refundable/i.test(r.intro || '') ? false : /fully refundable/i.test(r.intro || '') ? true : null, mealPlan: null, roomsLeft: r.availability ?? null });
    }
    return rows;
}
const uk = (d) => d.split('-').reverse().join('/');

export async function fetchRates(target, stay, { http, httpDirect }) {
    const { checkIn, checkOut, adults, childrenAges = [] } = stay;
    const bookingUrl = `https://www.travelodge.co.uk/hotels/${target.code}/${target.slug}?checkIn=${uk(checkIn)}&checkOut=${uk(checkOut)}&rooms[0][adults]=${adults}&rooms[0][children]=${childrenAges.length}`;
    const none = (status, hotelName = null) => ({ status, hotelName, rows: [], bookingUrl });
    const r = await (httpDirect || http).request(bookingUrl, { timeoutMs: 45000, answers: [404] });
    if (r.status === 404) return none('engine_not_found');
    const hotel = cardRates(r.text)?.hotel; const name = text(hotel?.hotelInfo?.title) || null;
    if (!hotel) return none('unparseable');
    const guests = Number(String(hotel.rooms?.[0]?.roomGuests || '').match(/(\d+) adult/i)?.[1] || adults);
    if (hotel.arrivalDate !== checkIn || hotel.departureDate !== checkOut || guests !== adults) return none('unparseable', name); // the page shows another stay
    const rows = parseRooms(hotel);
    return { ...none(rows.length ? 'ok' : 'no_availability', name), rows, currency: hotel.currency || null };
}
