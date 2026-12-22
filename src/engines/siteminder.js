// SiteMinder direct-book.com GraphQL (persisted queries as used by its own booking page).
export const id = 'siteminder';
const GQL = 'https://direct-book.com/api/graphql';
const HASH = {
    settings: '619c052cbeda4eb294b40ca27f1e92f88d59ea20ebab13f0bafed6a85305abc7',
    quoteSets: '88ebdccd2e646afb33792cca97a0a565ece454e6a98da899adf189a92bb12064',
    roomTypes: '5d5a8b8594b15a3d8fc0b564ee08e5315654468e1a4b9ab0690e4c94616c7cc9',
};
const gq = (op, vars) => `${GQL}?operationName=${op}&variables=${encodeURIComponent(JSON.stringify(vars))}&extensions=${encodeURIComponent(JSON.stringify({ persistedQuery: { version: 1, sha256Hash: HASH[op] } }))}`;
export function parseTarget(url) {
    const m = String(url).match(/direct-book\.com\/properties\/([\w-]+)/i);
    return m ? { engine: id, code: m[1], url: `https://direct-book.com/properties/${m[1]}` } : null;
}
export function parseQuotes(data, roomNames = {}) {
    const rows = [];
    for (const set of data?.data?.quoteSets || []) {
        for (const q of set.quotes || []) {
            const p = q.price || {}; const s = q.summary?.price || {};
            if (!(p.amount > 0)) continue;
            rows.push({ roomName: roomNames[set.roomTypeId] || `roomType ${set.roomTypeId}`, ratePlan: `rate ${q.roomRateId}${q.deal ? ` (${q.deal})` : ''}`,
                priceBeforeTax: s.net ?? (p.tax != null ? p.amount - p.tax : null), taxesAndFees: p.tax ?? null, priceTotalInclTax: s.gross ?? p.amount, roomsLeft: set.available ?? null });
        }
    }
    return rows;
}
export async function fetchRates(target, stay, { http, currency }) {
    const headers = { accept: '*/*', 'content-type': 'application/json', origin: 'https://direct-book.com', referer: target.url };
    if (!target.pid) {
        const s = await http.request(gq('settings', { channelCode: target.code }), { headers });
        target.pid = s.data?.data?.settings?.uuid; target.name = s.data?.data?.settings?.name || null;
        if (!target.pid) return { status: 'engine_not_found', rows: [] };
    }
    const r = await http.request(gq('quoteSets', { propertyId: Number(target.pid), promocode: '', checkInDate: stay.checkIn, checkOutDate: stay.checkOut, adults: stay.adults, children: stay.childrenAges.length, infants: 0, currencyFrom: currency, currencyTo: currency, showMemberDiscount: false }), { headers });
    if (!Array.isArray(r.data?.data?.quoteSets)) return { status: 'unparseable', rows: [] };
    let names = {};
    try {
        const t = await http.request(gq('roomTypes', { channelCode: target.code, checkInDate: stay.checkIn, checkOutDate: stay.checkOut, locale: 'en' }), { headers });
        for (const x of t.data?.data?.roomTypes || []) names[x.uuid] = x.name;
    } catch { names = {}; }
    const rows = parseQuotes(r.data, names);
    return { status: rows.length ? 'ok' : 'sold_out', rows, currency, hotelName: target.name, bookingUrl: `${target.url}?checkInDate=${stay.checkIn}&checkOutDate=${stay.checkOut}&items[0][adults]=${stay.adults}&currency=${currency}` };
}
