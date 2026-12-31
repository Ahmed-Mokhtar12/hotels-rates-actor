// Best Western, WorldHotels, Sure Hotel, Aiden: the data address behind their own booking page answers a plain request.
// Amounts carry no currency. Asked in USD, the site names the hotel's own currency ("sourceCurrency", nothing when it already is USD); the second question then gets the unconverted price.
import { priceCondition } from './rateterms.js';

const API = 'https://bff.bff-api.web.bwhhotels.com/graphql';
const QUERY = `query GetRoomsWithRatePlans($input: RoomRateRequestInput!) { getRoomsWithRatePlans(input: $input) { resortId exchangeRate { sourceCurrency targetCurrency }
 rooms { additionalDescription beddingType roomDescrQualifier ratePlans { rateCode longName taxIncluded isMemberRate dailyPriceMap totalCostOfStay totalCostOfStayWithTaxes guarantee { isFullyRefundable } feeDisplayInfo { hasFees feeAmount feeName includedInRate } } } } }`;
export const site = 'bestwestern.com';
export const oneSite = true;

export function parseTarget(url) {
    try {
        const u = new URL(url); if (!/(^|\.)(bestwestern\.(com|co\.uk|fr|de|it|es|se|dk|no|fi|nl|be|at|ch|com\.au)|bwhhotels\.com|worldhotels\.com)$/i.test(u.hostname)) return null;
        const code = u.pathname.match(/(?:propertyCode\.|hotel-rooms\.|\/book\/(?:[^?#]*\/)?|-)(\d{5})(?=\.html|\/|$)/i)?.[1] || u.searchParams.get('propertyCode')?.match(/^\d{5}$/)?.[0];
        return code ? { engine: 'bestwestern', code } : null;
    } catch { return null; }
}
const round = (n) => Math.round(n * 100) / 100;

export function parseRooms(rooms, checkIn, nights, currency) {
    const rows = [];
    for (const r of rooms || []) for (const p of r.ratePlans || []) {
        const days = Object.entries(p.dailyPriceMap || {}); const net = p.totalCostOfStay;
        if (!(net > 0) || !days.length || !days.some(([d]) => d === checkIn) || days.length !== nights) continue; // another stay
        const total = p.totalCostOfStayWithTaxes > 0 ? p.totalCostOfStayWithTaxes : p.taxIncluded === true ? net : null; // without taxes the site shows the price before tax only
        const base = p.taxIncluded === true ? null : net; const q = r.roomDescrQualifier || {};
        const f = p.feeDisplayInfo || {}; const extra = f.hasFees && !f.includedInRate ? ` (${String(f.feeName || 'fee').toLowerCase()} ${f.feeAmount ?? ''} ${currency} not included)`.replace(/ +/g, ' ') : ''; // a resort fee: said in words, the site does not say per night or per stay
        rows.push({ roomName: [r.additionalDescription?.trim(), q.beddingCategory || r.beddingType].filter(Boolean).join(', ') || null, ratePlan: `${p.longName || p.rateCode || ''}${extra}`.trim() || null, memberRate: p.isMemberRate === true || /member/i.test(p.longName || ''), priceCondition: priceCondition(p.longName),
            priceTotalInclTax: total, priceBeforeTax: base, taxesAndFees: total != null && base != null ? round(total - base) : null, refundable: p.guarantee?.isFullyRefundable ?? null,
            mealPlan: /breakfast/i.test(p.longName || '') || q['FULL BRKFST'] ? 'breakfast' : null, roomsLeft: null });
    }
    return rows;
}

const money = new Map(); // hotel → its own currency, asked once per run
export async function fetchRates(target, stay, { http, httpDirect }) {
    const { checkIn, checkOut, nights, adults, childrenAges = [] } = stay; const { code } = target;
    const none = (status) => ({ status, hotelName: null, rows: [], bookingUrl: `https://www.bestwestern.com/en-us/book/rooms/${code}?checkIn=${checkIn}&checkOut=${checkOut}&adults=${adults}` });
    if (childrenAges.length) return none('children_not_supported');
    const ask = async (currency) => (await (httpDirect || http).request(API, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, timeoutMs: 45000,
        body: JSON.stringify({ query: QUERY, variables: { input: { resortId: code, checkinDate: checkIn, checkoutDate: checkOut, numAdult: String(adults), numChild: '0', childrenAge: [], langCode: 'en_US', targetCurrency: currency, includeTaxesAndFees: true } } }) })).data?.data?.getRoomsWithRatePlans;
    let currency = money.get(code) || 'USD'; let a = await ask(currency);
    if (!a || !Array.isArray(a.rooms) || String(a.resortId) !== code) return none('unparseable');
    if (!a.rooms.some((r) => r.ratePlans?.length)) return none('no_availability');
    const own = a.exchangeRate?.sourceCurrency;
    if (own && own !== currency) { currency = own; a = await ask(own); if (!Array.isArray(a?.rooms) || (a.exchangeRate?.sourceCurrency ?? own) !== own) return none('unparseable'); }
    money.set(code, currency);
    const rows = parseRooms(a.rooms, checkIn, nights, currency);
    return { ...none(rows.length ? 'ok' : 'unparseable'), rows, currency };
}
