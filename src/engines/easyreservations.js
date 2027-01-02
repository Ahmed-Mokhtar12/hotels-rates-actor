// Hotel Easy Reservations (HERX), the booking page of independent hotels in Italy. The page, opened in a normal Chrome, carries its rooms and prices as public hotel data (schema.org), with the dates.
import { priceCondition } from './rateterms.js';

export const site = 'hoteleasyreservations.it';
export const oneSite = true;
export function parseTarget(url) {
    try { const u = new URL(url); const code = /^(www\.)?hoteleasyreservations\.it$/i.test(u.hostname) ? u.searchParams.get('hotel') : null; return /^\d{1,6}$/.test(code || '') ? { engine: 'easyreservations', code } : null; } catch { return null; }
}
const text = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
// The offers of the page once it holds the dates asked; null while it is still loading. Prices are for the stay, only the local tourist tax comes on top
export function offersOn(html, { checkIn, checkOut }) {
    for (const [, body] of String(html).matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
        let j; try { j = JSON.parse(body); } catch { continue; }
        const rooms = []; const away = []; let name = null; const stack = [j];
        while (stack.length) {
            const o = stack.pop(); if (!o || typeof o !== 'object') continue; if (Array.isArray(o)) { stack.push(...o); continue; }
            const type = [].concat(o['@type'] || []); if (type.some((t) => /^(Hotel|LodgingBusiness|BedAndBreakfast|Resort|ApartmentComplex)$/.test(t)) && o.name) name ||= text(o.name);
            for (const f of [].concat(o.offers || [])) if (f?.availabilityStarts) rooms.push({ room: text(o.name), ...f });
            for (const p of [].concat(o.additionalProperty || [])) if (p?.propertyID === 'availability' && String(p.description).includes(`from ${checkIn} to ${checkOut}`)) away.push(o.name);
            stack.push(...Object.values(o));
        }
        const offers = rooms.filter((f) => f.availabilityStarts === checkIn && f.availabilityEnds === checkOut);
        if (offers.length || away.length) return { name, offers, away: away.length };
    }
    return null;
}
export async function fetchRates(target, stay, { browser }) {
    const { checkIn, nights, adults, childrenAges = [] } = stay;
    const bookingUrl = `https://www.hoteleasyreservations.it/herx/client/index.html?form=search&hotel=${target.code}&hlang=en&dtfrom=${checkIn.replaceAll('-', '')}&numnotti=${nights}&numpersone=${adults}`;
    const none = (status, name = null) => ({ status, hotelName: name, rows: [], bookingUrl });
    if (childrenAges.length) return none('children_not_supported');
    const { status, shown } = await browser.read(bookingUrl, { shown: (html) => offersOn(html, stay) });
    if (status === 404) return none('engine_not_found');
    if (!shown) return none('unparseable');
    const rows = []; let currency = null; const seen = new Set();
    for (const f of shown.offers) {
        const url = new URLSearchParams(String(f.url).split('?')[1]?.replace(/&amp;/g, '&')); const price = Number(f.lowPrice ?? f.price);
        if (!(price > 0) || !/^[A-Z]{3}$/.test(f.priceCurrency || '') || (currency && currency !== f.priceCurrency) || Number(url.get('numpersone')) !== adults || url.get('hotel') !== target.code || !/stay/i.test(f.description || '')) continue;
        if (seen.has(`${f.room}|${price}`)) continue; seen.add(`${f.room}|${price}`); currency = f.priceCurrency;
        rows.push({ roomName: f.room || null, ratePlan: null, memberRate: false, priceCondition: priceCondition(f.room), priceTotalInclTax: price, priceBeforeTax: null, taxesAndFees: null, refundable: null, mealPlan: null, roomsLeft: null });
    }
    if (shown.offers.length && !rows.length) return none('unparseable', shown.name);
    return { ...none(rows.length ? 'ok' : 'no_availability', shown.name), rows, currency };
}
