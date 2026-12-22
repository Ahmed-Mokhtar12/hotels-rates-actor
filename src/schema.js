// Normalized rows (v1). Changing required fields needs CONTRACT.md update.
export const ROW = { RATE: 'rate', SUMMARY: 'hotelSummary', ERROR: 'error' };
const num = (v) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Math.round(Number(v) * 100) / 100);
const str = (s) => (s === null || s === undefined ? null : (String(s).trim() || null));

export function makeRate(f) {
    return {
        rowType: ROW.RATE,
        hotelKey: f.hotelKey, hotelName: str(f.hotelName), source: f.source, engine: f.engine, provider: str(f.provider),
        chain: f.chain || null, roomName: str(f.roomName), ratePlan: str(f.ratePlan), memberRate: f.memberRate ?? null, mealPlan: str(f.mealPlan), refundable: f.refundable ?? null,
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
export function makeSummary(f) {
    return {
        rowType: ROW.SUMMARY,
        hotelKey: f.hotelKey, input: f.input, hotelName: str(f.hotelName), chain: f.chain || null, chainName: f.chainName || null, location: f.location || null, googleEntityKey: f.googleEntityKey || null, googlePointOfSale: f.googlePointOfSale || null, website: str(f.website), address: str(f.address), distanceKm: f.distanceKm == null ? null : Math.round(f.distanceKm), matchConfidence: f.matchConfidence || null, chainVerifiedBy: f.chainVerifiedBy || null,
        engine: f.engine || null, engineId: f.engineId || null, directStatus: f.directStatus, googleStatus: f.googleStatus,
        checkIn: f.checkIn, checkOut: f.checkOut, adults: f.adults, children: f.children || 0,
        lowestDirect: num(f.lowestDirect), lowestDirectCurrency: f.lowestDirectCurrency || null, lowestDirectBasis: f.lowestDirectBasis || null, lowestMember: num(f.lowestMember),
        googleOfficial: num(f.googleOfficial), otaMin: num(f.otaMin), otaMinProvider: str(f.otaMinProvider), googleCurrency: f.googleCurrency || null,
        googleEntityName: str(f.googleEntityName), googleOfficialProvider: str(f.googleOfficialProvider), parityDiff: num(f.parityDiff), parityNote: f.parityNote || null, chainApiStatus: f.chainApiStatus || null, chainApiOfficial: num(f.chainApiOfficial), chainApiCurrency: f.chainApiCurrency || null, charged: !!f.charged, scrapedAt: new Date().toISOString(),
    };
}
export function makeError(f) {
    return { rowType: ROW.ERROR, hotelKey: f.hotelKey, input: f.input, checkIn: f.checkIn || null, code: f.code, message: str(f.message), scrapedAt: new Date().toISOString() };
}
