// Google Hotels "official site" price. Plain HTTP GET, 1 attempt, no retries/rotation loops.
import { buildTs } from './gts.js';
import { roomLists } from './rooms.js';

export function googleUrl({ query, checkIn, checkOut, adults = 2, currency = 'USD', gl = 'ae' }) {
    return `https://www.google.com/travel/search?hl=en&gl=${gl}&curr=${currency}&q=${encodeURIComponent(query)}&ts=${buildTs({ checkIn, checkOut, adults, currency })}`;
}

const decode = (s) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&middot;/g, '·').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));
const money = (s) => { const m = s && s.replace(/,/g, '').match(/(\d+(?:\.\d+)?)/); return m ? Number(m[1]) : null; };

// Booking link behind Google's official offer (the hotel's own site, with the dates). Paid ad links (/aclk) are never used.
export function unwrapUrl(u) {
    let x = u.replace(/&amp;/g, '&');
    for (let i = 0; i < 5; i++) {
        let next = null;
        try { const q = new URL(x).searchParams; next = ['destination', 'destinationURL', 'redirect', 'redirect_url', 'url', 'dest', 'goto'].map((k) => q.get(k)).find((v) => /^https?:\/\//i.test(v || '')); } catch { return x; }
        if (!next) { const m = x.slice(8).match(/[?;]\s*(https?:\/\/.+)$/i); next = m ? m[1] : null; }
        if (!next) break;
        x = next;
    }
    return x;
}
// Some hotels gave Google an advertising counter as their website: use the address behind it, or none
const COUNTER = /(^|\.)(doubleclick\.net|adform\.net|adsrvr\.org|googleadservices\.com|clickcease\.com|bit\.ly)$/i;
export function ownAddress(url) {
    const host = (u) => { try { return new URL(u).hostname; } catch { return ''; } };
    if (!COUNTER.test(host(url))) return url || null;
    const behind = unwrapUrl(url); return host(behind) && !COUNTER.test(host(behind)) ? behind : null;
}
export const OTA_HOST = /(?:^|\.)(agoda|booking|expedia|hotels|trip|vio|trivago|priceline|tripadvisor|kiwi|kayak|hotwire|orbitz|travelocity|wotif|lastminute|ebookers|almosafer|wego|cleartrip|makemytrip|goibibo|skyscanner|super|traveluro)\.(com|net|co\.uk)$/i;
export function officialLink(html) {
    // In an offer row the link comes before the "Official Site" badge.
    const re = />Official Site</gi; let m;
    while ((m = re.exec(html))) {
        const before = html.slice(Math.max(0, m.index - 4000), m.index);
        const hrefs = [...before.matchAll(/href="(\/travel\/lodging\/clk\?[^"]+|\/aclk\?[^"]+)"/g)];
        const last = hrefs.length ? decode(hrefs[hrefs.length - 1][1]) : '';
        const pc = last.startsWith('/travel/lodging/clk') && last.match(/[?&]pcurl=([^&]+)/);
        if (!pc) continue;
        try { const u = unwrapUrl(decodeURIComponent(pc[1])); if (/^https?:\/\//.test(u) && !OTA_HOST.test(new URL(u).hostname)) return u; } catch { /* malformed link */ }
    }
    return null;
}
// Hotels with coordinates embedded in a Google Hotels page: [{ name, geo: [lat, lng] }]. On a hotel page the first one is the hotel itself.
export function geoList(html) {
    return [...html.matchAll(/\[null,"((?:[^"\\]|\\.){3,160})",\[\[(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)\]/g)]
        .map((m) => { let name = m[1]; try { name = JSON.parse(`"${m[1]}"`); } catch { /* keep raw */ } return { name, geo: [Number(m[2]), Number(m[3])] }; });
}

export function htmlToTokens(html) {
    const body = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '');
    return decode(body.replace(/<[^>]+>/g, '|')).split('|').map((x) => x.trim()).filter(Boolean);
}

const MONEY = /^[^\d\s]{0,4}\s?\d[\d,.]*$/;
const isMoney = (x) => MONEY.test(x || '');
const symbolOf = (x) => String(x).replace(/[\d,.\s]/g, '') || null;
// Symbols that prove the currency asked for. Others are only recorded until enough of them have been seen.
const SYMBOL = { USD: /^(US)?\$$/, AED: /^(AED|د\.إ)$/ };
export const wrongSymbol = (symbol, currency) => !!SYMBOL[currency] && !SYMBOL[currency].test(symbol || '');

// Three or four figures of one price: [base, (base again), nightly with taxes, stay total]
function figures(p) {
    if (p.length !== 3 && p.length !== 4) return null;
    const [nb, ni, tot] = [p[0], p[p.length - 2], p[p.length - 1]].map(money);
    return nb <= ni && tot >= ni * 0.95 ? { nightlyBase: nb, nightlyInclTax: ni, stayTotalInclTax: tot } : null; // inconsistent block: skip, never guess
}

// "Member rate, save 10%": Google shows the public price first and the member price after it.
// "... with free enrollment": the price shown is public, the lower member price stays hidden.
const MEMBER_PAIR = /^Member rate, save \d+%/i;
const ENROLL = /with free enrollment/i;

// What the hotel's own booking link says about the price: `prid` = a price rule (members, a country...), and the visitor country.
export function linkFacts(url) {
    let text = String(url || ''); for (let i = 0; i < 3; i++) { try { const next = decodeURIComponent(text); if (next === text) break; text = next; } catch { break; } }
    const get = (re) => { const m = text.match(re); return m && m[1] ? m[1] : null; };
    return { priceRule: get(/[?&;]prid=([^&;]+)/i), visitorCountry: get(/[?&;](?:user_?country|country)=([a-z]{2})(?:&|;|$)/i)?.toUpperCase() || null };
}

// Returns { status, opened, dates:[ci,co], offers:[{provider, official, nightlyBase, nightlyInclTax, stayTotalInclTax}] }
// status: ok | blocked | consent | temporarily_closed | permanently_closed | no_rates_on_google | no_prices (the hotel is open, nobody shows a price)
//         | not_opened (a list of hotels) | not_read (an empty shell) | layout_unknown (a hotel page without any part we know)
export function parseGooglePage(html) {
    if (/\/sorry\/|unusual traffic from your computer/i.test(html.slice(0, 20000))) return { status: 'blocked', offers: [] };
    if (/consent\.google\./i.test(html.slice(0, 5000)) && !/Nightly base price/.test(html)) return { status: 'consent', offers: [] };
    // Google's server failed inside a page that looks normal, or sent the page before its results: asking again often helps
    const unfinished = !/\/travel\/hotels\/entity\/Ch/.test(html) && (/Error 500 \(Server Error\)/.test(html) || /Loading results/.test(html));
    const dd = (html.match(/data-default-days="([^"]+)"/) || [])[1];
    const tk = htmlToTokens(html);
    const [, titleName, titleKind] = html.match(/<title>(.*?) - Google (hotels|Hotel Search)<\/title>/) || [];
    const website = ownAddress(decode((html.match(/>Website<\/span><a[^>]*?href="(https?:\/\/[^"]+)"/) || [])[1] || ''));
    const openName = (tk.find((x) => /^Open .+ in a new tab\.$/.test(x)) || '').replace(/^Open (.+) in a new tab\.$/, '$1') || null;
    // The title of a search page only repeats the words searched for, so only a hotel page's title is a hotel name
    const entityName = openName || (titleKind === 'hotels' && !/ Jan | Feb |hotels in /i.test(titleName) ? decode(titleName) : null);
    const noRates = tk.includes('Call or visit website for rates and availability');
    const offers = []; const seen = new Set();
    for (let i = 0; i < tk.length; i++) {
        // Layout A: base / incl-tax nightly / stay total. Layout B (taxes-included markets, e.g. gl=gb): incl-tax nightly twice / stay total.
        const layoutA = tk[i] === 'Nightly base price' && tk[i + 1] === 'Nightly price with taxes + fees' && tk[i + 2] === 'Stay total with taxes + fees';
        const layoutB = tk[i] === 'Nightly price with taxes + fees' && tk[i + 1] === 'Nightly price with taxes + fees' && tk[i + 2] === 'Stay total with taxes + fees' && tk[i - 1] !== 'Nightly base price';
        if (!layoutA && !layoutB) continue;
        const p = tk.slice(i + 3, i + 7);
        if (p.length < 4 || !p.every(isMoney)) continue;
        // walk back to provider name: token before badge / "N guests" / "Free cancellation" / with taxes line
        let j = i - 1; let official = false; let provider = null; let freeCancellation = false; let deal = false; let enroll = false;
        for (let k = 0; k < 12 && j >= 0; k++, j--) {
            if (/^Official Site$/i.test(tk[j])) { official = true; continue; }
            if (/^Free cancellation/i.test(tk[j])) freeCancellation = true;
            if (/^Deal$|% less than usual$/i.test(tk[j])) deal = true;
            if (ENROLL.test(tk[j])) { enroll = true; continue; }
            if (/with taxes \+ fees$|^\d+ guests?$|^Free cancellation|^[,·]$|^Deal$|^Sponsored$|^\d+% less than usual$|^Total per night$|^Nightly (base )?price$|^Member (rate|discount)|^Unlock Member/i.test(tk[j])) continue;
            provider = tk[j]; break;
        }
        const key = `${provider}|${p.join()}`;
        if (seen.has(key)) continue; seen.add(key);
        offers.push({ provider, official, nightlyBase: layoutA ? money(p[0]) : null, nightlyInclTax: money(p[2]), stayTotalInclTax: money(p[3]), currencySymbol: symbolOf(p[0]), freeCancellation, deal, enroll, ...(layoutB ? { layout: 'taxIncl' } : {}) });
    }
    // Second layout (entity Prices tab): "<provider> | Official Site | [notes] | $a | $b | $c [| $d]" without column labels.
    // Booking sites have it too when they keep a lower price for members: "Booking.com | Member discount available | ..."
    for (let i = 1; i < tk.length; i++) {
        const official = /^Official Site$/i.test(tk[i]);
        if (!official && !(/^Member discount available$/i.test(tk[i]) && !/^Official Site$/i.test(tk[i - 1]))) continue;
        const provider = tk[i - 1]; const known = offers.find((o) => o.official === official && o.provider === provider);
        let j = i + 1; let guard = 0; let pair = false; let enroll = false; let freeCancellation = false;
        while (j < tk.length && !isMoney(tk[j]) && guard++ < 6) {
            if (tk[j] === 'Nightly base price' || tk[j] === 'Nightly price with taxes + fees' || /^Visit site$|^Get price$/.test(tk[j])) break;
            if (MEMBER_PAIR.test(tk[j])) pair = true;
            if (ENROLL.test(tk[j])) enroll = true;
            if (/^Free cancellation until/i.test(tk[j])) freeCancellation = true;
            j++;
        }
        if (tk[j] === 'Nightly base price' || tk[j] === 'Nightly price with taxes + fees') continue; // handled by first loop
        const p = []; while (j < tk.length && isMoney(tk[j]) && p.length < 8) p.push(tk[j++]);
        const half = p.length / 2;
        const shown = figures(pair && (half === 3 || half === 4) ? p.slice(0, half) : p.slice(0, 4));
        const member = pair && (half === 3 || half === 4) ? figures(p.slice(half)) : null;
        if (known) { if (enroll) known.enroll = true; if (member && !known.member && shown?.stayTotalInclTax === known.stayTotalInclTax) known.member = member; continue; }
        if (!shown || (pair && !member)) continue; // which figure is the public one is not clear: skip, never guess
        offers.push({ provider, official, ...shown, member, enroll, freeCancellation, currencySymbol: symbolOf(p[0]), layout: 'compact' });
    }
    const officialUrl = officialLink(html); const link = linkFacts(officialUrl);
    const lists = roomLists(tk, dd ? dd.split(',')[0] : null);
    for (const o of offers) {
        const list = lists.get(o.provider); if (!list || list.official !== o.official) continue;
        // A list that starts below the public price shows what members pay, for every room in it
        const low = Math.min(...list.rooms.map((r) => r.stayTotalInclTax));
        if (low < o.stayTotalInclTax * 0.98 && o.stayTotalInclTax - low > 1.5) for (const r of list.rooms) r.condition = o.member || o.enroll ? 'member' : 'condition_unknown';
        o.rooms = list.rooms;
    }
    for (const o of offers.filter((x) => x.official)) {
        const room = o.rooms ? Math.min(...o.rooms.map((r) => r.stayTotalInclTax)) : null;
        // A price rule in the link that the page does not explain, or a price clearly below every room the hotel lists: not everyone can book it
        const below = room != null && o.stayTotalInclTax < room * 0.98 && room - o.stayTotalInclTax > 1.5;
        o.condition = !o.member && ((link.priceRule && !o.enroll) || below) ? 'condition_unknown' : 'public';
        if (room != null) o.lowestListedRoom = room;
    }
    const am = html.match(/hotel address is ([^"<]{5,200})/);
    const address = am ? JSON.parse(JSON.stringify(am[1].replace(/&amp;/g, '&').replace(/&#39;/g, "'").trim())) : null;
    // Google marks closed hotels in the page data, and temporary closures also in the page header
    const cm = [...html.matchAll(/\[\[\["(Temporarily|Permanently) closed",\d+\]\]\]/g)];
    const closed = cm.length === 1 ? cm[0][1].toLowerCase() : null;
    const opened = !!(entityName || website || address || offers.length);
    const listed = !opened && /\/travel\/hotels\/entity\//.test(html);
    const emptyState = tk.some((x) => /^Check availability$|^This hotel has availability for a \d+-night stay/i.test(x));
    const otherStay = Number((tk.find((x) => /^This hotel has availability for a \d+-night stay/i.test(x)) || '').match(/\d+/)?.[0]) || null;
    const status = offers.length ? 'ok' : closed ? `${closed}_closed` : noRates ? 'no_rates_on_google' : listed ? 'not_opened' : !opened ? 'not_read' : emptyState || titleKind === 'Hotel Search' ? 'no_prices' : 'layout_unknown';
    return { status, opened, closed, unfinished: unfinished && !opened, dates: dd ? dd.split(',') : null, entityName, website, address, geo: geoList(html).find((g) => !entityName || g.name === entityName)?.geo || null, officialUrl, ...link, availableForNights: otherStay, nearby: nearbyHotels(html), offers };
}

// "Similar hotels" / "Nearby hotels" links on a hotel page: [{ key, name }]
export function nearbyHotels(html) {
    const out = new Map();
    for (const m of html.matchAll(/<a href="\.?\/travel\/hotels\/entity\/(Ch[\w-]{8,})[^"]*"[^>]*>([^<]{3,160})<\/a>/g)) {
        if (!out.has(m[1])) out.set(Buffer.from(m[1]).toString(), Buffer.from(decode(m[2])).toString()); // copies: slices would keep the page in memory
    }
    return [...out].map(([key, name]) => ({ key, name }));
}
// Entity keys from a search page, in page order (first = top match / detail panel).
export function entityKeys(html) {
    const out = []; const re = /\/travel\/hotels\/entity\/([A-Za-z0-9_-]{10,})/g; let m;
    while ((m = re.exec(html)) && out.length < 30) if (!out.includes(m[1])) out.push(m[1]);
    return out;
}
export function entityPricesUrl(key, { checkIn, checkOut, adults = 2, currency = 'USD', gl = 'ae' }) {
    return `https://www.google.com/travel/hotels/entity/${key}/prices?hl=en&gl=${gl}&curr=${currency}&ts=${buildTs({ checkIn, checkOut, adults, currency })}`;
}
