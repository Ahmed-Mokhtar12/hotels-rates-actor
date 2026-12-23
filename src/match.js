// Pure matching helpers: name similarity, ambiguous names, chain membership, distance.
import { siteKey } from './detect.js';

export const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\b(the|hotel|hotels|resort|by|and)\b/g, ' ').split(/\s+/).filter(Boolean);
export const jaccard = (a, b) => { const A = new Set(norm(a)); const B = new Set(norm(b)); const i = [...A].filter((w) => B.has(w)).length; return A.size + B.size ? i / (A.size + B.size - i) : 0; };
export const similar = (a, b) => { const A = new Set(norm(a)); const B = norm(b); if (!A.size || !B.length) return 0; return B.filter((w) => A.has(w)).length / Math.min(A.size, B.length); };

const GENERIC = new Set(['luxury', 'best', 'cheap', 'star', 'stars', 'in', 'at', 'near', 'of', 'a', 'city', 'downtown', 'airport', 'beach', 'rooms', 'suites', 'suite', 'apartments', 'inn', '3', '4', '5']);
/**
 * How sure are we that a typed hotel name means this Google hotel?
 *  exact     same words
 *  high      every distinctive word of the input is in the hotel name or address, and the input names one hotel
 *  medium    the input fits, but the hotel name has more words (another hotel of the brand could fit too)
 *  ambiguous the input is only a brand, a place or a generic phrase ("Hilton", "Dubai")
 *  none      words of the input are missing from the hotel
 * chainOf: name -> chain id or null.
 */
export function nameConfidence(input, entityName, address, chainOf = () => null) {
    const I = norm(input); const E = norm(entityName); const eSet = new Set(E); const aSet = new Set(norm(address));
    if (!I.length || !E.length) return 'none';
    if (I.length === E.length && I.every((w) => eSet.has(w))) return 'exact';
    const own = I.filter((w) => !aSet.has(w) && !GENERIC.has(w)); // words that are not just the place
    const extra = E.filter((w) => !I.includes(w) && !aSet.has(w) && !GENERIC.has(w)); // hotel words the user did not type
    const inName = own.filter((w) => eSet.has(w));
    const place = I.some((w) => aSet.has(w));
    if (!own.length) return I.filter((w) => !GENERIC.has(w)).length > 1 && I.every((w) => eSet.has(w)) ? 'medium' : 'ambiguous';
    if (inName.length / own.length < 0.6) return 'none';
    const brandOnly = chainOf(input) && own.length <= 2;
    if (brandOnly && E.some((w) => !I.includes(w) && !GENERIC.has(w))) return place ? 'medium' : 'ambiguous';
    if (!extra.length) return 'high';
    return inName.length >= extra.length ? 'high' : 'medium';
}

// Chain membership. The hotel website on Google decides when it is the chain's own; otherwise only names with an unmistakable brand count.
export const CHAIN_DOMAINS = {
    marriott: /marriott|ritzcarlton|stregis|editionhotels|bulgarihotels|sheraton|westin/, hilton: /hilton|conradhotels|waldorfastoria/, ihg: /ihg|intercontinental|crowneplaza|holidayinn|sixsenses|kimpton|regenthotels|vocohotels/,
    hyatt: /hyatt|andaz|alilahotels/, accor: /accor|fairmont|raffles|sofitel|novotel|mercure|swissotel|movenpick|rixos|banyantree|mondrian|slshotels|25hours|mamashelter|ennismore|delano|mgallery|adagio/, jumeirah: /^jumeirah\.com$/, rotana: /^rotana\.com$/,
    fourseasons: /^fourseasons\.com$/, wyndham: /wyndham|ramada|daysinn|super8/, radisson: /radisson|parkinn|artotel/, minor: /anantara|avani|nh-hotels|nhcollection|tivoli|minorhotels|oakshotels/, kempinski: /^kempinski\.com$/, shangrila: /shangri-?la/,
    millennium: /millenniumhotels|msocial/, mandarin: /mandarinoriental/, rosewood: /rosewoodhotels|khoshotels/, emaar: /addresshotels|vidahotels|rovehotels|armanihotel|emaar/, melia: /melia/, bestwestern: /bestwestern|worldhotels/, choice: /choicehotels|woodspring/,
    ihcl: /^tajhotels\.com$|^taj51buckinghamgate|^stjamescourthotel|ihcl|seleqtions|vivanta|gingerhotels/, kerzner: /^atlantis\.com$|oneandonlyresorts|sirohotels|kerzner/, langham: /langhamhotels|cordishotels/, dusit: /^dusit\.com$/, oberoi: /oberoihotels|tridenthotels/, aman: /^aman\.com$|janu\.com$/,
    peninsula: /^peninsula\.com$/, barcelo: /barcelo/,
};
// Full brand names that independents do not use. Franchise hotels with their own website are recognised by these.
const STRONG = /marriott|ritz-?carlton|\bst\.? regis|sheraton|westin|(luxury|autograph) collection|tribute portfolio|hilton|waldorf astoria|by ihg|intercontinental|crowne plaza|holiday inn|hotel indigo|kimpton|staybridge|vignette collection|hyatt|sofitel|novotel|\bibis\b|mercure|pullman|swiss[oô]tel|m[oö]venpick|mgallery|wyndham|\bramada\b|days inn|super 8|howard johnson|radisson|park inn|best western|worldhotels (distinctive|luxury|elite|crafted)|by rotana|four seasons|kempinski|shangri-?la|mandarin oriental|a taj hotel|meli[aá]|barcel[oó]|anantara|jumeirah (al|beach|emirates|creekside|gulf|at|messilah|muscat|port|carlton|mina|zabeel|burj)/i;
const NOT_NOW = /\b(formerly|former|ex-|previously|sales|office|headquarters|corporate|cruise|cruiser|nile ship|dahabiya)\b|^[^,]*hotels? (&|and) resorts$/i; // "Crockfords, LXR Hotels & Resorts" is a hotel, "Wyndham Hotels & Resorts" is a company
const DOMAIN_CC = /\.(co|com|org|net)\.[a-z]{2}$/i;
export const siteHost = (url) => { try { const h = new URL(url).hostname.replace(/^www\./, ''); return DOMAIN_CC.test(h) ? h.split('.').slice(-3).join('.') : siteKey(url); } catch { return null; } };

// Chain whose own site the hotel's web address is on, or null
export function chainOfSite(website) {
    const host = website ? siteHost(website) : null;
    return host ? Object.keys(CHAIN_DOMAINS).find((id) => CHAIN_DOMAINS[id].test(host)) || null : null;
}

// -> 'website' | 'name' | null (not a hotel of this chain)
export function chainProof(chain, name, website) {
    if (NOT_NOW.test(name || '')) return null;
    const host = website ? siteHost(website) : null;
    if (host && CHAIN_DOMAINS[chain]?.test(host)) return 'website';
    if (host && Object.entries(CHAIN_DOMAINS).some(([id, re]) => id !== chain && re.test(host))) return null;
    if (host && /oyorooms|booking\.com|agoda|expedia|airbnb|vrbo/.test(host)) return null;
    // W hotels run with a partner have their own address, e.g. "W Las Vegas" on wlasvegas.mgmresorts.com
    const rawHost = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
    const flat = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (chain === 'marriott' && /^w [a-z]/i.test(name || '') && flat(name).length >= 5 && flat(rawHost(website)).startsWith(flat(name))) return 'website';
    // A listing with only a brand word and no website ("Novotel hotel") is not a hotel anyone can book
    if (!host && String(name || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w && !/^(the|hotels?|resorts?)$/.test(w)).length < 2) return null;
    return STRONG.test(name || '') ? 'name' : null;
}

export function distanceKm(a, b) {
    if (!a || !b) return null;
    const r = Math.PI / 180; const dLat = (b[0] - a[0]) * r; const dLng = (b[1] - a[1]) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLng / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(h));
}
// Centre and radius of a searched place, from the hotels Google lists for "hotels in <place>".
// Cities get 60 km; regions and countries (hotels far apart) get a radius that covers the spread.
export function placeArea(points) {
    if (points.length < 5) return null;
    const med = (xs) => { const s = [...xs].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
    const center = [med(points.map((p) => p[0])), med(points.map((p) => p[1]))];
    const d = points.map((p) => distanceKm(center, p)).sort((x, y) => x - y);
    const p80 = d[Math.floor(d.length * 0.8)];
    return { center, radiusKm: p80 <= 40 ? 60 : Math.round(p80 * 3) };
}

// Check-in dates: real calendar days, not in the past (UTC, one day of slack for time zones). Returns an error text or null.
export function dateProblem(d, today = new Date()) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d || '')) return `"${d}" is not a date in the form YYYY-MM-DD`;
    const t = Date.parse(`${d}T00:00:00Z`);
    if (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== d) return `"${d}" is not a real calendar date`;
    if (t < Date.parse(`${today.toISOString().slice(0, 10)}T00:00:00Z`) - 864e5) return `"${d}" is in the past`;
    return null;
}

// Google country code (gl) from the last part of an address, e.g. "..., Riyadh 12211, Saudi Arabia" -> 'sa'.
const names = new Intl.DisplayNames(['en'], { type: 'region' });
const COUNTRY = new Map([['uk', 'gb'], ['usa', 'us'], ['turkey', 'tr'], ['türkiye', 'tr'], ['czechia', 'cz'], ['hong kong', 'hk'], ['macau', 'mo'], ['macao', 'mo'], ['myanmar', 'mm']]);
for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
    const cc = String.fromCharCode(a, b); const n = names.of(cc);
    if (Intl.getCanonicalLocales(`und-${cc}`)[0] !== `und-${cc}`) continue; // retired codes, e.g. DD
    if (n !== cc && !/unknown/i.test(n) && !COUNTRY.has(n.toLowerCase())) COUNTRY.set(n.toLowerCase(), cc.toLowerCase());
}
export const countryCode = (address) => COUNTRY.get((address || '').split(/[,،]/).pop().trim().toLowerCase()) || null;
