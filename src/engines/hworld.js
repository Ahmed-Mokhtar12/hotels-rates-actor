// H World International (Steigenberger, IntercityHotel, Jaz in the City, Maxx, Zleep): hrewards.com answers plain requests.
// The room list shows the member price only ("from"), so the rates of the cheapest room are asked too: there the public price stands next to it.
import { createRequire } from 'node:module';
import { priceCondition } from './rateterms.js';

const HOTELS = createRequire(import.meta.url)('./brand-hotels.json').hworld; // hotel page → [number, name], from the site's own hotel list, 29 Dec 2026
const NAMES = Object.fromEntries(Object.values(HOTELS)); const SLUGS = Object.keys(HOTELS);
const API = 'https://hrewards.com/bff/search/';
export const site = 'hrewards.com';
export const oneSite = true;

export function parseTarget(url) {
    try {
        const u = new URL(url); const host = u.hostname.toLowerCase().replace(/^www\./, ''); if (!['hrewards.com', 'steigenberger.com', 'intercityhotel.com'].includes(host)) return null;
        const asked = host === 'hrewards.com' && u.searchParams.get('hotelCode'); if (asked) return NAMES[asked] ? { engine: 'hworld', code: asked } : null;
        const last = host === 'hrewards.com' ? u.pathname.toLowerCase().match(/^\/(?:[a-z]{2}\/)?([a-z0-9-]+)/)?.[1] : u.pathname.toLowerCase().split('/').filter(Boolean).pop(); if (!last) return null;
        const hits = Object.hasOwn(HOTELS, last) ? [last] : last.split('-').length > 2 ? SLUGS.filter((s) => s.startsWith(`${last}-`)) : [];
        return hits.length === 1 ? { engine: 'hworld', code: HOTELS[hits[0]][0] } : null;
    } catch { return null; }
}
const round = (n) => Math.round(n * 100) / 100;
const cancel = (code) => (/^CNO/.test(code || '') ? false : /^C\d+PM/.test(code || '') ? true : null); // CNOP90PCT: never; C06PMP1N: until 6 pm on the day of arrival
const MEALS = { BF: 'breakfast', HB: 'half board', FB: 'full board', AI: 'all inclusive' };

export function parseRates(rates, room, nights) { // prices are the average night, taxes and fees included, as the page says
    return (rates || []).filter((r) => r.avg_amnt_with_tax > 0 && r.currencyCode).map((r) => ({ roomName: room.typeSaleName || room.typeCode, ratePlan: r.name || r.rateCode || null, memberRate: r.isMemberRate === true, priceCondition: priceCondition(r.name), currency: r.currencyCode,
        priceTotalInclTax: round(r.avg_amnt_with_tax * nights), priceBeforeTax: null, taxesAndFees: null, refundable: cancel(r.cancellationPolicy?.cancellationPolicyCode), mealPlan: MEALS[r.mealPlan] || (r.isBreakfastIncluded ? 'breakfast' : null), roomsLeft: room.max_inv ?? null }));
}

export async function fetchRates(target, stay, { http, httpDirect }) {
    const { checkIn, checkOut, nights, adults, childrenAges = [] } = stay; const { code } = target;
    const none = (status) => ({ status, hotelName: NAMES[code] || null, rows: [], bookingUrl: `https://hrewards.com/en/booking/select-room-rate?startDate=${checkIn}&endDate=${checkOut}&rooms=1&room-1-adults=${adults}&hotelCode=${code}` });
    if (childrenAges.length) return none('children_not_supported');
    const ask = async (what, more) => (await (httpDirect || http).request(API + what, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, timeoutMs: 45000,
        body: JSON.stringify({ locale: 'en', hotelId: code, startDate: checkIn, endDate: checkOut, adults, children: [], ...more, scimToken: '', promoCode: '', memberLevel: null, flags: { useBusinessTaxExemption: false, welcomeBonusReceived: false, memberHasBookings: false, device: 'desktop' } }) })).data;
    const rooms = await ask('rooms', {}); if (!Array.isArray(rooms)) return none('unparseable');
    const open = rooms.filter((r) => r.available && r.min_amnt_with_tax > 0 && r.currencyCode).sort((a, b) => a.min_amnt_with_tax - b.min_amnt_with_tax);
    if (!open.length) return none('no_availability');
    const rates = await ask('rates', { roomTypeCode: open[0].typeCode, selectedRooms: [{ rate: null, isCurrent: true }] }); if (!Array.isArray(rates)) return none('unparseable');
    const first = parseRates(rates, open[0], nights); if (!first.length) return none('unparseable');
    const others = open.slice(1).map((r) => ({ roomName: r.typeSaleName || r.typeCode, ratePlan: 'Lowest rate for members', memberRate: true, priceCondition: null, currency: r.currencyCode, priceTotalInclTax: round(r.min_amnt_with_tax * nights), priceBeforeTax: null, taxesAndFees: null, refundable: null, mealPlan: null, roomsLeft: r.max_inv ?? null }));
    return { ...none('ok'), rows: [...first, ...others], currency: open[0].currencyCode };
}
