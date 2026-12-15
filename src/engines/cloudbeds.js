// Cloudbeds public booking engine. 1 page GET (property id + currency) + 1 POST /booking/rooms.
export const id = 'cloudbeds';
export function parseTarget(url) {
    const m = String(url).match(/hotels\.cloudbeds\.com\/(?:[a-z]{2}\/)?reservation\/(\w+)/i);
    return m ? { engine: id, code: m[1], url: `https://hotels.cloudbeds.com/en/reservation/${m[1]}` } : null;
}
export function parsePage(html) {
    const pid = (html.match(/widget_property["'\s]*[:=]\s*["']?(\d+)|"property_id"\s*:\s*"?(\d+)|cloudbeds\.com\/uploads\/(\d+)\//) || []).slice(1).find(Boolean) || null;
    const currency = (html.match(/"(?:currency_code|currency|priceCurrency|currenciesAccepted)"\s*:\s*"([A-Z]{3})"/) || [])[1] || null;
    const name = (html.match(/<meta property="og:title" content="([^"]+?)(?: - [^"]*)?"/) || html.match(/<title>([^<|-]+)/) || [])[1]?.trim() || null;
    return { pid, currency, name };
}
export function parseRooms(data, stay) {
    const rows = [];
    for (const r of data.room_types || []) {
        const total = (r.detailed_rates || []).reduce((s, d) => s + Number(d.rate || 0), 0) || Number(r.rate_basic) * stay.nights;
        rows.push({ roomName: r.room_type_name, ratePlan: r.rate_id ? `rate ${r.rate_id}` : null, priceBeforeTax: total, taxesAndFees: null, priceTotalInclTax: null,
            roomsLeft: r.num_available_now ?? r.remaining ?? null, note: 'cloudbeds base rate; taxes not itemized' });
    }
    return { rows, explicitNoAvail: Array.isArray(data.room_types) && data.room_types.length === 0 };
}
export async function fetchRates(target, stay, { http }) {
    if (!target.pid) {
        const p = await http.request(target.url, { allow404: true });
        if (p.status === 404) return { status: 'engine_not_found', rows: [] };
        Object.assign(target, parsePage(p.text));
        if (!target.pid) return { status: 'unparseable', rows: [] };
    }
    const body = new URLSearchParams({ checkin: stay.checkIn, checkout: stay.checkOut, widget_property: target.pid, lang: 'en', adults: String(stay.adults), kids: String(stay.childrenAges.length) }).toString();
    const r = await http.request('https://hotels.cloudbeds.com/booking/rooms', { method: 'POST', body,
        headers: { 'content-type': 'application/x-www-form-urlencoded; charset=UTF-8', 'x-requested-with': 'XMLHttpRequest', origin: 'https://hotels.cloudbeds.com', referer: target.url, accept: 'application/json, text/javascript, */*; q=0.01' } });
    if (!r.data) return { status: 'unparseable', rows: [] };
    const { rows, explicitNoAvail } = parseRooms(r.data, stay);
    return { status: rows.length ? 'ok' : (explicitNoAvail ? 'sold_out' : 'unparseable'), rows, currency: target.currency, hotelName: target.name, bookingUrl: target.url };
}
