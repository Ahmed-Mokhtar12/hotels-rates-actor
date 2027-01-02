// Pegasus (pegsbe.com), the booking page of independent hotels and small groups, mostly in the United States. The page is opened in a normal Chrome and the list of rooms it loads is read:
// the same list refuses a plain request (403, 2 Jan 2027). Its robots.txt allows the pages.
import { priceCondition } from './rateterms.js';

export const site = 'pegsbe.com';
export const oneSite = true;
export function parseTarget(url) {
    try { const sub = new URL(url).hostname.toLowerCase().match(/^([a-z0-9-]{2,60})\.book\.pegsbe\.com$/)?.[1]; return sub && sub !== 'www' ? { engine: 'pegasus', code: sub } : null; } catch { return null; }
}
const text = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
// Each room comes with its cheapest rate: the whole stay, before and after tax and fees. The page asks in the hotel's own currency, which the answer proves with its own default amount.
export function parseRooms(data, { checkIn, nights }) {
    const rows = []; let currency = null; const list = data?.data?.availableRooms; if (!Array.isArray(list)) return null;
    for (const r of list) {
        const all = r.totalDiscountedPriceByCurrency || {}; const cur = Object.keys(all); const t = all[cur[0]]; const night = r.discountedAveragePriceByCurrency?.[cur[0]]?.totalPriceAfterTax;
        if (cur.length !== 1 || !/^[A-Z]{3}$/.test(cur[0]) || !(t.totalPriceAfterTax > 0) || (currency && currency !== cur[0])) continue;
        const days = (r.nightlyRates || []).map((n) => n.effectiveDate); if (days[0] !== checkIn || days.length !== nights || !(Math.abs(r.priceByDefaultCurrency - night) < 0.02)) continue;
        currency = cur[0]; const rate = r.lowestPricedRate || {}; const plan = rate.policyDetails?.policies?.[0] || {}; const bed = (r.bedTypes || []).find((b) => b.bedTypeCode === r.defaultBedType) || r.bedTypes?.[0] || {};
        const words = `${plan.policyName || ''} ${r.dprTagLine || ''} ${rate.ratePlanName || ''}`; const ends = plan.cancellationPolicyInfoList?.[0];
        rows.push({ roomName: text(r.name) || null, ratePlan: text(rate.ratePlanName || plan.policyName) || null, memberRate: bed.isLoyaltyRate === true || /\bmembers?\b|loyalty/i.test(words), priceCondition: priceCondition(words),
            priceTotalInclTax: t.totalPriceAfterTax, priceBeforeTax: t.totalPriceBeforeTax ?? null, taxesAndFees: t.totalTaxDisplay ?? null,
            refundable: ends?.isCancellationAllowed === false || plan.pastCancellationDate === true ? false : ends?.isCancellationAllowed === true ? true : null, mealPlan: null, roomsLeft: Number(bed.availableRooms) || null });
    }
    return { rows, currency, listed: list.length };
}
export async function fetchRates(target, stay, { browser }) {
    const { checkIn, checkOut, nights, adults, childrenAges = [] } = stay;
    const bookingUrl = `https://${target.code}.book.pegsbe.com/rooms?CheckinDate=${checkIn}&LOS=${nights}&Adults_1=${adults}&Rooms=1`;
    const none = (status, name = null) => ({ status, hotelName: name, rows: [], bookingUrl });
    if (childrenAges.length) return none('children_not_supported');
    const { status, answers } = await browser.read(bookingUrl, { need: ['rooms'], wants: { rooms: (u, m) => m === 'GET' && /\/availableRooms\?/.test(u), about: (u) => /\/propertyInfo\?/.test(u) } });
    if (status === 404) return none('engine_not_found');
    const name = hotelName(answers.about?.data); const asked = answers.rooms ? new URL(answers.rooms.url).searchParams : null; const found = parseRooms(answers.rooms?.data, stay);
    if (!found || asked.get('arrivalDate') !== checkIn || asked.get('departureDate') !== checkOut || Number(asked.get('numberOfAdults')) !== adults) return none('unparseable', name); // the page asked for another stay
    if (found.listed && !found.rows.length) return none('unparseable', name);
    return { ...none(found.rows.length ? 'ok' : 'no_availability', name), rows: found.rows, currency: found.currency };
}
function hotelName(info) { const d = info?.data; const x = d?.hotels?.[0] || d?.propertyInfo || d?.property || d || {}; return text(x.propertyName || x.hotelName || x.name) || null; }
