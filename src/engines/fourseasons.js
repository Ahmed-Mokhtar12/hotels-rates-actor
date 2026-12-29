// Four Seasons' own website: its room page, opened in a normal Chrome with the dates in the address, loads the offers as JSON.
import { priceCondition } from './rateterms.js';

export const site = 'fourseasons.com';
export const oneSite = true; // one server for every hotel: a refusal counts for all of them
const NOT_HOTELS = new Set(['', 'en', 'find_a_hotel_or_resort', 'residences', 'offers', 'magazine', 'about_four_seasons', 'privatejet', 'yachts', 'newsroom', 'content', 'alt', 'reservations', 'profile', 'meetings_and_events', 'landing-pages', 'careers', 'app', 'dining', 'spas', 'weddings']);

export function parseTarget(url) {
    try {
        const u = new URL(url);
        if (!/^(www\.)?fourseasons\.com$/i.test(u.hostname)) return null;
        const code = u.pathname.toLowerCase().split('/')[1] || '';
        return /^[a-z][a-z0-9_-]+$/.test(code) && !NOT_HOTELS.has(code) ? { engine: 'fourseasons', code } : null;
    } catch { return null; }
}
const amount = (x) => (x?.amount?.withDecimal != null ? Number(x.amount.withDecimal) : null);

export function parseOffers(data, stay) {
    const rows = [];
    for (const hotel of data?.hotelOptions || []) {
        // The site says for each hotel if its total has every tax ("All-in per night"), or only the hotel's fees ("taxes calculated at checkout")
        const allIn = hotel.allInPricing === true;
        for (const room of (hotel.searchResults || []).flatMap((r) => r.roomCategories || []).flatMap((c) => c.roomCustTypes || [])) {
            for (const bed of room.bedCustTypes || []) for (const o of bed.offers || []) {
                const shown = o.totalPriceIncludingTaxesFees; let total = amount(shown); let currency = shown?.currency;
                if (!(total > 0) || !currency) continue;
                // The hotel's own currency, when the site shows a converted price: the same offer's nightly price carries both amounts
                const own = o.priceExcludingTaxesFees;
                if (own && own.currency !== currency && currency === 'USD' && own.usdAmount > 0 && amount(own) > 0) { total = Math.round(total * (amount(own) / own.usdAmount) * 100) / 100; currency = own.currency; }
                rows.push({ roomName: [room.name, bed.description].filter(Boolean).join(', ') || null, ratePlan: o.title || o.owsCode || null, memberRate: false, priceCondition: priceCondition(o.title), currency,
                    priceTotalInclTax: allIn ? total : null, priceBeforeTax: allIn ? null : total, taxesAndFees: null,
                    refundable: o.cancellationBy ? Date.parse(o.cancellationBy) > Date.parse(stay.today) : null, mealPlan: /breakfast/i.test(o.title || '') ? 'breakfast' : null, roomsLeft: bed.remainingUnits ?? null });
            }
        }
    }
    return rows;
}

export async function fetchRates(target, stay, { browser }) {
    const { checkIn, checkOut, adults } = stay; const f = 'generalReservationForm';
    const bookingUrl = `https://www.fourseasons.com/${target.code}/accommodations/?${f}.checkInDate=${checkIn}&${f}.checkOutDate=${checkOut}&${f}.guestCountPerRoom[0].adultCount=${adults}&${f}.guestCountPerRoom[0].childCount=0&cawConfig.customBooker=true&roomFindingMethod=eCAW`;
    const none = (status) => ({ status, hotelName: null, rows: [], bookingUrl });
    if (stay.childrenAges?.length) return none('children_not_supported');
    const { status, answers } = await browser.read(bookingUrl, { need: ['offers'], wants: { asked: (u, m) => m === 'POST' && /\/resultSets$/.test(u), offers: (u, m) => m === 'GET' && /\/resultSets\/[\w-]+/.test(u) } });
    if (status === 404) return none('not_on_sale');
    const data = answers.offers?.data;
    if (!Array.isArray(data?.hotelOptions)) return none('unparseable');
    const sent = answers.asked?.sent || '';
    if (!sent.includes(checkIn) || !sent.includes(checkOut)) return none('unparseable'); // the page asked for other dates
    const rows = parseOffers(data, stay); const name = data.hotelOptions[0]?.propertyName;
    return { status: rows.length ? 'ok' : 'no_availability', hotelName: name ? `Four Seasons ${name}` : null, rows, currency: rows[0]?.currency || null, bookingUrl };
}
