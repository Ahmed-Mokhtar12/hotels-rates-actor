// HotelRunner, the booking page of many independent hotels in Turkey. Each hotel has its own address there. The page is opened in a normal Chrome and the rooms and prices it loads are read.
import { priceCondition } from './rateterms.js';

export const site = 'hotelrunner.com';
export const oneSite = true;
export function parseTarget(url) {
    try { const sub = new URL(url).hostname.toLowerCase().match(/^([a-z0-9-]{2,80})\.hotelrunner\.com$/)?.[1]; return sub && !/^(www|app|help|support|blog|bv\d*|cdn|static|api|assets|images?|developers?|academy|status)$/.test(sub) ? { engine: 'hotelrunner', code: sub } : null; } catch { return null; }
}
const round = (n) => Math.round(n * 100) / 100;
// rooms: what is free; prices: the amounts for the whole stay with the amount of each night; store: the hotel, with the taxes that are in the price or come on top
export function parseRates({ rooms, prices, store }, { checkIn, nights }) {
    const types = new Map((rooms?.available_room_types || []).map((t) => [t.id, t])); const taxes = store?.taxes_fees; const rows = [];
    for (const p of Object.values(prices?.prices?.['0'] || {})) {
        const days = Object.entries(p.daily_prices || {}).sort(([a], [b]) => (a < b ? -1 : 1)); if (!(p.price > 0) || days.length !== nights || days[0][0] !== checkIn) continue;
        if (Math.abs(days.reduce((n, [, d]) => n + Number(d.amount), 0) + Number(p.extras_total || 0) - p.price) > 0.05) continue; // the nights must add up to the amount shown
        const rate = days[0][1].variant_id; const room = [...types.values()].find((t) => t.id === rate || (t.available_rate_ids || []).includes(rate)); if (!room) continue;
        const about = room.rate_details?.[rate] || room; const plan = [about.name, days[0][1].presentation].filter(Boolean).filter((x, i, a) => !a[0].includes(x) || !i).join(' - ');
        const known = Array.isArray(taxes) && taxes.length > 0; const inside = known && taxes.every((t) => t.included_in_price === true);
        rows.push({ roomName: room.name || null, ratePlan: plan || null, memberRate: /\bmembers?\b|loyalty/i.test(plan), priceCondition: priceCondition(plan),
            priceTotalInclTax: inside ? round(p.price) : null, priceBeforeTax: known && !inside ? round(p.price) : null, ...(known ? {} : { priceTaxNotStated: round(p.price) }), taxesAndFees: null,
            refundable: about.non_refundable === true ? false : about.refundable === true ? true : null, mealPlan: /breakfast/i.test(about.meal_plan || '') ? 'breakfast' : /all[- ]inclusive/i.test(about.meal_plan || '') ? 'all inclusive' : /half[- ]board/i.test(about.meal_plan || '') ? 'half board' : null, roomsLeft: Number(room.availability) || null });
    }
    return rows;
}
const api = (path) => (u) => new RegExp(`/api/v1/bv3/${path}\\.json\\?`).test(u);
export async function fetchRates(target, stay, { browser }) {
    const { checkIn, checkOut, adults, childrenAges = [] } = stay;
    const bookingUrl = `https://${target.code}.hotelrunner.com/bv3/search?${new URLSearchParams({ search_made: 'true', checkin_date: checkIn, checkout_date: checkOut, 'guest_rooms[0][adult_count]': String(adults) })}`;
    const none = (status, name = null) => ({ status, hotelName: name, rows: [], bookingUrl });
    if (childrenAges.length) return none('children_not_supported');
    const { status, answers: a } = await browser.read(bookingUrl, { wants: { store: api('infos/store'), rooms: api('search/availabilities'), prices: api('search/prices') },
        need: (x) => !!x.store && !!x.rooms && (!!x.prices || !x.rooms.data?.available_room_types?.length) }); // nothing free: the page asks for no prices
    if (status === 404) return none('engine_not_found');
    const name = a.store?.data?.name || null; const asked = a.rooms ? new URL(a.rooms.url).searchParams : null;
    if (!Array.isArray(a.rooms?.data?.available_room_types) || asked.get('checkin_date') !== checkIn || asked.get('checkout_date') !== checkOut || Number(asked.get('total_adult')) !== adults) return none('unparseable', name);
    if (!a.rooms.data.available_room_types.length) return none('no_availability', name);
    const currency = a.prices?.data?.sales_currency; const rows = parseRates({ rooms: a.rooms.data, prices: a.prices?.data, store: a.store?.data }, stay);
    return rows.length && /^[A-Z]{3}$/.test(currency || '') && new URL(a.prices.url).searchParams.get('currency') === currency ? { ...none('ok', name), rows, currency } : none('unparseable', name);
}
