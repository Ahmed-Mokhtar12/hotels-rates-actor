// Pure matching helpers: name similarity, ambiguous names, chain membership, distance.
import { siteKey } from './detect.js';

export const plain = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\+/g, ' plus ').replace(/['’]/g, '').replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\bft\b/g, 'fort').replace(/\bmt\b/g, 'mount').replace(/\bintl\b/g, 'international').replace(/\s+/g, ' ').trim();
export const norm = (s) => plain(s).replace(/\b(the|hotel|hotels|resort|by|and)\b/g, ' ').split(/\s+/).filter(Boolean);
export const jaccard = (a, b) => { const A = new Set(norm(a)); const B = new Set(norm(b)); const i = [...A].filter((w) => B.has(w)).length; return A.size + B.size ? i / (A.size + B.size - i) : 0; };
export const similar = (a, b) => { const A = new Set(norm(a)); const B = norm(b); if (!A.size || !B.length) return 0; return B.filter((w) => A.has(w)).length / Math.min(A.size, B.length); };

const GENERIC = new Set(['luxury', 'best', 'cheap', 'star', 'stars', 'in', 'at', 'near', 'of', 'a', 'city', 'downtown', 'airport', 'beach', 'rooms', 'suites', 'suite', 'apartments', 'inn', '3', '4', '5']);
// Words that never tell two hotels apart. "Airport" or "Suites" do: Novotel Suites is not Novotel.
const FILLER = new Set(['luxury', 'best', 'cheap', 'star', 'stars', 'in', 'at', 'near', 'of', 'a', 'an', 'rooms', 'spa', 'resorts', 'boutique', 'official', 'site', 'website', 'price', 'prices', 'rates', 'st', 'saint', 'collection', 'member', 'autism', 'friendly', 'adults', 'only', '3', '4', '5']);
// "Al Seef Hotel, Curio Collection by Hilton": these words name the group, not the hotel
const GROUP = 'ihg|hilton|hyatt|marriott|wyndham|rotana|accor|radisson|jumeirah|choice|best western|sheraton';
const GROUP_TAILS = [/,\s*(an?\s+|the\s+)?[^,]*\b(collection|portfolio|individuals|hotels? (&|and) resorts|ihg hotel)\b[^,]*/gi,
    new RegExp(`\\s+(an?\\s+)?(autograph|curio|tapestry|luxury|tribute|unbound|vignette|trademark|registry|ascend)( hotel)? (collection|portfolio)( hotels?)?( by \\w+)?$`, 'i'), new RegExp(`\\s+by (${GROUP})$`, 'i')];
const withoutGroup = (name) => GROUP_TAILS.reduce((n, re) => n.replace(re, ''), String(name || ''));

const names = new Intl.DisplayNames(['en'], { type: 'region' });
const COUNTRY = new Map([['uk', 'gb'], ['england', 'gb'], ['scotland', 'gb'], ['usa', 'us'], ['united states of america', 'us'], ['uae', 'ae'], ['ksa', 'sa'], ['kingdom of saudi arabia', 'sa'], ['turkey', 'tr'], ['türkiye', 'tr'], ['czechia', 'cz'], ['hong kong', 'hk'], ['macau', 'mo'], ['macao', 'mo'], ['myanmar', 'mm']]);
for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
    const cc = String.fromCharCode(a, b); const n = names.of(cc);
    if (Intl.getCanonicalLocales(`und-${cc}`)[0] !== `und-${cc}`) continue; // retired codes, e.g. DD
    if (n !== cc && !/unknown/i.test(n) && !COUNTRY.has(n.toLowerCase())) COUNTRY.set(n.toLowerCase(), cc.toLowerCase());
}
// Google country code (gl) from the last part of an address, e.g. "..., Riyadh 12211, Saudi Arabia" -> 'sa'.
export const countryCode = (address) => COUNTRY.get((address || '').split(/[,،]|\s-\s/).pop().trim().toLowerCase()) || null;
const PLAIN_COUNTRY = new Map([...COUNTRY].map(([n, cc]) => [plain(n), cc]));

// "Atlantis The Palm, Dubai, UAE" -> { text: 'atlantis the palm dubai', country: 'ae' }
export function splitCountry(input) {
    const words = plain(input).split(' ');
    for (let n = Math.min(4, words.length - 1); n > 0; n--) {
        const cc = PLAIN_COUNTRY.get(words.slice(-n).join(' '));
        if (words[words.length - n - 1] === 'new' && /^(jersey|mexico)$/.test(words.slice(-n).join(' '))) continue; // US states
        // Places with a country's name ("Hotel Jordan") stay when nothing else would be left
        if (cc && norm(words.slice(0, -n).join(' ')).length) return { text: words.slice(0, -n).join(' '), country: cc };
    }
    return { text: words.join(' '), country: null };
}

// Words of the city in an address: the last part that is not a country, a state or a postcode
function cityWords(address) {
    const parts = String(address || '').split(/[,،]|\s-\s/).map((x) => x.trim()).filter(Boolean);
    if (parts.length && COUNTRY.has(parts[parts.length - 1].toLowerCase())) parts.pop();
    while (parts.length) {
        const w = plain(parts.pop()).split(' ').filter((x) => x.length > 2 && !/\d/.test(x));
        if (w.length) return new Set(w);
    }
    return new Set();
}

// One hotel's address, used to judge its neighbours: without the hotel's own name, which some addresses carry ("Pyramisa Hotel, 60 Giza St, Giza") and which would vouch for every hotel nearby
export function areaAround(address, name) {
    const city = cityWords(address); const own = norm(name).filter((w) => !city.has(w) && !GENERIC.has(w) && !FILLER.has(w));
    return own.length && address ? String(address).split(/([\s,،]+)/).filter((w) => !norm(w).some((x) => own.includes(x))).join('') : address;
}
// Words that only say what kind of house it is: "Witt Istanbul Suites" and "Witt Istanbul Hotel" can be one hotel
export const placeWords = (words) => words.filter((w) => !GENERIC.has(w) && !FILLER.has(w));

// The place a typed word belongs to: the whole part between commas, or "new york" for "york"
const PLACE_START = /^(new|las|los|san|santa|sao|saint|el|al|abu|ras|sharm|umm|fort|port|north|south|east|west|kuala|rio|tel|hong|long|salt|cape|den|la|le)$/;
export function placePhrase(input, words) {
    const parts = String(input).split(/[,،]/).slice(1).map((x) => splitCountry(x).text);
    const part = parts.find((x) => x.split(' ').some((w) => words.includes(w)));
    if (part) return part;
    const all = splitCountry(input).text.split(' '); const at = all.findIndex((w) => words.includes(w));
    if (at < 0) return words.join(' ');
    let from = at; while (from > 1 && PLACE_START.test(all[from - 1])) from--;
    let to = at; while (to + 1 < all.length && words.includes(all[to + 1])) to++;
    return all.slice(from, to + 1).join(' ');
}
// "Moxy Paris Airport, Paris": Google finds nothing when the city comes twice, so the search leaves the second one out
export function searchText(input) {
    const words = splitCountry(input).text.split(' '); let n = words.length;
    while (n > 2 && words.slice(0, n - 1).includes(words[n - 1])) n--;
    return n < words.length ? words.slice(0, n).join(' ') : String(input);
}

// One letter wrong in a long word is a typing mistake ("Amsterdm", "Jumeira")
function oneEdit(a, b) {
    if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 6) return false;
    let i = 0; while (i < a.length && a[i] === b[i]) i++;
    const [x, y] = [a.slice(i), b.slice(i)];
    return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}

// "ibis" is not "ibis budget" and "Hilton" is not "Hilton Garden Inn": these words name another brand
const OTHER_BRAND = /\b(budget|styles|express|garden inn)\b/g;
const brandWords = (s) => plain(s).match(OTHER_BRAND) || [];

/**
 * How sure are we that a typed hotel name means this Google hotel?
 *  exact     same words
 *  high      every distinctive word of the input is in the hotel name or address, and the input names one hotel
 *  medium    the input fits, but the hotel name has more words (another hotel of the brand could fit too)
 *  ambiguous the input is only a brand, a place or a generic phrase ("Hilton", "Dubai")
 *  none      the input names another hotel
 * unplaced: typed words found nowhere on the hotel, usually another city. The caller checks where they are.
 * untyped:  number of distinctive words in the hotel name that were not typed.
 * chainOf: name -> chain id or null.
 */
export function nameFit(input, entityName, address, chainOf = () => null) {
    const { text, country } = splitCountry(input); const E = norm(entityName);
    const uniq = (xs) => [...new Set(xs)];
    // "Waldorf Astoria Kuwait": the country is part of the hotel's own name
    const full = uniq(norm(input)); const I = country && full.every((w) => E.includes(w)) ? full : uniq(norm(text));
    const eSet = new Set(E); const aSet = new Set(norm(address));
    const fit = (confidence, more = {}) => ({ confidence, unplaced: [], untyped: 0, ...more });
    if (!I.length || !E.length) return fit('none');
    const at = address ? countryCode(address) : null;
    if (country && at && country !== at && !(country === 'ge' && at === 'us')) return fit('none'); // Atlanta, Georgia
    const own = norm(withoutGroup(entityName)); const mainName = own.length ? own : E; // without "Curio Collection by Hilton"
    const sameWords = (xs) => I.length === new Set(xs).size && xs.every((w) => I.includes(w));
    if (sameWords(E) || sameWords(mainName)) return fit('exact');
    const flatE = E.join(''); const flatI = I.join('');
    const inHotel = (w) => eSet.has(w) || (w.length >= 6 && (flatE.includes(w) || E.some((e) => oneEdit(w, e))));
    const typed = (e) => I.includes(e) || (e.length >= 6 && (flatI.includes(e) || I.some((w) => oneEdit(w, e))));
    const city = cityWords(address);
    // Distinctive words of the hotel's name that nobody typed, without its city
    const untyped = mainName.filter((w) => !typed(w) && !city.has(w) && !FILLER.has(w)).length;
    const unplaced = I.filter((w) => !inHotel(w) && !aSet.has(w) && !FILLER.has(w));
    const more = { unplaced, untyped };
    // "The Bowery Hotel, New York" on Bowery street, "Hotel Artemide, Rome" with an address in Roma: the whole name stands before the comma, a place after it.
    // A place that is not on the hotel stays in `unplaced`, so the caller checks where it is.
    const typedName = String(input).includes(',') && !chainOf(input) ? norm(String(input).split(',')[0]) : [];
    const core = (xs) => xs.filter((w) => !city.has(w) && !FILLER.has(w)); const [mineCore, ownCore] = [core(typedName), core(mainName)];
    const equal = (a, b) => a.length > 0 && new Set(a).size === new Set(b).size && a.every((w) => b.includes(w));
    if (unplaced.every((w) => !typedName.includes(w)) && mineCore.some((w) => !GENERIC.has(w))) {
        if (equal(mineCore, ownCore)) return fit(unplaced.length ? 'medium' : 'high', { unplaced, untyped: 0 });
        // "Hotel de Russie, a Rocco Forte hotel", "Hotel Raphaël – Relais & Châteaux"
        if (equal(mineCore, core(norm(entityName.split(/,|\s[–|-]\s/)[0])))) return fit('medium', more);
    }
    if (chainOf(input) && brandWords(entityName).some((b) => !plain(input).includes(b))) return fit('none', more);
    const named = norm(String(input).split(/[,،]/)[0]); // after a comma it is a place: Fairfield, New Jersey
    if (unplaced.some((w) => chainOf(w) && named.includes(w) && w !== 'fairfield')) return fit('none', more); // another brand: "Aloft Henderson" is not Las Vegas Marriott
    // The city in the hotel's name counts here: "Fairfield Inn Mahwah" is not Fairfield Inn New York Brooklyn
    if (unplaced.length && mainName.some((w) => !typed(w) && !FILLER.has(w))) return fit('none', more); // "Crowne Plaza Dubai Deira" is not Crowne Plaza Dubai Jumeirah
    // A word in front that nobody typed is another hotel's name: "Al Rayyan Hotel" is not "Retaj Al Rayyan Hotel". A brand in front is fine.
    const front = mainName.slice(0, Math.max(0, mainName.findIndex(typed))).filter((w) => !city.has(w) && !aSet.has(w) && !FILLER.has(w) && !GENERIC.has(w));
    if (front.length && !chainOf(input) && !chainOf(mainName.slice(0, mainName.findIndex(typed) + 1).join(' ')) && !chainOf(front.join(' '))) return fit('none', more);
    const mine = I.filter((w) => !aSet.has(w) && !GENERIC.has(w)); // words that are not just the place
    const place = I.some((w) => aSet.has(w));
    const whole = mainName.every((w) => typed(w) || FILLER.has(w)) && mainName.some((w) => !aSet.has(w) && !GENERIC.has(w)); // the whole name was typed, and more
    if (whole && mainName.length > 1) return fit(unplaced.length ? 'medium' : 'high', more);
    if (!mine.length) return fit(I.filter((w) => !GENERIC.has(w)).length > 1 && I.every((w) => eSet.has(w)) ? 'medium' : 'ambiguous', more);
    if (mine.filter(inHotel).length / mine.length < 0.6) return fit('none', more);
    if (chainOf(input) && mine.length <= 2 && E.some((w) => !typed(w) && !GENERIC.has(w))) return fit(place ? 'medium' : 'ambiguous', more); // only a brand
    return fit(untyped || unplaced.length ? 'medium' : 'high', more);
}
// The name on a booking page against Google's name of the hotel. A group's website can link to the booking page of a sister hotel:
// "Majestic Premier" is not "Majestic City Retreat". One name may be shorter, but both may not have a word of their own.
export function anotherHotel(bookingName, hotelName, address) {
    const city = cityWords(address); const core = (n) => norm(withoutGroup(n)).filter((w) => !city.has(w) && !FILLER.has(w));
    const [a, b] = [core(bookingName), core(hotelName)]; if (!a.length || !b.length) return false;
    const missing = (xs, ys) => xs.some((w) => !ys.includes(w) && !ys.some((y) => oneEdit(w, y)) && !(w.length >= 4 && ys.join('').includes(w)));
    return missing(a, b) && missing(b, a);
}
export const nameConfidence = (...args) => nameFit(...args).confidence;

// Chain membership. The hotel website on Google decides when it is the chain's own; otherwise only names with an unmistakable brand count.
export const CHAIN_DOMAINS = {
    marriott: /marriott|ritzcarlton|stregis|editionhotels|bulgarihotels|sheraton|westin|citizenm/, hilton: /hilton|conradhotels|waldorfastoria/, ihg: /ihg|intercontinental|crowneplaza|holidayinn|sixsenses|kimpton|regenthotels|vocohotels/,
    hyatt: /hyatt|andaz|alilahotels/, accor: /accor|fairmont|raffles|sofitel|novotel|mercure|swissotel|movenpick|rixos|banyantree|mondrian|slshotels|25hours|mamashelter|ennismore|delano|mgallery|adagio|thehoxton/, jumeirah: /^jumeirah\.com$/, rotana: /^rotana\.com$/,
    fourseasons: /^fourseasons\.com$/, wyndham: /wyndham|ramada|daysinn|super8/, radisson: /radisson|parkinn|artotel/, minor: /anantara|avani|nh-hotels|nhcollection|tivoli|minorhotels|oakshotels/, kempinski: /^kempinski\.com$/, shangrila: /shangri-?la/,
    millennium: /millenniumhotels|msocial/, mandarin: /mandarinoriental/, rosewood: /rosewoodhotels|khoshotels/, emaar: /addresshotels|vidahotels|rovehotels|armanihotel|emaar/, melia: /melia/, bestwestern: /bestwestern|worldhotels/, choice: /choicehotels|woodspring/,
    ihcl: /^tajhotels\.com$|^taj51buckinghamgate|^stjamescourthotel|ihcl|seleqtions|vivanta|gingerhotels/, kerzner: /^atlantis\.com$|oneandonlyresorts|sirohotels|kerzner/, langham: /langhamhotels|cordishotels/, dusit: /^dusit\.com$/, oberoi: /oberoihotels|tridenthotels/, aman: /^aman\.com$|janu\.com$/,
    peninsula: /^peninsula\.com$/, barcelo: /barcelo(?!n)/,
    premierinn: /premierinn/,
    louvre: /goldentulip|louvrehotels|campanile|kyriad|premiereclasse|tulipinn/,
    ascott: /discoverasr|the-ascott|citadines/,
    ja: /^jaresortshotels\.com$/,
    five: /^fivehotelsandresorts\.com$/,
    citymax: /citymax/,
    central: /^central-?hotels\./,
    time: /^timehotels\./,
    boudl: /boudl|^braira/,
    nobu: /^nobuhotels\.com$/,
    motelone: /^motel-?one\.com$/,
    travelodge: /^travelodge\.(co\.uk|ie|es)$/,
    leonardo: /leonardo-?hotels|nyx-hotels/,
    dalata: /claytonhotel|maldronhotel|dalatahotel/,
    steigenberger: /hrewards|steigenberger|intercityhotel/,
    scandic: /scandichotels/,
    riu: /^riu\.com$/,
    iberostar: /iberostar/,
    panpacific: /^panpacific\.com$/,
    okura: /okura-?nikko|hotelokura|okura/,
    mgm: /^mgmresorts\.com$|borgata/,
    caesars: /^caesars\.com$/,
    omni: /omnihotels/,
    loews: /loewshotels|universalorlando/,
    sonesta: /sonesta|redlion/,
    extendedstay: /extendedstayamerica/,
    motel6: /^(motel|studio)6\.com$/,
    redroof: /^redroof\.com$/,
    drury: /druryhotels/,
    toyoko: /toyoko-inn/,
    apa: /apahotel/,
};
// Full brand names that independents do not use. Franchise hotels with their own website are recognised by these.
const STRONG = /^(clayton|maldron) hotel|^(golden tulip|tulip inn) |^(braira|boudl) |^nobu hotel |marriott|ritz-?carlton|\bst\.? regis|sheraton|westin|(luxury|autograph) collection|tribute portfolio|hilton|waldorf astoria|by ihg|intercontinental|crowne plaza|holiday inn|hotel indigo|kimpton|staybridge|vignette collection|hyatt|sofitel|novotel|\bibis\b|mercure|pullman|swiss[oô]tel|m[oö]venpick|mgallery|wyndham|\bramada\b|days inn|super 8|howard johnson|radisson|park inn|best western|worldhotels (distinctive|luxury|elite|crafted)|by rotana|four seasons|kempinski|shangri-?la|mandarin oriental|a taj hotel|meli[aá]|barcel[oó](?!n)|anantara|jumeirah (al|beach|emirates|creekside|gulf|at|messilah|muscat|port|carlton|mina|zabeel|burj)|premier inn|golden tulip|campanile|citymax|motel one|travelodge|scandic|iberostar|steigenberger|extended stay america|\bmotel 6\b|red roof|toyoko inn/i;
const NOT_NOW = /\b(formerly|former|ex-|previously|sales|office|headquarters|corporate|cruise|cruiser|nile ship|dahabiya)\b|^[^,]*hotels? (&|and) resorts$/i; // "Crockfords, LXR Hotels & Resorts" is a hotel, "Wyndham Hotels & Resorts" is a company
export const siteHost = siteKey;

// Chain whose own site the hotel's web address is on, or null
export function chainOfSite(website) {
    const host = website ? siteHost(website) : null;
    return host ? Object.keys(CHAIN_DOMAINS).find((id) => CHAIN_DOMAINS[id].test(host)) || null : null;
}

// -> 'website' | 'name' | null (not a hotel of this chain)
export function chainProof(chain, fullName, website) {
    const name = String(fullName || '').replace(/\s*[-–,(]\s*(formerly|former|previously|ex-)\b.*$/i, ''); // "Leonardo Hotel Aldgate - Formerly Hotel Saint" is a Leonardo today
    if (NOT_NOW.test(name || '')) return null;
    const host = website ? siteHost(website) : null;
    if (host && CHAIN_DOMAINS[chain]?.test(host)) return 'website';
    // W hotels run with a partner have their own address, e.g. "W Las Vegas" on wlasvegas.mgmresorts.com
    const rawHost = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
    const flat = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (chain === 'marriott' && /^w [a-z]/i.test(name || '') && flat(name).length >= 5 && flat(rawHost(website)).startsWith(flat(name))) return 'website';
    if (host && Object.entries(CHAIN_DOMAINS).some(([id, re]) => id !== chain && re.test(host))) return null;
    if (host && /oyorooms|booking\.com|agoda|expedia|airbnb|vrbo/.test(host)) return null;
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
