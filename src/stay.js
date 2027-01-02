// One Google hotel page -> the rows and summary fields of one hotel-stay. Used for typed hotels and for chain mode.
import { makeRate, rowPrice } from './schema.js';
import { wrongSymbol } from './google.js';
import { setSites, setSameTerms, setOwnRooms } from './terms.js';

const lowest = (xs, val) => (xs.length ? xs.reduce((a, b) => (val(a) <= val(b) ? a : b)) : null);
const total = (o) => o.stayTotalInclTax;
const percent = (gap, of) => Math.round((gap / of) * 1000) / 10;

function googleRate(base, o, more, nights) {
    const beforeTax = o.nightlyBase != null ? o.nightlyBase * nights : null;
    return makeRate({ ...base, children: 0, engine: 'google', provider: o.provider, // Google prices are for adults only
        priceBeforeTax: beforeTax, taxesAndFees: beforeTax != null ? Math.max(0, total(o) - beforeTax) : null, // Google rounds each figure
        priceTotalInclTax: total(o), pricePerNightInclTax: o.nightlyInclTax, refundable: o.freeCancellation ? true : null, ...more });
}

// Why a page's prices may not be used, or 'ok'. A missing proof counts as a wrong one: such a price is never delivered.
export function pageProblem(p, { checkIn, checkOut, currency }) {
    if (p.status === 'not_opened' || p.status === 'not_read') return 'not_read';
    if (p.status !== 'ok') return p.status;
    if (!p.dates) return 'date_unproven';
    if (p.dates[0] !== checkIn || p.dates[1] !== checkOut) return 'date_mismatch';
    if (p.offers.every((o) => wrongSymbol(o.currencySymbol, currency))) return 'currency_mismatch';
    return 'ok';
}

export function googleStay(p, { base, sum, url, currency, nights, includeAllOffers, includeRooms }) {
    sum.googleStatus = pageProblem(p, { checkIn: base.checkIn, checkOut: base.checkOut, currency });
    sum.availableForNights = p.availableForNights ?? null;
    if (sum.googleStatus !== 'ok') return [];
    const rows = []; const offers = p.offers.filter((o) => total(o) > 0 && !wrongSymbol(o.currencySymbol, currency));
    const own = offers.filter((o) => o.official); const sites = offers.filter((o) => !o.official);
    const row = { ...base, googleEntityKey: sum.googleEntityKey, currencyReturned: currency, sourceUrl: url, visitorCountry: p.visitorCountry };
    sum.googleStatus = own.length ? 'ok' : 'no_official_price'; sum.googleCurrency = currency;
    const cheapest = lowest(sites, total);
    if (cheapest) { sum.otaMin = total(cheapest); sum.otaMinProvider = cheapest.provider; }
    setSites(sum, sites);
    if (includeAllOffers) for (const o of sites) rows.push(googleRate(row, o, { source: 'google_ota', bookingUrl: url }, nights));
    const open = own.filter((o) => o.condition === 'public');
    const best = lowest(open.length ? open : own, total);
    if (best) {
        const bookingUrl = p.officialUrl || p.website || url;
        sum.googleOfficial = total(best); sum.googleOfficialProvider = best.provider; sum.officialCondition = best.condition; sum.visitorCountry = p.visitorCountry;
        rows.push(googleRate(row, best, { source: 'google_official', bookingUrl, memberRate: best.condition === 'public' ? false : null, priceCondition: best.condition }, nights));
        if (best.member) {
            sum.memberPrice = total(best.member);
            rows.push(googleRate(row, { ...best, ...best.member }, { source: 'google_official', bookingUrl, ratePlan: 'member rate', memberRate: true, priceCondition: 'member' }, nights));
        }
    }
    if (best) setOwnRooms(sum, best);
    setSameTerms(sum, best, sites);
    if (includeRooms && best?.rooms) {
        for (const r of best.rooms) {
            rows.push(googleRate(row, { ...r, provider: best.provider }, { source: 'google_official_room', bookingUrl: p.officialUrl || p.website || url, roomName: r.name, bedType: r.bed, roomGuests: r.guests, mealPlan: r.breakfast ? 'breakfast' : null,
                freeCancellationUntil: r.freeCancellationUntil, memberRate: r.condition === 'member' ? true : r.condition === 'public' ? false : null, priceCondition: r.condition }, nights));
        }
    }
    return rows;
}

// Lowest price anyone can book in the hotel's own booking engine; the member-only price is reported apart.
export function setLowestDirect(sum, rates, currency) {
    const val = rowPrice;
    const priced = rates.filter((r) => val(r) > 0);
    const best = lowest(priced.filter((r) => !r.memberRate && r.priceCondition !== 'condition_unknown'), val); const member = lowest(priced.filter((r) => r.memberRate), val);
    if (best) {
        sum.lowestDirect = val(best); sum.lowestDirectCurrency = best.currencyReturned; sum.lowestDirectBasis = best.priceTotalInclTax != null ? 'inclTax' : best.priceBeforeTax != null ? 'beforeTax' : 'taxNotStated';
        const same = String(best.currencyReturned || '').toUpperCase() === currency.toUpperCase();
        sum.directInCurrency = same ? best.priceTotalInclTax : best.priceTotalInclTax != null ? best.priceTotalConverted ?? null : null;
    }
    if (member) { sum.lowestMember = val(member); sum.lowestDirectCurrency = sum.lowestDirectCurrency || member.currencyReturned; }
}

// Hotel's public price minus the cheapest booking site, both with taxes and in the currency asked for. Below zero: the hotel is cheaper.
export function setGap(sum) {
    const google = sum.officialCondition === 'condition_unknown' ? null : sum.googleOfficial;
    for (const k of ['parityDiff', 'gapPct', 'gapMajorSites', 'gapMajorSitesPct']) delete sum[k];
    // The hotel's own price first, then the chain's own, then the one the hotel gives to Google
    const own = sum.directInCurrency ?? sum.chainInCurrency; const official = own ?? google;
    if (official != null && sum.otaMin != null) {
        sum.parityDiff = official - sum.otaMin; sum.gapPct = percent(sum.parityDiff, sum.otaMin);
        if (sum.majorSiteMin != null) { sum.gapMajorSites = official - sum.majorSiteMin; sum.gapMajorSitesPct = percent(sum.gapMajorSites, sum.majorSiteMin); }
        sum.parityNote = own != null && own !== (sum.directInCurrency != null ? sum.lowestDirect : sum.chainApiOfficial) ? 'hotel price converted with the daily reference rate' : null;
    } else if (sum.officialCondition === 'condition_unknown') sum.parityNote = 'the hotel price may have a condition (members, a country), so it is not compared';
    else sum.parityNote = 'needs official and OTA price in same currency incl. tax';
}
