// Normalized rows (v1). Changing required fields needs CONTRACT.md update.
export const ROW = { RATE: 'rate', SUMMARY: 'hotelSummary', ERROR: 'error' };
const num = (v) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Math.round(Number(v) * 100) / 100);
const str = (s) => (s === null || s === undefined ? null : (String(s).trim() || null));

export function makeRate(f) {
    return {
        rowType: ROW.RATE,
        hotelKey: f.hotelKey, hotelName: str(f.hotelName), source: f.source, engine: f.engine, provider: str(f.provider),
        chain: f.chain || null, googleEntityKey: f.googleEntityKey || null, roomName: str(f.roomName), ratePlan: str(f.ratePlan), memberRate: f.memberRate ?? null, priceCondition: f.priceCondition || (f.memberRate === true ? 'member' : null), visitorCountry: f.visitorCountry || null, mealPlan: str(f.mealPlan), refundable: f.refundable ?? null, freeCancellationUntil: f.freeCancellationUntil || null, bedType: str(f.bedType), roomGuests: f.roomGuests ?? null,
        priceBeforeTax: num(f.priceBeforeTax), taxesAndFees: num(f.taxesAndFees), priceTotalInclTax: num(f.priceTotalInclTax),
        pricePerNightInclTax: num(f.pricePerNightInclTax), priceBasis: f.priceBasis || 'perStay',
        currencyRequested: f.currencyRequested, currencyReturned: f.currencyReturned || null,
        checkIn: f.checkIn, checkOut: f.checkOut, nights: f.nights, adults: f.adults, children: f.children || 0,
        // Google shows prices already converted to the requested currency at scrape time
        fxSource: f.fxSource || (String(f.source || '').startsWith('google') ? 'google (live, at scrape time)' : null),
        fxDate: f.fxDate || (String(f.source || '').startsWith('google') ? new Date().toISOString().slice(0, 10) : null),
        available: f.available ?? true, roomsLeft: f.roomsLeft ?? null, bookingUrl: str(f.bookingUrl), sourceUrl: str(f.sourceUrl), scrapedAt: new Date().toISOString(),
    };
}
// Plain-language reason when a hotel-stay has no official price
const NO_PRICE = {
    permanently_closed: 'Google marks this hotel as permanently closed.',
    temporarily_closed: 'Google marks this hotel as temporarily closed.',
    no_rates_on_google: 'No seller, including the hotel, gives Google a price for this hotel.',
    no_prices: 'No price is shown on Google for these dates.',
    no_official_price: 'Only booking sites show a price on Google for these dates; the hotel itself does not.',
    date_mismatch: 'Google answered for other dates, so its prices were not used.',
    date_unproven: 'The page did not say which dates its prices are for, so they were not used.',
    currency_mismatch: 'Google answered in another currency, so its prices were not used.',
    not_read: 'Google sent no complete answer for this hotel, even after new tries. This is on our side, not the hotel\'s. Try again later, or type the full hotel name with its city.',
    layout_unknown: 'The Google page has a form this Actor does not know yet. This is on our side, not the hotel\'s.',
    not_identified: 'No hotel on Google matches this input well enough.',
    address_conflict: 'The hotel code in this address does not belong to the hotel named in it. Open the page of the hotel you want, copy its address again, or type the hotel name with its city.',
    wrong_place: 'A hotel with this name exists, but in another place than the one you typed.',
    ambiguous_name: 'The name fits several hotels. Add the full name and city.',
    no_hotel_name: 'No hotel name could be read from the URL. Add it as "URL | hotel name".',
    unsupported_address: 'This is not a hotel\'s own web address. Give the hotel name with its city, or its own website.',
    consent: 'Google asked for cookie consent instead of showing prices. Try again later.',
    blocked: 'Google blocked the request. Try again later.',
    error: 'The page could not be read. Try again later.',
};
const CHAIN_SAYS = { restricted_los: ' The chain\'s own booking system does not accept a stay of this length on these dates.', error: ' The chain\'s own booking system did not answer for this hotel.', sold_out: ' The chain\'s own booking system says it is sold out.', closed: ' The chain\'s own booking system says it is not open for sale on these dates.' };
export function noPriceReason(f) {
    if (f.googleOfficial != null || f.lowestDirect != null || f.lowestMember != null || f.chainApiOfficial != null) return null;
    if (!NO_PRICE[f.googleStatus]) return null;
    const stay = f.googleStatus === 'no_prices' && f.availableForNights ? ` Google says the hotel has rooms for a ${f.availableForNights}-night stay.` : '';
    const options = f.didYouMean?.length ? ` Did you mean: ${f.didYouMean.join(' / ')}?` : '';
    return NO_PRICE[f.googleStatus] + stay + options + (CHAIN_SAYS[f.chainApiStatus] || '');
}
// One word per hotel-stay for people and spreadsheets; the details are in googleStatus and directStatus
export function stayStatus(f) {
    if (f.duplicateOf) return 'duplicate';
    if (f.googleOfficial != null || f.lowestDirect != null || f.lowestMember != null || f.chainApiOfficial != null) return 'priced';
    if (/^(ambiguous_name|address_conflict|not_identified|wrong_place|no_hotel_name|unsupported_address)$/.test(f.googleStatus)) return 'check_name';
    if (/^(blocked|error|not_read|layout_unknown|date_mismatch|date_unproven|currency_mismatch|consent)$/.test(f.googleStatus)) return 'not_read';
    return f.otaMin != null ? 'only_booking_sites' : 'no_price';
}
export function makeSummary(f) {
    return {
        rowType: ROW.SUMMARY,
        hotelKey: f.hotelKey, input: f.input, hotelName: str(f.hotelName), chain: f.chain || null, chainName: f.chainName || null, location: f.location || null, googleEntityKey: f.googleEntityKey || null, googlePointOfSale: f.googlePointOfSale || null, website: str(f.website), address: str(f.address), distanceKm: f.distanceKm == null ? null : Math.round(f.distanceKm), matchConfidence: f.matchConfidence || null, chainVerifiedBy: f.chainVerifiedBy || null,
        engine: f.engine || null, engineId: f.engineId || null, directStatus: f.directStatus, googleStatus: f.googleStatus, noPriceReason: noPriceReason(f),
        status: stayStatus(f), message: f.duplicateOf ? `Same hotel as "${f.duplicateOf}", so it is not charged again.` : noPriceReason(f), duplicateOf: f.duplicateOf || null,
        checkIn: f.checkIn, checkOut: f.checkOut, nights: f.nights ?? null, adults: f.adults, children: f.children || 0, currency: f.googleCurrency || f.currency || null,
        lowestDirect: num(f.lowestDirect), lowestDirectCurrency: f.lowestDirectCurrency || null, lowestDirectBasis: f.lowestDirectBasis || null, lowestMember: num(f.lowestMember),
        googleOfficial: num(f.googleOfficial), officialCondition: f.officialCondition || null, memberPrice: num(f.memberPrice), visitorCountry: f.visitorCountry || null, otaMin: num(f.otaMin), otaMinProvider: str(f.otaMinProvider), googleCurrency: f.googleCurrency || null,
        googleEntityName: str(f.googleEntityName), googleOfficialProvider: str(f.googleOfficialProvider), parityDiff: num(f.parityDiff), gapPct: f.gapPct ?? null, parityNote: f.parityNote || null,
        bookingPrice: num(f.bookingPrice), expediaPrice: num(f.expediaPrice), majorSiteMin: num(f.majorSiteMin), majorSiteProvider: str(f.majorSiteProvider), gapMajorSites: num(f.gapMajorSites), gapMajorSitesPct: f.gapMajorSitesPct ?? null, sellersFound: f.sellersFound ?? null,
        roomList: f.roomList || null, roomRatesFound: f.roomRatesFound ?? null, lowestRefundable: num(f.lowestRefundable), refundableUntil: f.refundableUntil || null, lowestWithBreakfast: num(f.lowestWithBreakfast),
        sameTermsOfficial: num(f.sameTermsOfficial), sameTermsSite: num(f.sameTermsSite), sameTermsProvider: str(f.sameTermsProvider), sameTermsBasis: f.sameTermsBasis || null, sameTermsGap: num(f.sameTermsGap), sameTermsGapPct: f.sameTermsGapPct ?? null,
        chainApiStatus: f.chainApiStatus || null, chainApiOfficial: num(f.chainApiOfficial), chainApiCurrency: f.chainApiCurrency || null, chainApiBasis: f.chainApiBasis || null, charged: !!f.charged, scrapedAt: new Date().toISOString(),
    };
}
export function makeError(f) {
    return { rowType: ROW.ERROR, hotelKey: f.hotelKey, input: f.input, checkIn: f.checkIn || null, code: f.code, message: str(f.message), scrapedAt: new Date().toISOString() };
}
