// Detect supported booking engine on a hotel website. Homepage + 1 same-site "book" hop.
import { decode, ownCopy } from './html.js';
import * as cloudbeds from './engines/cloudbeds.js';
import * as siteminder from './engines/siteminder.js';
import * as rotana from './engines/rotana.js';
import * as rosewood from './engines/rosewood.js';
import * as aman from './engines/aman.js';
import * as fourseasons from './engines/fourseasons.js';
import * as travelodge from './engines/travelodge.js';
import * as ihotelier from './engines/ihotelier.js';
import * as mandarin from './engines/mandarin.js';
import * as langham from './engines/langham.js';
import * as hworld from './engines/hworld.js';
import * as bestwestern from './engines/bestwestern.js';
import * as webhotelier from './engines/webhotelier.js';
import * as pegasus from './engines/pegasus.js';
import * as hotelrunner from './engines/hotelrunner.js';
import * as easyreservations from './engines/easyreservations.js';
import * as istbooking from './engines/istbooking.js';

export const SUPPORTED = { cloudbeds, siteminder, rotana, rosewood, aman, fourseasons, travelodge, ihotelier, mandarin, langham, hworld, bestwestern, webhotelier, pegasus, hotelrunner, easyreservations, istbooking };
const OTHER = [['synxis', /be\.synxis\.com/i], ['dedge', /secure-hotel-booking\.com|availpro/i], ['ihotelier', /travelclick\.com|ihotelier/i], ['profitroom', /profitroom\.com/i],
    ['mews', /app\.mews\.com\/distributor|mews\.li/i], ['ezee', /ipms247\.com/i], ['mirai', /mirai\.com/i], ['simplotel', /simplotel/i], ['staah', /staah/i]];
const CHAIN = /marriott\.com|hilton\.com|accor\.com|ihg\.com|hyatt\.com\/.*book|radissonhotels\.com|wyndhamhotels\.com|fourseasons\.com|kempinski\.com|jumeirah\.com\/.*book/i;

export function targetFromUrl(url) {
    for (const m of Object.values(SUPPORTED)) { const t = m.parseTarget(url); if (t) return t; }
    return null;
}
export function scanHtml(html) {
    const urls = html.match(/https?:\/\/[^"'\s<>\\]+/g) || [];
    const found = new Map();
    for (const t of urls.map((u) => targetFromUrl(u.replace(/&amp;|&#0?38;/g, '&')))) if (t && !found.has(`${t.engine}:${t.code}`)) found.set(`${t.engine}:${t.code}`, t);
    const targets = [...found.values()];
    // A group's page with the booking links of several hotels: which one is meant is not clear, so no price rather than another hotel's
    if (targets.length && targets.every((t) => t.engine === targets[0].engine) && targets.length > 1) return { unsupported: `${targets[0].engine}, several hotels on one page` };
    if (targets.length) return { target: targets[0] };
    for (const [name, re] of OTHER) if (re.test(html)) return { unsupported: name };
    if (CHAIN.test(html)) return { unsupported: 'chain_own' };
    return {};
}
const GENERIC = /^(home|homepage|inicio|accueil|welcome|index|overview|hotels?|official site|book now|start|main)$/i;
export function cleanTitle(t) {
    if (!t) return null;
    let x = withoutFrame(t);
    x = x.split(/\s[|–—·•-]\s|\s?:\s/)[0].trim(); // "Claridge's: Luxury Hotel in Mayfair"
    x = x.replace(/,\s*(luxury |boutique |\d[- ]star )?(hotel|resort|apartment)s? (in|near) .*$/i, '').trim();
    x = x.replace(/^(overview of|welcome to|discover|book|book direct at|stay at|official site( of)?)\s+/i, '').replace(/\s+(official (web)?site|home ?page)$/i, '').trim();
    if (!x || GENERIC.test(x) || /^(luxury |boutique |best )?(\d[- ]star )?(hotels?|resorts?)( (in|near|at) .*)?$/i.test(x) || x.length < 3) return null;
    return x.slice(0, 120);
}
// Accor writes "Hotel in DUBAI - Sofitel Dubai The Palm Resort & Spa - ALL", also in the page's data
const withoutFrame = (t) => decode(String(t).replace(/&rsquo;/g, "'")).replace(/\s+/g, ' ').trim().replace(/^hotels? in .+? - (.+?)(?: - ALL)?$/i, '$1');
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
                return { name: withoutFrame(o.name), city: typeof city === 'string' ? city.trim() : null };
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
// The hotel's own booking page, as its website links to it: an address of a known booking system, or a part of the hotel's own site made for booking (book.hotel.com).
// Only the address is read here, nothing is opened. Two different hotels' booking pages and no way to tell them apart: none.
const BOOKING_HOST = /(^|\.)(synxis\.com|secure-hotel-booking\.com|d-edge\.com|travelclick\.com|ihotelier\.com|profitroom\.com|mews\.com|mews\.li|ipms247\.com|mirai\.com|simplotel\.com|simplebooking\.(it|com)|blastness(booking)?\.com|istbooking\.com|pegsbe\.com|reztrip\.com|hotelrunner\.com|resavenue\.com|sabeeapp\.com|heytravel\.net|bookassist\.(com|org)|roiback\.com|hotetec\.com|omnibees\.com|guestcentric\.(net|com)|verticalbooking\.com|staah\.(net|com)|cloudbeds\.com|direct-book\.com|thebookingbutton\.com|book-directonline\.com|reserve-online\.net|hopenapi\.com|reservhotel\.com|rategain\.com|avvio\.com|windsurfercrs\.com|webrezpro\.com|littlehotelier\.com)$/i;
const OWN_BOOKING_HOST = /^(book|booking|bookings|reserve|reservas?|reservations?|reservation|rez|ibe|be|bookdirect)\./i;
const NOT_ROOMS = /restaurant|dining|table|spa\b|gift|voucher|giftpro|zenchef|sevenrooms|opentable|resy\.com|thefork|policy|politique|conditions|privacy|legal|accessib|trattament|static|cdn|\.(js|css|png|jpe?g|svg|ico|woff2?)(\?|$)/i;
const OWN_BOOKING_PATH = /\/(property)?ibe\d?(\/|$)|\/booking-?engine(\/|$)/i;
const label = (h) => h.replace(OWN_BOOKING_HOST, '').replace(/^www\./i, '').split('.')[0].replace(/[^a-z0-9]/gi, '').toLowerCase();
// A search box that sends the guest to the booking page: the hotel's number stands in its hidden fields
function formLinks(html) {
    const out = [];
    for (const [, tag, body] of String(html).matchAll(/<form\b([^>]*)>([\s\S]{0,8000}?)<\/form>/gi)) {
        const attr = (t, n) => decode(t.match(new RegExp(`\\b${n}=["']([^"']*)`, 'i'))?.[1] || '');
        let u; try { u = new URL(attr(tag, 'action')); } catch { continue; }
        for (const [i] of body.matchAll(/<input\b[^>]*>/gi)) { const [n, v] = [attr(i, 'name'), attr(i, 'value')]; if (/type=["']?hidden/i.test(i) && n && v && v.length < 80) u.searchParams.set(n, v); }
        out.push(u.href);
    }
    return out;
}
export function bookingPages(html, base) {
    const found = new Map(); const shared = new Map(); let home; try { home = new URL(base); } catch { return []; }
    // memmohotels.com/alfama and book.memmoalfama.com: a word of the page's address counts too
    const mine = label(home.hostname); const words = home.pathname.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 4 && !/^(hotels?|index|home|overview)$/.test(w));
    const named = (h) => { const x = label(h); const hits = words.filter((w) => x.includes(w)).length; return x.length > 3 && (x === mine || (mine.includes(x) && !/^hotels?$/.test(x)) || (x.includes(mine) && x.length - mine.length < 8) || (hits && hits === words.length)) ? 2 + hits / 10 : 0; };
    for (const m of `${decode(String(html).replace(/\\\//g, '/').replace(/\\u0026/gi, '&'))} ${formLinks(html).join(' ')}`.matchAll(/https?:\/\/[^\s"'<>\\)\]}|]+/g)) {
        let u; try { u = new URL(m[0].replace(/[\u200b-\u200f\ufeff]|%E2%80%8B/g, '')); } catch { continue; }
        const own = siteKey(u.href) === siteKey(home.href); const known = BOOKING_HOST.test(u.hostname);
        if (!(known || OWN_BOOKING_HOST.test(u.hostname) || (own && OWN_BOOKING_PATH.test(u.pathname))) || NOT_ROOMS.test(u.href) || u.hostname === home.hostname) continue;
        for (const [k, v] of [...u.searchParams]) if (!v || /^(offer|promo|utm_|gclid|fbclid|gad_|_g[la]|arrive|depart|check_?(in|out)|date|start)/i.test(k)) u.searchParams.delete(k);
        if (/promo|offer/i.test(u.pathname)) { u.pathname = '/'; u.search = ''; } // one offer's page: the front page has every rate
        const bare = u.pathname.length < 2 && !u.search;
        if (known && bare && (!named(u.hostname) || /^(www|be|app|book|booking|static)\./i.test(u.hostname))) continue; // the system's front door names no hotel
        // An address that carries the hotel's own web name is its own, another one may be a sister hotel's
        const score = Math.max(own ? 2 + words.filter((w) => u.hostname.replace(/-/g, '').includes(w)).length / 10 : 0, named(u.hostname));
        // Several hotels behind one address of a booking system: the page of a group
        const hotel = [...u.searchParams].find(([k]) => /^(hotel(_?id)?|id_albergo|regcode|property(_?id)?|id)$/i.test(k))?.[1] || u.pathname; if (known && score < 2) { const seen = shared.get(u.hostname) || new Set(); shared.set(u.hostname, seen.add(hotel)); }
        const was = found.get(u.hostname); if (!was || score > was.score || (score === was.score && !was.full && !bare)) found.set(u.hostname, { url: u.href, score, full: !bare });
    }
    const all = [...found.entries()].filter(([h]) => !(shared.get(h)?.size > 1)).map(([h, x]) => ({ ...x, name: label(h) })).sort((x, y) => y.score - x.score); const top = all.filter((x) => x.score === all[0].score);
    return new Set(top.map((x) => x.name)).size === 1 || (top.length === 1) ? top.slice(0, 2).map((x) => x.url) : [];
}
export const detect = async (website, tools) => ownCopy(await readSite(website, tools));
async function readSite(website, { http, browser = null }) {
    const home = await http.request(website);
    const name = hotelNameFromHtml(home.text);
    let r = scanHtml(home.text); const pages = bookingPages(home.text, home.url || website);
    const withPages = (x) => ({ ...x, name, ...(pages.length ? { pages } : {}) }); // the links stay known: another reader may be asked when ours finds no price
    if (r.target) return withPages(r);
    for (const link of bookLinks(home.text, home.url)) {
        const t = targetFromUrl(link); if (t) return withPages({ target: t });
        if (new URL(link).host !== new URL(home.url).host) continue;
        try { const p = await http.request(link); const r2 = scanHtml(p.text); if (r2.target) return withPages(r2); r = r.unsupported ? r : r2; if (!pages.length) pages.push(...bookingPages(p.text, p.url)); } catch { /* ignore hop errors */ }
        break;
    }
    const group = (x) => /several hotels|chain_own/.test(x.unsupported || ''); if (!pages.length && !group(r) && browser) {
        // Many sites write their booking link with a script: the same page, opened once in a normal Chrome, has it
        const base = home.url || website; const links = (html) => { const s = scanHtml(html); const p = group(s) ? [] : bookingPages(html, base); return s.target || p.length ? { target: s.target, pages: p } : null; };
        const seen = (await browser.read(base, { shown: links, quietMs: 3000, scroll: true, timeoutMs: 15000 }).catch(() => null))?.shown;
        pages.push(...(seen?.pages || [])); if (seen?.target) return withPages({ target: seen.target });
    }
    // reservations.hotel.com: the front door of a booking system under the hotel's own name. Opened once, it shows which system and which hotel number it is
    const door = browser && pages.length === 1 && isFrontDoor(pages[0]) ? pages[0] : null;
    if (door) {
        const at = await browser.read(door, { wants: { ihotelier: (u) => IHOTELIER_HOTEL.test(u) }, timeoutMs: 12000 }).catch(() => null); const code = at?.answers.ihotelier?.url.match(IHOTELIER_HOTEL)?.[1];
        const t = code ? { engine: 'ihotelier', code, host: new URL(door).host, site: siteKey(door) } : at ? targetFromUrl(at.url) : null; if (t) return withPages({ target: t });
    }
    return withPages(r);
}
const IHOTELIER_HOTEL = /^https:\/\/api\.amd\.galaxy\.tf\/be5-entity\/v\d\/hotels\/(\d+)\//;
const isFrontDoor = (url) => { const u = new URL(url); return !BOOKING_HOST.test(u.hostname) && OWN_BOOKING_HOST.test(u.hostname) && u.pathname.length < 2 && !u.search; };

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
            raw = [/^(all|choicehotels|hotels?|booking|reservations?)$/i.test(host) && keep.length ? '' : host, ...keep.filter((x) => x.toLowerCase().replace(/-/g, '') !== host.toLowerCase().replace(/-/g, '')).map((x) => x.replace(/-hotels$/i, ''))].filter(Boolean).join('-');
        }
        // Choice: /{state}/{city}/{brand}-hotels/{code} -> "{brand} {city} {state}"
        const choice = /(^|\.)choicehotels\.com$/i.test(u.hostname) && u.pathname.match(/\/([a-z-]+)\/([a-z-]+)\/([a-z-]+)-hotels\/[a-z]{2}\w+/i);
        if (choice) raw = [choice[3], choice[2], choice[1] === choice[2] ? '' : choice[1]].filter(Boolean).join('-');
        // Rotana writes names in one word: /{group}/{country}/dubai/albandararjaanbyrotana
        if (/(^|\.)rotana\.com$/i.test(u.hostname) && slug) {
            const city = segs.length >= 3 ? segs[segs.length - 1].toLowerCase() : '';
            const own = slug.toLowerCase().replace(new RegExp(`${city || '-'}$`), ' ').replace(/hotel$/, ' hotel').replace(/by(?=rotana)/, ' by ').replace(/(rotana|arjaan|rayhaan|centro|edge|suites?|residences?|palace)/g, ' $1 ').replace(/^al(?=[a-z]{4})/, 'al ').trim();
            return `${own} ${city.replace(/^(abu)(dhabi)$/, '$1 $2')}`.replace(/\s+/g, ' ').trim();
        }
        raw = raw.replace(/^fourseasons(?=-|$)/i, 'four-seasons');
        if (/(^|\.)premierinn\.com$/i.test(u.hostname) && slug && !/premier-?inn/i.test(raw)) raw = `premier-inn-${raw}`; // /manchester/manchester-old-trafford.html
        // One brand on its own site: /the-langham/new-york, /new-york/5-star-luxury-hotel-midtown-nyc
        const own = u.hostname.match(/(langham|peninsula|mandarinoriental|shangri-la|fourseasons)/i)?.[1].toLowerCase();
        if (own && !raw.toLowerCase().replace(/-/g, '').includes(own.replace(/-/g, '').slice(0, 6))) raw = `${({ mandarinoriental: 'mandarin-oriental', fourseasons: 'four-seasons' })[own] || own}-${/luxury-hotel|star/i.test(raw) && segs.length ? segs[segs.length - 1] : raw}`;
        // IHG: /{brand}/hotels/{cc}/{lang}/{city}/{code}/hoteldetail -> "{brand} {city}"
        const ihg = u.pathname.match(/^\/([a-z]+)\/hotels\/[a-z]{2}\/[a-z]{2}\/([a-z-]+)\/[a-z0-9]{4,6}\/hoteldetail/i);
        if (ihg) raw = `${({ holidayinn: 'holiday-inn', holidayinnexpress: 'holiday-inn-express', holidayinnresorts: 'holiday-inn-resort', holidayinnclubvacations: 'holiday-inn-club-vacations', hotelindigo: 'hotel-indigo', hiexpress: 'holiday-inn-express', crowneplaza: 'crowne-plaza', staybridge: 'staybridge-suites', candlewood: 'candlewood-suites', vignettecollection: 'vignette-collection' })[ihg[1].toLowerCase()] || ihg[1]}-${ihg[2]}`;
        let toks = raw.replace(/\.(html?|php|aspx)$/i, '').split(/[-_.]+/).filter((t, i, all) => t && (!/\d/.test(t) || /^home2$/i.test(t) || (t === '8' && /^super$/i.test(all[i - 1]))));
        // chain slugs lead with a property code: "ruhkfhi-hilton-riyadh-olaya", "musca-grand-hyatt-muscat"
        const chainHost = /marriott|ritzcarlton|hilton|hyatt|ihg|starwood|sheraton|westin/i.test(u.hostname);
        if (!ihg && toks.length >= 3 && /^[a-z]{4,8}$/i.test(toks[0]) && !BRAND.test(toks[0]) && (BRAND.test(toks[1]) || chainHost)) {
            toks.shift();
        }
        return toks.join(' ').trim() || null;
    } catch { return null; }
}
// The registered name of a site: rotana.com, thegoring.co.uk (not just "co.uk")
const DOUBLE_TLD = /\.(co|com|org|net|gov|ac)\.[a-z]{2}$/i;
export const siteKey = (url) => { try { const h = new URL(url).hostname.replace(/^www\./, ''); return h.split('.').slice(DOUBLE_TLD.test(h) ? -3 : -2).join('.'); } catch { return null; } };
