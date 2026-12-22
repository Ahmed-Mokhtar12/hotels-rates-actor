// Detect supported booking engine on a hotel website. Homepage + 1 same-site "book" hop.
import * as cloudbeds from './engines/cloudbeds.js';
import * as siteminder from './engines/siteminder.js';
import * as rotana from './engines/rotana.js';

export const SUPPORTED = { cloudbeds, siteminder, rotana };
const OTHER = [['synxis', /be\.synxis\.com/i], ['dedge', /secure-hotel-booking\.com|availpro/i], ['ihotelier', /travelclick\.com|ihotelier/i], ['profitroom', /profitroom\.com/i],
    ['mews', /app\.mews\.com\/distributor|mews\.li/i], ['ezee', /ipms247\.com/i], ['mirai', /mirai\.com/i], ['simplotel', /simplotel/i], ['staah', /staah/i]];
const CHAIN = /marriott\.com|hilton\.com|accor\.com|ihg\.com|hyatt\.com\/.*book|radissonhotels\.com|wyndhamhotels\.com|fourseasons\.com|kempinski\.com|jumeirah\.com\/.*book/i;

export function targetFromUrl(url) {
    for (const m of Object.values(SUPPORTED)) { const t = m.parseTarget(url); if (t) return t; }
    return null;
}
export function scanHtml(html) {
    const urls = html.match(/https?:\/\/[^"'\s<>\\]+/g) || [];
    for (const u of urls) { const t = targetFromUrl(u.replace(/&amp;/g, '&')); if (t) return { target: t }; }
    for (const [name, re] of OTHER) if (re.test(html)) return { unsupported: name };
    if (CHAIN.test(html)) return { unsupported: 'chain_own' };
    return {};
}
const GENERIC = /^(home|homepage|inicio|accueil|welcome|index|overview|hotels?|official site|book now|start|main)$/i;
export function cleanTitle(t) {
    if (!t) return null;
    let x = t.replace(/&amp;/g, '&').replace(/&#0?39;|&rsquo;/g, "'").replace(/\s+/g, ' ').trim();
    x = x.split(/\s[|–—·•:-]\s/)[0].trim();
    x = x.replace(/,\s*(luxury |boutique |\d[- ]star )?(hotel|resort|apartment)s? (in|near) .*$/i, '').trim();
    x = x.replace(/^(overview of|welcome to|discover|book|book direct at|stay at|official site( of)?)\s+/i, '').replace(/\s+(official (web)?site|home ?page)$/i, '').trim();
    if (!x || GENERIC.test(x) || /^(luxury |boutique |best )?(\d[- ]star )?(hotels?|resorts?)( (in|near|at) .*)?$/i.test(x) || x.length < 3) return null;
    return x.slice(0, 120);
}
function ldName(html) {
    const re = /<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi; let m;
    while ((m = re.exec(html))) {
        let j; try { j = JSON.parse(m[1].trim()); } catch { continue; }
        const stack = [j];
        while (stack.length) {
            const o = stack.pop(); if (!o || typeof o !== 'object') continue;
            if (Array.isArray(o)) { stack.push(...o); continue; }
            const t = [].concat(o['@type'] || []).join(' ');
            if (/Hotel|LodgingBusiness|Resort|Motel|Hostel|BedAndBreakfast/i.test(t) && typeof o.name === 'string') {
                const city = o.address && typeof o.address === 'object' ? o.address.addressLocality : null;
                return { name: o.name.trim(), city: typeof city === 'string' ? city.trim() : null };
            }
            if (o['@graph']) stack.push(o['@graph']);
        }
    }
    return null;
}
export function hotelNameFromHtml(html) {
    // JSON-LD Hotel name first, then og:title / <title> (chain sites put the brand in og:site_name)
    const ld = ldName(html);
    if (ld?.name && !GENERIC.test(ld.name)) return ld.city && !ld.name.toLowerCase().includes(ld.city.toLowerCase()) ? `${ld.name} ${ld.city}` : ld.name;
    const og = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i)?.[1];
    const ti = html.match(/<title[^>]*>([^<]+)/i)?.[1];
    const sn = html.match(/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)/i)?.[1];
    return cleanTitle(og) || cleanTitle(ti) || cleanTitle(sn);
}
function bookLinks(html, base) {
    const out = []; const re = /<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]{0,160}?)<\/a>/gi; let m;
    while ((m = re.exec(html)) && out.length < 20) {
        if (/book|reserv|availability|احجز|حجز/i.test(`${m[1]} ${m[2].replace(/<[^>]+>/g, ' ')}`)) { try { out.push(new URL(m[1], base).href); } catch { /* skip */ } }
    }
    return [...new Set(out)];
}
export async function detect(website, { http }) {
    const home = await http.request(website);
    const name = hotelNameFromHtml(home.text);
    let r = scanHtml(home.text);
    if (r.target) return { ...r, name };
    for (const link of bookLinks(home.text, home.url)) {
        const t = targetFromUrl(link); if (t) return { target: t, name };
        if (new URL(link).host !== new URL(home.url).host) continue;
        try { const p = await http.request(link); const r2 = scanHtml(p.text); if (r2.target) return { ...r2, name }; r = r.unsupported ? r : r2; } catch { /* ignore hop errors */ }
        break;
    }
    return { ...r, name };
}

// Fallback name from a URL when the site blocks us: last meaningful path slug, else domain words.
const BRAND = /^(jw|hyatt|andaz|alila|hilton|doubletree|conrad|waldorf|hampton|canopy|curio|marriott|sheraton|westin|ritz|courtyard|fairfield|renaissance|aloft|moxy|ihg|intercontinental|crowne|holiday|staybridge|kimpton|indigo|voco|novotel|ibis|mercure|sofitel|pullman|movenpick|fairmont|swissotel|raffles|radisson|park|ramada|wyndham|rotana|jumeirah|shangri|kempinski|anantara|millennium|copthorne|rove|citymax|grand|the)$/i;
export function nameFromUrl(url) {
    try {
        const u = new URL(url);
        if (/(^|\.)(cloudbeds|direct-book)\.com$/i.test(u.hostname)) return null; // booking-engine URLs carry a code, not a hotel name
        const segs = u.pathname.split('/').filter((x) => x && !/^(en|ar|hotels?|home|index\.html?|overview|hoteldetail|hotel-detail|details?|rooms?|[a-z]{2}-[a-z]{2}|[a-z]{2}_[a-z]{2}|book|propertycode\..*)$/i.test(x) && !(/\d{4,}/.test(x) && !/[a-z]{2,}-[a-z]{2,}/i.test(x)));
        const slug = segs.pop();
        const host = u.hostname.replace(/^www\./, '').split('.')[0];
        let raw = slug && /[a-z]-[a-z]/i.test(slug) ? slug : null;
        if (!raw) {
            // e.g. /doha/, /intercontinental/hotels/gb/en/abu-dhabi/auhha/hoteldetail: brand + place words
            const words = [...segs, slug].filter((x) => x && /^[a-z]+(-[a-z]+)*$/i.test(x) && x.length >= 3 && !/^[a-z]{2}$/i.test(x));
            const keep = words.filter((x) => BRAND.test(x.split('-')[0]) || x.includes('-') || words.length <= 2);
            raw = [host, ...keep.filter((x) => x.toLowerCase().replace(/-/g, '') !== host.toLowerCase().replace(/-/g, ''))].join('-');
        }
        // IHG: /{brand}/hotels/{cc}/{lang}/{city}/{code}/hoteldetail -> "{brand} {city}"
        const ihg = u.pathname.match(/^\/([a-z]+)\/hotels\/[a-z]{2}\/[a-z]{2}\/([a-z-]+)\/[a-z0-9]{4,6}\/hoteldetail/i);
        if (ihg) raw = `${({ holidayinn: 'holiday-inn', hiexpress: 'holiday-inn-express', crowneplaza: 'crowne-plaza', staybridge: 'staybridge-suites', candlewood: 'candlewood-suites' })[ihg[1].toLowerCase()] || ihg[1]}-${ihg[2]}`;
        let toks = raw.replace(/\.(html?|php|aspx)$/i, '').split(/[-_.]+/).filter((t) => t && !/\d/.test(t));
        // chain slugs lead with a property code: "ruhkfhi-hilton-riyadh-olaya", "musca-grand-hyatt-muscat"
        const chainHost = /marriott|ritzcarlton|hilton|hyatt|ihg|starwood|sheraton|westin/i.test(u.hostname);
        if (toks.length >= 3 && /^[a-z]{4,8}$/i.test(toks[0]) && !BRAND.test(toks[0]) && (BRAND.test(toks[1]) || chainHost)) {
            toks.shift();
        }
        return toks.join(' ').trim() || null;
    } catch { return null; }
}
export const siteKey = (url) => { try { return new URL(url).hostname.replace(/^www\./, '').split('.').slice(-2).join('.'); } catch { return null; } };
