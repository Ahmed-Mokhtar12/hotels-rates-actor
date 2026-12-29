// WebHotelier (reserve-online.net), the booking page of many independent hotels in Greece, Cyprus and Italy. Its robots.txt allows every page. The page is opened in a normal Chrome and the list of rooms it loads is read:
// the same list refuses other clients (403, 29 Dec 2026).
import { priceCondition } from './rateterms.js';

export const site = 'reserve-online.net';
export const oneSite = true;
export function parseTarget(url) {
    try {
        const u = new URL(url); const sub = u.hostname.toLowerCase().match(/^([a-z0-9-]+)\.reserve-online\.net$/)?.[1];
        if (!sub) return null;
        const code = sub === 'www' ? u.searchParams.get('property') : sub;
        return /^[a-z0-9-]{2,40}$/i.test(code || '') ? { engine: 'webhotelier', code: code.toUpperCase(), sub: sub === 'www' ? null : sub } : null;
    } catch { return null; }
}
const text = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&rsquo;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
const attr = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1] ?? null;

// The answer has the list as HTML, in the visitor's currency, and the same offers as public hotel data (schema.org) in the hotel's own currency. The amounts are taken from the second.
// Only rates marked AVL can be booked for the dates asked: the others need another length of stay or are sold out.
export function parseList(data, stay) {
    const html = data?.html; if (typeof html !== 'string') return null;
    let ld = null; try { ld = typeof data.jsonld === 'string' ? JSON.parse(data.jsonld) : data.jsonld; } catch { /* without it there is no price */ }
    const offers = new Map([].concat(ld?.makesOffer || []).map((o) => [String(o.identifier), o])); const rows = []; let room = null; let currency = null; let open = 0; let listed = false; let short = false;
    for (const [, tag, body] of html.matchAll(/<tr\b([^>]*)>([\s\S]*?)<\/tr>/g)) {
        if (/class="[^"]*\broom\b/.test(tag)) { room = text(body.match(/<td[^>]*class="[^"]*\bname\b[^"]*"[^>]*>([\s\S]*?)<\/td>/)?.[1]) || null; continue; }
        const status = attr(tag, 'data-status'); if (!status) continue; listed = true;
        if (status === 'MIN') short = true;
        if (status !== 'AVL') continue; open++;
        const o = offers.get(attr(tag, 'data-rate')); const p = o?.priceSpecification || {};
        if (!(p.price > 0) || !/^[A-Z]{3}$/.test(p.priceCurrency || '') || !String(o.checkinTime).startsWith(stay.checkIn) || !String(o.checkoutTime).startsWith(stay.checkOut)) continue;
        if (currency && currency !== p.priceCurrency) continue; currency = p.priceCurrency;
        const all = p.valueAddedTaxIncluded === true; // the tax listed apart is only the local one, VAT stays inside: so no split into price and tax
        const plan = text(body.match(/<p[^>]*class="title"[^>]*>([\s\S]*?)<\/p>/)?.[1]) || null;
        const spec = body.match(/<td[^>]*class="[^"]*\bspec\b[^"]*"[^>]*>([\s\S]*?)<\/td>/)?.[1] || ''; const words = text(spec);
        rows.push({ roomName: room, ratePlan: plan, memberRate: /\bmembers?\b|\bloyalty\b/i.test(plan || ''), priceCondition: priceCondition(plan),
            priceTotalInclTax: all ? p.price : null, priceBeforeTax: all ? null : p.price, taxesAndFees: null,
            refundable: /non[- ]*refundable/i.test(words) ? false : /free cancellation/i.test(words) ? true : null,
            mealPlan: /all[- ]inclusive/i.test(words) ? 'all inclusive' : /full[- ]board/i.test(words) ? 'full board' : /half[- ]board/i.test(words) ? 'half board' : /\bbreakfast\b/i.test(words) && !/without breakfast|breakfast not/i.test(words) ? 'breakfast' : null, roomsLeft: null });
    }
    return { rows, currency, open, short, listed, name: ld?.name || null };
}
const list = (u, m) => m === 'POST' && /\.reserve-online\.net\/avl(\?|$)/.test(u);

export async function fetchRates(target, stay, { browser }) {
    const { checkIn, checkOut, adults, childrenAges = [] } = stay;
    const bookingUrl = `https://${target.sub || 'www'}.reserve-online.net/?${new URLSearchParams({ ...(target.sub ? {} : { property: target.code }), checkin: checkIn, checkout: checkOut, adults: String(adults), children: '0', rooms: '1', lang: 'en' })}`;
    const none = (status, name = null) => ({ status, hotelName: name, rows: [], bookingUrl });
    if (childrenAges.length) return none('children_not_supported');
    const { status, answers } = await browser.read(bookingUrl, { wants: { list } });
    if (status === 404) return none('engine_not_found');
    const sent = new URLSearchParams(answers.list?.sent || ''); const found = parseList(answers.list?.data, stay);
    if (!found?.listed || sent.get('checkin') !== checkIn || sent.get('checkout') !== checkOut || Number(sent.get('adults')) !== adults) return none('unparseable');
    if (found.open && !found.rows.length) return none('unparseable', found.name); // rooms on sale, but no amount in the hotel's own currency
    return { ...none(found.rows.length ? 'ok' : found.short ? 'min_stay' : 'no_availability', found.name), rows: found.rows, currency: found.currency };
}
