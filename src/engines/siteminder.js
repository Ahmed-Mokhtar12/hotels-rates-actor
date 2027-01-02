// SiteMinder's booking page (direct-book.com), used by many independent hotels. The page is opened in a normal Chrome and the prices it loads are read:
// since Dec 2026 its data address answers other clients with a check page.
import { freeCancel, priceCondition } from './rateterms.js';

export const id = 'siteminder';
export const site = 'direct-book.com';
export const oneSite = true;
export function parseTarget(url) {
    const m = String(url).match(/(?:direct-book|book-directonline|app\.thebookingbutton)\.com\/(?:api\/)?properties\/([\w-]+)/i);
    // book-directonline.com is a second address with hotels of its own: the first one does not know them
    return m ? { engine: id, code: m[1], url: `https://${/book-directonline/i.test(m[0]) ? 'book-directonline' : 'direct-book'}.com/properties/${m[1]}` } : null;
}
const r2 = (x) => Math.round(x * 100) / 100;
// names: { rooms: id → name, rates: id → rate }. Only for answers in the hotel's own currency: converted ones mix two currencies in one price.
export function parseQuotes(data, { rooms = {}, rates = {} } = {}, stay = {}) {
    const rows = [];
    for (const set of data?.data?.quoteSets || []) {
        for (const q of set.quotes || []) {
            const p = q.price || {}; const s = q.summary?.price || {};
            if (!(p.amount > 0) || q.available === 0 || q.errors?.length) continue; // 0 rooms: the page shows the rate as not available
            // The shown amount has the tax in it, unless it equals the net price
            const taxOnTop = s.net != null && s.gross > s.net + 0.01 && Math.abs(p.amount - s.net) < 0.01;
            const total = taxOnTop ? s.gross : p.amount; const tax = p.tax ?? null; const rate = rates[q.roomRateId] || {}; const plan = rate.name || `rate ${q.roomRateId}`;
            const text = `${plan} ${rate.description || ''}`;
            rows.push({ roomName: rooms[set.roomTypeId] || `roomType ${set.roomTypeId}`, ratePlan: plan, memberRate: q.memberDiscountApplies === true, priceCondition: priceCondition(plan),
                priceBeforeTax: tax == null ? null : r2(total - tax), taxesAndFees: tax == null ? null : r2(tax), priceTotalInclTax: r2(total), roomsLeft: q.available ?? set.available ?? null,
                refundable: freeCancel(text, stay.checkIn, stay.today), mealPlan: rate.breakfastIncluded ? 'breakfast' : null });
        }
    }
    return rows;
}
const own = new Map(); // hotel → its own currency
const asked = (url) => { try { return JSON.parse(new URL(url).searchParams.get('variables')); } catch { return {}; } };

export async function fetchRates(target, stay, { browser, currency }) {
    const { checkIn, checkOut, adults, childrenAges = [] } = stay;
    const op = (name) => (u) => u.includes('/api/graphql') && u.includes(`operationName=${name}&`);
    const wants = { settings: op('settings'), quotes: op('quoteSets'), roomTypes: op('roomTypes') };
    const page = (cur) => `${target.url}?locale=en&items[0][adults]=${adults}&items[0][children]=${childrenAges.length}&items[0][infants]=0&currency=${cur}&checkInDate=${checkIn}&checkOutDate=${checkOut}`;
    let cur = own.get(target.code) || currency; let bookingUrl; let answers; let v = {}; let name = null;
    for (let n = 0; n < 2; n++) {
        bookingUrl = page(cur); let status; ({ status, answers } = await browser.read(bookingUrl, { wants }));
        name = answers.settings?.data?.data?.settings?.name || name;
        if (status === 404) return { status: 'engine_not_found', rows: [], bookingUrl };
        v = asked(answers.quotes?.url || '');
        if (!v.currencyFrom) return { status: 'unparseable', rows: [], hotelName: name, bookingUrl };
        own.set(target.code, v.currencyFrom);
        if (v.currencyFrom === v.currencyTo) break;
        cur = v.currencyFrom; // ask again in the hotel's own currency
    }
    const none = (status) => ({ status, rows: [], hotelName: name, bookingUrl });
    if (v.currencyFrom !== v.currencyTo || v.checkInDate !== checkIn || v.checkOutDate !== checkOut || v.adults !== adults || !Array.isArray(answers.quotes.data?.data?.quoteSets)) return none('unparseable');
    const types = answers.roomTypes?.data?.data?.roomTypes || [];
    const rows = parseQuotes(answers.quotes.data, { rooms: Object.fromEntries(types.map((x) => [x.uuid, String(x.name || '').trim()])), rates: Object.fromEntries(types.flatMap((x) => x.rates || []).map((x) => [x.uuid, x])) }, stay);
    return { ...none(rows.length ? 'ok' : 'no_availability'), rows, currency: v.currencyFrom };
}
