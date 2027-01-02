// iHotelier (TravelClick) booking pages, used by FIVE, Rove and many independent hotels. The page takes its rooms and prices from an open data address that answers a plain request: no browser, no key.
// The address with the hotel's details asks for a key (401), so it is not used. The prices are always in the hotel's own currency, whatever currency is asked for (6 hotels in 3 currencies each, 29 Dec 2026),
// but the answer does not name it. For the hotels below it is known; for any other hotel it is proven with src/currency.js, and without proof the booking page itself
// is opened once in a normal Chrome, which loads the hotel's list of currencies with its own one marked (2 Jan 2027).
import { priceCondition } from './rateterms.js';
import { proveCurrency } from '../currency.js';

export const site = 'reservations.travelclick.com';
export const oneSite = true;
// Booking numbers from the hotels' own pages, 29 Dec 2026
const ROVE = { downtown: 106961, 'rove-downtown': 106961, 'rove-la-mer-beach': 111997, 'rove-expo-2020': 111996, 'rove-dubai-marina': 106971, 'rove-city-walk': 114050, 'rove-city-centre-deira-dubai': 106967, 'rove-city-centre': 106967, 'rove-trade-centre': 106969,
    'rove-healthcare-city-bur-dubai': 106965, 'rove-healthcare-city': 106965, 'rove-dubai-parks-resorts-jebel-ali': 107922, 'rove-at-the-park': 107922, 'rove-jbr': 9877700 };
const FIVE = { palmjumeirah: 103185, jumeirahvillage: 110173, luxejbr: 116094, zurich: 114979 };

// Name and own currency of each hotel, as its booking page shows them. Prices are asked in this currency only: a converted price is not the hotel's price.
const HOTELS = { 106961: { name: 'Rove Downtown Dubai', currency: 'AED' },
    111997: { name: 'Rove La Mer Beach', currency: 'AED' },
    111996: { name: 'Rove Expo City', currency: 'AED' },
    106971: { name: 'Rove Dubai Marina', currency: 'AED' },
    114050: { name: 'Rove City Walk', currency: 'AED' },
    106967: { name: 'Rove City Centre, Deira', currency: 'AED' },
    106969: { name: 'Rove Trade Centre', currency: 'AED' },
    106965: { name: 'Rove Bur Dubai - Healthcare City', currency: 'AED' },
    107922: { name: 'Rove At The Park', currency: 'AED' },
    9877700: { name: 'Rove JBR', currency: 'AED' },
    103185: { name: 'FIVE Palm Jumeirah Dubai', currency: 'AED' },
    110173: { name: 'FIVE Jumeirah Village Dubai', currency: 'AED' },
    116094: { name: 'FIVE Luxe JBR', currency: 'AED' },
    114979: { name: 'FIVE Zurich', currency: 'CHF' } };

export function parseTarget(url) {
    try {
        const u = new URL(url); const host = u.hostname.toLowerCase().replace(/^www\./, '');
        const make = (code, at, name) => (code ? { engine: 'ihotelier', code: String(code), host: at, site: name } : null);
        if (host === 'reservations.travelclick.com') return make(u.pathname.match(/^\/(\d{3,8})(?:\/|$)/)?.[1], host, site);
        if (host === 'reservations.rovehotels.com') return make(u.pathname.match(/^\/(\d{3,8})(?:\/|$)/)?.[1], host, 'rovehotels.com');
        if (host === 'rovehotels.com') { const slug = u.pathname.toLowerCase().match(/^\/[a-z]{2}\/hotels\/([a-z0-9-]+)/)?.[1]; return Object.hasOwn(ROVE, slug || '') ? make(ROVE[slug], 'reservations.rovehotels.com', host) : null; }
        // Many hotels keep this booking page under their own name: reservations.hotel.com/12345
        if (/^(reservations?|bookings?)\.[a-z0-9-]+\.[a-z.]{2,8}$/.test(host) && /^\/\d{4,8}\/?$/.test(u.pathname)) return make(u.pathname.match(/\d+/)[0], host, host.replace(/^[a-z]+\./, ''));
        const five = host.match(/^([a-z]+)\.fivehotelsandresorts\.com$/)?.[1];
        return five && Object.hasOwn(FIVE, five) ? make(FIVE[five], 'reservations.travelclick.com', 'fivehotelsandresorts.com') : null;
    } catch { return null; }
}
export function parseAvail(data, { today }) {
    const rows = [];
    for (const s of data?.roomStays || []) {
        const plans = new Map((s.rateplans || []).map((p) => [p.rateplanId, p]));
        for (const room of s.roomtypes || []) for (const p of room.products || []) {
            const t = p.total || {}; const plan = plans.get(p.productId) || {}; const name = plan.ratePlanName?.trim() || null;
            if (p.isAvailable === false || !(t.amountAfterTaxRoom > 0)) continue;
            const end = plan.cancellationPolicy?.cancellationDeadlines?.[0]?.deadLineDate;
            const refundable = plan.cancellationPolicy?.nonRefundable === true || /non[- ]?refundable/i.test(name || '') ? false : end ? end > today : null;
            rows.push({ roomName: room.roomName?.trim() || null, ratePlan: name, memberRate: /\bmembers?\b|loyalty/i.test(`${name} ${p.type}`), priceCondition: plan.isConfidential ? 'condition_unknown' : priceCondition(name),
                priceTotalInclTax: t.amountAfterTaxRoom, priceBeforeTax: t.amountBeforeTaxRoom ?? null, taxesAndFees: t.taxAmountTotal ?? null, refundable,
                mealPlan: /all[- ]inclusive/i.test(name || '') ? 'all inclusive' : /half[- ]board/i.test(name || '') ? 'half board' : /breakfast/i.test(name || '') ? 'breakfast' : null, roomsLeft: Number(p.quantityRemaining) || null });
        }
    }
    return rows;
}
const us = (d) => { const [y, m, day] = d.split('-'); return `${m}/${day}/${y}`; };
const AVAIL = 'https://api.amd.galaxy.tf/be5-shop/v2/hotels';

const proven = new Map(); // hotel number → { currency, inclTax }, for the other dates of the run
export async function fetchRates(target, stay, { http, httpDirect, clue = null, fxRate = null, browser = null }) {
    const { checkIn, checkOut, adults, childrenAges = [] } = stay; const { code } = target; let hotel = HOTELS[code] || proven.get(code);
    const none = (status) => ({ status, hotelName: hotel?.name || null, rows: [], bookingUrl: `https://${target.host}/${code}?datein=${us(checkIn)}&dateout=${us(checkOut)}&adults=${adults}&children=0&rooms=1${hotel ? `&currency=${hotel.currency}` : ''}` });
    if (childrenAges.length) return none('children_not_supported');
    if (!hotel && !clue && !browser) return none('currency_unknown');
    const body = { roomStay: { startDate: checkIn, endDate: checkOut, guestCount: { adults, infants: 0, children: { ages: null, count: 0 } }, roomQuantity: 1, productSearchCriteria: { sortingPreference: 'SORT_BY_ORDER', includeUnavailable: false } },
        languageCode: 'EN_US', partnerIdentifier: 'WEB5_Desktop', bookerIdentifier: '', disableLocaitonSharing: false, currencyCode: hotel?.currency || 'USD', tpaExtension: [], includeNightlyRates: true };
    const { data } = await (httpDirect || http).request(`${AVAIL}/${code}/avail`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body) });
    if (String(data?.hotelCode) !== code || !Array.isArray(data.roomStays) || !sameNights(data, stay)) return none('unparseable');
    let rows = parseAvail(data, stay); if (!rows.length) return none('no_availability');
    if (!hotel) {
        // Google's link names the room and the rate its amount belongs to: the same product here must be the same money
        let found = null;
        if (clue) {
            const at = new URL(clue.link).searchParams; const [m, d, y] = String(at.get('datein')).split('/');
            const same = `${y}-${m}-${d}` === checkIn && new URL(clue.link).pathname.startsWith(`/${code}`) ? data.roomStays.flatMap((s) => s.roomtypes || []).filter((r) => String(r.roomtypeId) === at.get('roomtypeID')).flatMap((r) => r.products || []).find((p) => String(p.productId) === at.get('rateplanID')) : null;
            found = same && await proveCurrency({ after: same.total?.amountAfterTaxRoom, before: same.total?.amountBeforeTaxRoom }, clue, fxRate);
        }
        if (!found && browser) {
            const { answers } = await browser.read(none('').bookingUrl, { wants: { money: (u) => u.includes(`/hotel/${code}/info/currencies`) } });
            const own = (answers.money?.data?.currencies || []).filter((c) => c.isDefaultCurrency === true); if (own.length === 1 && /^[A-Z]{3}$/.test(own[0].currencyCode || '')) found = { currency: own[0].currencyCode, inclTax: null };
        }
        if (!found) return none('currency_unknown');
        proven.set(code, hotel = found);
    }
    // Google adds a tax that this hotel's amounts leave out: then they are prices before tax
    if (hotel.inclTax === false) rows = rows.map((r) => ({ ...r, priceBeforeTax: r.priceTotalInclTax, priceTotalInclTax: null, taxesAndFees: null }));
    // The same amount with and without tax: the page names no tax, so whether it is in the price is not known
    if (hotel.inclTax === null) rows = rows.map((r) => (r.priceBeforeTax > 0 && r.priceTotalInclTax > r.priceBeforeTax ? r : { ...r, priceTaxNotStated: r.priceTotalInclTax, priceTotalInclTax: null, priceBeforeTax: null, taxesAndFees: null }));
    return { ...none('ok'), rows, currency: hotel.currency };
}
// Every priced product lists its nights: they must be the nights asked.
function sameNights(data, { checkIn, nights }) {
    for (const p of data.roomStays.flatMap((s) => s.roomtypes || []).flatMap((r) => r.products || [])) {
        const n = p.nightlyRates || []; if (n.length && (n[0].date !== checkIn || (nights && n.length !== nights))) return false;
    }
    return true;
}
