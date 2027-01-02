// Which Google hotel does a typed name or a web address mean? Every listed hotel is compared before one is accepted,
// and an answer is kept for the whole run, so a hotel never changes between dates.
import { nameFit, similar, distanceKm, placeArea, chainOfSite, splitCountry, norm, placePhrase, searchText, areaAround, placeWords } from './match.js';
import { siteKey, nameFromUrl } from './detect.js';
import { chainCodeFromUrl } from './directrate.js';
import { geoList } from './google.js';
import { listFromSearch, chainOf } from './chains.js';

const RANK = { exact: 3, high: 2, medium: 1, ambiguous: 0, none: -1 };
const rank = (f) => RANK[f.confidence];
// The hotel's own page is open: known hotel, with or without a price
export const isHotelPage = (p) => /^(ok|no_prices|no_rates_on_google|(temporarily|permanently)_closed)$/.test(p.status) && p.opened;

// ---- Web addresses
// Addresses carry the short brand ("courtyard paris creteil"), Google knows the full one
const FULL_BRAND = [[/^courtyard( by marriott)?/, 'Courtyard by Marriott'], [/^residence inn( by marriott)?/, 'Residence Inn by Marriott'], [/^fairfield( inn)?( and suites)?( by marriott)?/, 'Fairfield Inn & Suites by Marriott'], [/^springhill suites( by marriott)?/, 'SpringHill Suites by Marriott'],
    [/^towneplace suites( by marriott)?/, 'TownePlace Suites by Marriott'], [/^doubletree( by hilton)?/, 'DoubleTree by Hilton'], [/^hampton( inn)?( and)? suites/, 'Hampton Inn & Suites'], [/^hampton( inn)?( by hilton)?/, 'Hampton Inn'], [/^super 8( by wyndham)?/, 'Super 8 by Wyndham'], [/^homewood suites( by hilton)?/, 'Homewood Suites by Hilton'], [/^home2 suites( by hilton)?/, 'Home2 Suites by Hilton'],
    [/^embassy suites( by hilton)?/, 'Embassy Suites by Hilton'], [/^la quinta( inn)?( and suites)?( by wyndham)?/, 'La Quinta Inn & Suites by Wyndham']];
export const fullBrand = (name) => { const n = name.toLowerCase(); const hit = FULL_BRAND.find(([re]) => re.test(n)); return hit ? n.replace(hit[0], hit[1]) : name.replace(/ and /gi, ' & '); };
const accorCode = (url) => { try { const u = new URL(url); return /(^|\.)(accor|accorhotels|ibis|novotel|mercure|sofitel|pullmanhotels|fairmont|movenpick|swissotel|raffles)\.com$/i.test(u.hostname) ? u.pathname.match(/\/hotel\/([A-Z0-9]{4})(?:\/|$)/i)?.[1].toUpperCase() || null : null; } catch { return null; } };
// The hotel's page on Accor's website, whatever form Google lists it in (sofitel.accor.com/hotels/B197?..., lien_externe.svlt?code_hotel=6541)
export function accorPage(url) {
    try {
        const u = new URL(url); if (!/(^|\.)(accor|accorhotels|ibis|novotel|mercure|sofitel|pullmanhotels|movenpick|swissotel|raffles|fairmont|adagio-city)\.com$/i.test(u.hostname)) return null;
        // Accor's codes have four characters, at least one of them a digit ("/hotels/doha/" is a city)
        const from = (text, re) => { const c = String(text || '').match(re)?.[1]; return c && /\d/.test(c) ? c.toUpperCase() : null; };
        const code = (/adagio-city/i.test(u.hostname) && from(u.pathname, /^\/(?:[a-z]{2}\/)?([a-z0-9]{4})(?:\/|$)/i)) || from(u.pathname, /\/hotels?\/([A-Z0-9]{4})(?:[/.]|$)/i) || from(u.searchParams.get('code_hotel'), /^([A-Z0-9]{4})$/i) || from(u.searchParams.get('merchantid'), /^seo-maps-[A-Z]{2}-([A-Z0-9]{4})$/i);
        return code ? `https://all.accor.com/hotel/${code}/index.en.shtml` : null;
    } catch { return null; }
}
export const hotelCode = (url) => { const c = chainOfSite(url); return (c && chainCodeFromUrl(c, url)) || accorCode(url); };
const compact = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
const NOT_A_NAME = /^(www|en|ar|fr|de|es|us|uk|gb|ae|sa|html?|php|aspx?|overview|index|home|homepage|hotels?|resorts?|hoteldetail|details?|destinations?|our|the|find|rooms?|offers?|dining|book|booking|reservations?|gallery|photos|location|contact)$/;
const NO_NAME = /^(all|bestwestern|ihg|accor|hilton|marriott|hyatt|choicehotels|wyndhamhotels|radissonhotels|booking|reservations?|hotels?)$/i;
const pathOf = (u) => { try { return new URL(u).pathname.toLowerCase().replace(/\/+$/, ''); } catch { return ''; } };
const pathWords = (u) => [...new Set(pathOf(u).split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !NOT_A_NAME.test(w)))];
// 'same' | 'other' | 'unsure' for the address typed and the website Google shows for a hotel
export function sameHotelSite(a, b) {
    if (!a || !b || !siteKey(a)) return 'unsure';
    const [chainA, chainB] = [chainOfSite(a), chainOfSite(b)];
    if (chainA && chainB && chainA !== chainB) return 'other';
    const [ca, cb] = [hotelCode(a), hotelCode(b)];
    if (ca && cb && chainA === chainB) return ca === cb ? 'same' : 'other';
    if (siteKey(a) !== siteKey(b)) return 'unsure';
    const A = pathWords(a); const B = pathWords(b); const common = A.filter((w) => B.includes(w)).length;
    const host = (u) => new URL(u).hostname.replace(/^www\./, '').toLowerCase();
    if (chainA) { // one site, many hotels: the whole address counts, or a page below the hotel's own page
        if (!A.length || !B.length) return !A.length && !B.length && host(a) === host(b) && host(a) !== siteKey(a) ? 'same' : 'unsure';
        return (common === A.length && common === B.length) || (B.length > 1 && pathOf(a).startsWith(`${pathOf(b)}/`)) ? 'same' : 'unsure';
    }
    if (!A.length && !B.length) return host(a) === host(b) ? 'same' : 'unsure';
    if (!A.length || !B.length) return 'unsure'; // a group's home page against one of its hotels: the name decides
    return common >= Math.min(2, A.length, B.length) ? 'same' : 'unsure';
}

/**
 * read(url) -> { p: parsed page, text }; urls: { search(query), hotel(key) }. BlockedError passes through.
 * -> { ok: true, key, name, confidence, page, url }
 *  | { ok: false, status: 'ambiguous_name' | 'address_conflict' | 'not_identified' | 'not_read' | 'wrong_place' | 'consent', options, final }  final: asking again in this run gives the same answer
 */
export function createResolver({ read, urls, maxPages = 3 }) {
    const listOf = ({ p, text }) => {
        const geo = new Map(geoList(text).map((g) => [g.name, g.geo]));
        const list = listFromSearch(text).map((x) => ({ ...x, geo: geo.get(x.name) || null }));
        if (!p.entityName) return { list };
        const me = list.find((x) => x.name === p.entityName) || list.find((x) => compact(x.name) === compact(p.entityName)); // never another hotel's key
        return { list, opened: { key: me?.key || null, name: p.entityName, geo: p.geo || me?.geo || null, page: p } };
    };
    // Where is a word that is nowhere on the hotel? "Atlantis The Palm Riyadh": hotels in Riyadh are far from the hotel.
    async function isFar(place, geo) {
        if (!geo) return false;
        const { p, text } = await read(urls.search(`hotels in ${place}`));
        if (p.status === 'not_read') return null; // not known
        const area = placeArea(geoList(text).map((g) => g.geo));
        return area ? distanceKm(area.center, geo) > Math.max(80, area.radiusKm) : false;
    }
    const load = async (c) => { if (c.page) return c; const url = urls.hotel(c.key); const { p } = await read(url); return { ...c, page: p, url, name: p.entityName || c.name, geo: p.geo || c.geo }; };
    const names = (list) => [...new Set(list.map((x) => x.name))].slice(0, 5);
    const done = (c, confidence) => ({ ok: true, key: c.key, name: c.name, confidence, page: c.page, url: c.url });

    // Google sometimes never finishes the page of one spelling ("JW Marriott Hotel Riyadh") and answers the same name without the word "hotel" at once.
    const withoutHotel = (n) => { const w = String(n || '').replace(/\bhotel\b/gi, ' ').replace(/\s+,/g, ',').replace(/\s+/g, ' ').trim(); return w !== String(n).trim() && norm(w).length > 1 ? w : null; };

    async function byName(input) {
        const words = splitCountry(input).text.split(' ');
        const withoutPlace = input.includes(',') ? input.slice(0, input.indexOf(',')).trim() : null;
        const spare = withoutHotel(searchText(input));
        const queries = [...new Set([searchText(input), input, spare, withoutPlace && norm(withoutPlace).length > 1 ? withoutPlace : null, words.length > 4 ? words.slice(0, 4).join(' ') : null, words.length >= 4 ? words.slice(0, 3).join(' ') : null].filter(Boolean))];
        const seen = []; let shells = 0; let unread = 0; let noAnswer = 0;
        for (const q of queries) {
            if (q === spare && !shells && !noAnswer) continue; // only when Google did not answer the full name
            const found = await read(urls.search(q));
            if (found.p.status === 'consent') return { ok: false, status: 'consent', options: [], final: false };
            const { list, opened } = listOf(found);
            if (opened) opened.url = urls.search(q);
            const all = opened ? [opened] : list;
            if (found.p.unfinished) noAnswer++; // Google did not answer this search, so "no such hotel" would be a guess
            if (!all.length) { shells++; continue; }
            seen.push(...all);
            // The first page gives an address; with it every listed hotel is compared
            const guess = (x) => similar(input, x.name) * 10 + nameFit(input, x.name, null, chainOf).confidence.length / 100;
            const order = [...all].sort((x, y) => guess(y) - guess(x));
            if (similar(input, order[0].name) === 0) continue;
            let pick = order[0]; let fits = []; const read1 = new Map();
            for (let n = 0; n < maxPages; n++) {
                pick = await load(pick); read1.set(pick.key || pick.name, pick);
                if (!isHotelPage(pick.page)) { unread++; read1.get(pick.key || pick.name).bad = true; }
                fits = all.map((x) => { const y = read1.get(x.key || x.name) || x; return { c: y, f: nameFit(input, y.name, y.page?.address || areaAround(pick.page.address, pick.name), chainOf) }; }).filter((x) => !x.c.bad);
                fits.sort((x, y) => rank(y.f) - rank(x.f) || x.f.unplaced.length - y.f.unplaced.length || x.f.untyped - y.f.untyped);
                if (!fits.length || fits[0].c.page) break;
                pick = fits[0].c;
            }
            const best = fits[0];
            if (!best || !best.c.page) continue;
            if (best.f.confidence === 'none') continue;
            const others = all.length > 1 ? fits.slice(1) : opened ? await rivals(input, opened, best) : [];
            const tie = others.filter((x) => rank(x.f) >= Math.min(1, rank(best.f)) && rank(x.f) >= rank(best.f) && (best.f.confidence === 'medium' || x.f.untyped <= best.f.untyped) && x.f.unplaced.length <= best.f.unplaced.length && x.c.name !== best.c.name);
            if (best.f.confidence === 'ambiguous' || (tie.length && best.f.confidence !== 'exact')) return { ok: false, status: 'ambiguous_name', options: names([best.c, ...tie.map((x) => x.c), ...others.map((x) => x.c)]), final: true };
            const away = placeWords(best.f.unplaced); const far = away.length ? await isFar(placePhrase(input, away), best.c.geo) : false;
            if (far === null) return { ok: false, status: 'not_read', options: names([best.c]), final: false };
            if (far) return { ok: false, status: 'wrong_place', options: names([best.c]), final: true };
            return done(best.c, best.f.confidence);
        }
        if (unread || noAnswer) return { ok: false, status: 'not_read', options: names(seen), final: false };
        if (!seen.length && shells) return { ok: false, status: /[^\u0000-\u024f\s]/.test(input) && !norm(input).length ? 'not_identified' : 'not_read', options: [], final: false };
        return { ok: false, status: 'not_identified', options: names(seen.filter((x) => similar(input, x.name) >= 0.34).sort((x, y) => similar(input, y.name) - similar(input, x.name))), final: true };
    }
    // Google opened one hotel at once. When the name could also mean another hotel, look at the others.
    async function rivals(input, opened, best) {
        if (best.f.confidence !== 'medium') return [];
        const near = (opened.page.nearby || []).map((x) => ({ ...x, geo: null }));
        const more = chainOf(input) && norm(splitCountry(input).text).length <= 3 ? listOf(await read(urls.search(`${input} hotels`))).list : [];
        const byKey = new Map([...near, ...more].filter((x) => x.key !== opened.key && x.name !== opened.name).map((x) => [x.key, x]));
        return [...byKey.values()].map((c) => ({ c, f: nameFit(input, c.name, areaAround(opened.page.address, opened.name), chainOf) })).filter((x) => rank(x.f) >= 1);
    }

    async function byUrl(url, candidates) {
        // "all" or "bestwestern" read from an address says nothing about the hotel
        const cands = [...new Set(candidates.filter((x) => x && x.trim().length >= 3 && !(norm(x).length < 2 && (chainOf(x) || NO_NAME.test(x.trim())))).map((x) => x.trim()))].slice(0, 3);
        const w0 = (cands[0] || '').split(/\s+/);
        const code = hotelCode(url); const pages = code ? 8 : maxPages; // the hotel code in the address proves the right one, so more of the list can be read
        const cut = (w) => { while (w.length > 2 && /^(new|las|los|san|the|by|a|an|at|of|and|de|la|le|el|al)$/i.test(w[w.length - 1])) w = w.slice(0, -1); return w.join(' '); }; // "crowne plaza new" finds nothing useful
        const shorter = (n) => { const w = fullBrand(cands[0] || '').split(/\s+/); return w.length - n >= 3 ? cut(w.slice(0, -n)) : null; };
        // "the cura hotel kensington london a tribute portfolio hotel": the group's name at the end only disturbs the search
        const noTail = (cands[0] || '').replace(/ (an? )?(autograph|curio|tapestry|luxury|tribute|unbound|vignette|trademark|registry|ascend)( hotel)?( collection| portfolio).*$/i, '');
        const spare = withoutHotel(searchText(fullBrand(cands[0] || '')));
        const queries = [...new Set([norm(noTail).length > 1 ? searchText(noTail) : null, ...cands.slice(0, 2).flatMap((c) => [searchText(fullBrand(c)), c]), spare, shorter(1), w0.length > 4 ? cut(w0.slice(0, 4)) : null, w0.length >= 4 ? cut(w0.slice(0, 3)) : null, ...cands.slice(2)].filter(Boolean))].slice(0, 7);
        // A web address often has the name in one word: "thegoring" is The Goring
        const oneWord = (c, n) => compact(c).length >= 6 && compact(n).includes(compact(c).replace(/^the/, '')) ? 0.6 : 0;
        const sim = (n) => Math.max(0, ...cands.map((c) => Math.max(similar(c, n), oneWord(c, n))));
        const seen = []; const tried = new Set(); let unread = 0; let noAnswer = 0;
        // The code in the address belongs to one hotel and the name in it to another: which one is meant is a guess, so no price.
        // Example: marriott.com/en-us/hotels/dxbsi-sheraton-mall-of-the-emirates-hotel-dubai, DXBSI is Sheraton Dubai Creek.
        let named = null; // hotel of the name, with another code
        const urlName = code ? nameFromUrl(url) : null;
        const byItsName = (c) => (urlName && chainOf(urlName) ? nameFit(urlName, c.name, c.page?.address, chainOf) : { confidence: 'none', unplaced: [] });
        const conflict = (...cs) => ({ ok: false, status: 'address_conflict', options: names(cs), final: true });
        for (const q of queries) {
            if (q === spare && !noAnswer && seen.length) continue;
            const found = await read(urls.search(q));
            if (found.p.status === 'consent') return { ok: false, status: 'consent', options: [], final: false };
            const { list, opened } = listOf(found);
            if (found.p.unfinished) noAnswer++;
            if (opened) opened.url = urls.search(q);
            const all = (opened ? [opened] : list).filter((x) => !tried.has(x.key || x.name));
            seen.push(...all);
            const order = all.map((x) => ({ x, s: sim(x.name) })).filter((x) => opened || x.s >= 0.5).sort((a, b) => b.s - a.s).slice(0, pages);
            const fits = [];
            for (const { x } of order) {
                tried.add(x.key || x.name);
                const c = await load(x);
                if (!isHotelPage(c.page)) { unread++; continue; }
                const site = sameHotelSite(url, c.page.website);
                const mine = byItsName(c);
                if (site === 'same') {
                    if (rank(mine) >= 0 || !urlName || !chainOf(urlName)) return done(c, 'high');
                    // The name in the address is not this hotel's. An old name is fine, the name of another hotel is not: one search tells.
                    const fitsName = (x) => x.name !== c.name && rank(byItsName(x)) >= 2 && !byItsName(x).unplaced.length;
                    let other = named || seen.find(fitsName);
                    if (!other) { const l = listOf(await read(urls.search(urlName))); other = [...(l.opened ? [l.opened] : []), ...l.list].find(fitsName); }
                    return other ? conflict(other, c) : done(c, 'high');
                }
                if (site === 'other') { if (rank(mine) >= 2 && !mine.unplaced.length) named ||= c; continue; }
                // No proof from the address: the name read from the site or typed next to it must fit, word for word
                const f = cands.map((n) => nameFit(n, c.name, c.page.address, chainOf)).sort((a, b) => rank(b) - rank(a))[0];
                if (f && rank(f) >= 2 && !f.unplaced.length) fits.push({ c, f });
            }
            fits.sort((a, b) => rank(b.f) - rank(a.f) || a.f.untyped - b.f.untyped);
            if (fits.length > 1 && rank(fits[0].f) === rank(fits[1].f) && fits[0].f.untyped === fits[1].f.untyped) return { ok: false, status: 'ambiguous_name', options: names(fits.map((x) => x.c)), final: true };
            if (fits.length) return done(fits[0].c, fits[0].f.confidence === 'exact' ? 'high' : 'medium');
        }
        if (named) return conflict(named);
        if (!queries.length) return { ok: false, status: 'no_hotel_name', options: [], final: true };
        if (unread || noAnswer || !seen.length) return { ok: false, status: 'not_read', options: names(seen), final: false };
        return { ok: false, status: 'not_identified', options: names(seen.filter((x) => sim(x.name) >= 0.34).sort((x, y) => sim(y.name) - sim(x.name))), final: true };
    }
    return { byName, byUrl };
}
