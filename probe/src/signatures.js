// Booking-engine fingerprints: host/path regexes seen in links, iframes, scripts, forms.
// `id` regex captures engine-side hotel ids when present.
export const ENGINES = [
    { engine: 'mews', re: /(app\.mews\.com\/distributor\/[\w-]+|mews\.li\/[\w-]+|api\.mews\.com\/distributor)/i, id: /distributor\/([0-9a-f-]{36})/i },
    { engine: 'synxis', re: /(be\.synxis\.com|synxis\.com\/rez|reservations\.synxis\.com)/i, id: /[?&]hotel=(\d+)/i },
    { engine: 'cloudbeds', re: /(hotels\.cloudbeds\.com\/(?:en\/)?reservation\/\w+|cloudbeds\.com\/booking)/i, id: /reservation\/(\w+)/i },
    { engine: 'dedge', re: /(secure-hotel-booking\.com|availpro\.com|reservations\.d-edge\.com|d-edge\.com\/booking)/i, id: /secure-hotel-booking\.com\/[^/]+\/([\w-]+)/i },
    { engine: 'ihotelier', re: /(reservations\.travelclick\.com|bookings\.ihotelier\.com|ihotelier\.com)/i, id: /travelclick\.com\/(\d+)|hotelid=(\d+)/i },
    { engine: 'profitroom', re: /(booking\.profitroom\.com|profitroom\.com\/[a-z]{2}\/)/i, id: /profitroom\.com\/[a-z]{2}\/([\w-]+)/i },
    { engine: 'mirai', re: /(reservations\.mirai\.com|club\.mirai\.com|mirai\.com\/es\/|clientCode=)/i, id: /clientCode=(\w+)|hotelId=(\d+)/i },
    { engine: 'siteminder', re: /(direct-book\.com|thebookingbutton\.com|book-directonline\.com|siteminder\.com\/canvas)/i, id: /properties\/([\w-]+)/i },
    { engine: 'ezee', re: /(live\.ipms247\.com|ezeeabsolute|ezeereservation)/i, id: /HotelId=(\d+)/i },
    { engine: 'simplotel', re: /(simplotel\.com|bookings\.simplotel)/i, id: /hotel_id=(\d+)/i },
    { engine: 'hotelrunner', re: /(hotelrunner\.com)/i, id: /\/\/([\w-]+)\.hotelrunner/i },
    { engine: 'bookassist', re: /(bookassist\.(com|org)|bookassist\.ie)/i, id: /hotel_id=(\d+)/i },
    { engine: 'webhotelier', re: /(webhotelier\.net)/i, id: /\/\/([\w-]+)\.reserve-online/i },
    { engine: 'omnibees', re: /(omnibees\.com)/i, id: /[?&]q=(\d+)/i },
    { engine: 'roiback', re: /(roiback\.com|booking\.roiback)/i, id: null },
    { engine: 'hotetec', re: /(hotetec\.com)/i, id: null },
    { engine: 'reservhotel', re: /(reservhotel\.com)/i, id: /hotelid=(\d+)/i },
    { engine: 'staah', re: /(staah\.net|staahmax|bookings\.staah)/i, id: /propertyId=(\d+)/i },
    { engine: 'avvio', re: /(avvio\.com|book\.avvio)/i, id: null },
    { engine: 'guestcentric', re: /(guestcentric\.(net|com))/i, id: null },
    { engine: 'vertical_booking', re: /(verticalbooking\.com)/i, id: /id_albergo=(\d+)/i },
    { engine: 'ibe_net', re: /(ibe\.net|asp\.ibe)/i, id: null },
];

// Chains with their own protected systems → excluded from engine share.
export const CHAIN_OWN = [
    /marriott\.com\/reservation|marriott\.com\/hotels/i, /hilton\.com\/[a-z]{2}\/book/i, /all\.accor\.com|accorhotels\.com/i,
    /ihg\.com/i, /hyatt\.com/i, /jumeirah\.com\/[a-z-]+\/book|jumeirah\.com\/.*booking/i, /radissonhotels\.com/i,
    /wyndhamhotels\.com/i, /rotana\.com\/.*book|bookings\.rotana/i, /fourseasons\.com\/.*reservations/i,
    /mandarinoriental\.com\/.*reservation/i, /kempinski\.com\/.*booking/i, /emaar.*\/book|addresshotels\.com/i,
];

export function detectFromHtml(html, baseUrl) {
    const hits = new Map();
    for (const sig of ENGINES) {
        const g = new RegExp(sig.re.source, 'gi');
        let m; let count = 0; const ctxs = [];
        while ((m = g.exec(html)) && count < 20) {
            count++;
            ctxs.push(html.slice(Math.max(0, m.index - 30), m.index + 200));
        }
        if (count) {
            let id = null;
            if (sig.id) for (const c of ctxs) { const im = c.match(sig.id); if (im) { id = im.slice(1).find(Boolean); break; } }
            const urlRe = new RegExp(`https?:\\/\\/[^"'\\s<>]*(?:${sig.re.source})[^"'\\s<>]*`, 'i');
            const urlM = html.match(urlRe);
            hits.set(sig.engine, { engine: sig.engine, count, id, beUrl: urlM ? urlM[0].replace(/&amp;/g, '&') : null });
        }
    }
    const chain = CHAIN_OWN.find((r) => r.test(html)) ? 'chain_own' : null;
    const list = [...hits.values()].sort((a, b) => (b.id ? 1 : 0) - (a.id ? 1 : 0) || b.count - a.count);
    return { engines: list, chain, base: baseUrl };
}

// Links worth one extra hop ("book now", reservations pages on same site).
export function bookLinks(html, baseUrl) {
    const out = [];
    const re = /<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]{0,120}?)<\/a>/gi;
    let m;
    while ((m = re.exec(html)) && out.length < 40) {
        const text = m[2].replace(/<[^>]+>/g, ' ').toLowerCase();
        const href = m[1];
        if (/book|reserv|availability|rooms|احجز|حجز/.test(text + ' ' + href.toLowerCase())) {
            try { out.push(new URL(href, baseUrl).href); } catch { /* bad href */ }
        }
    }
    return [...new Set(out)];
}
