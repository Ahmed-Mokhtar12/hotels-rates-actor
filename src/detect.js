// Detect supported booking engine on a hotel website. Homepage + 1 same-site "book" hop.
import * as cloudbeds from './engines/cloudbeds.js';
import * as siteminder from './engines/siteminder.js';

export const SUPPORTED = { cloudbeds, siteminder };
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
export function hotelNameFromHtml(html) {
    const og = html.match(/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)/i) || html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i);
    const t = og?.[1] || html.match(/<title[^>]*>([^<]+)/i)?.[1];
    return t ? t.replace(/&amp;/g, '&').split(/\s[|–—-]\s/)[0].trim().slice(0, 120) : null;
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
