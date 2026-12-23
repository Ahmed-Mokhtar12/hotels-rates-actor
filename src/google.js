// Google Hotels "official site" price. Plain HTTP GET, 1 attempt, no retries/rotation loops.
import { buildTs } from './gts.js';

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
const OTA_HOST = /(?:^|\.)(agoda|booking|expedia|hotels|trip|vio|trivago|priceline|tripadvisor|kiwi|kayak|hotwire|orbitz|travelocity|wotif|lastminute|ebookers|almosafer|wego|cleartrip|makemytrip|goibibo|skyscanner|super|traveluro)\.(com|net|co\.uk)$/i;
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

// Returns { status, dates:[ci,co], offers:[{provider, official, nightlyBase, nightlyInclTax, stayTotalInclTax}] }
export function parseGooglePage(html) {
    if (/\/sorry\/|unusual traffic from your computer/i.test(html.slice(0, 20000))) return { status: 'blocked', offers: [] };
    if (/consent\.google\./i.test(html.slice(0, 5000)) && !/Nightly base price/.test(html)) return { status: 'consent', offers: [] };
    const dd = (html.match(/data-default-days="([^"]+)"/) || [])[1];
    const tk = htmlToTokens(html);
    const titleName = (html.match(/<title>(.*?) - Google (?:hotels|Hotel Search)<\/title>/) || [])[1];
    const website = decode((html.match(/>Website<\/span><a[^>]*?href="(https?:\/\/[^"]+)"/) || [])[1] || '') || null;
    const entityName0 = (tk.find((x) => /^Open .+ in a new tab\.$/.test(x)) || '').replace(/^Open (.+) in a new tab\.$/, '$1') || null;
    const entityName = entityName0 || (/\/entity\//.test(html.slice(0, 3000)) || titleName ? (titleName && !/ Jan | Feb |hotels in /i.test(titleName) ? decode(titleName) : null) : null);
    const noRates = tk.includes('Call or visit website for rates and availability');
    const offers = []; const seen = new Set();
    for (let i = 0; i < tk.length; i++) {
        // Layout A: base / incl-tax nightly / stay total. Layout B (taxes-included markets, e.g. gl=gb): incl-tax nightly twice / stay total.
        const layoutA = tk[i] === 'Nightly base price' && tk[i + 1] === 'Nightly price with taxes + fees' && tk[i + 2] === 'Stay total with taxes + fees';
        const layoutB = tk[i] === 'Nightly price with taxes + fees' && tk[i + 1] === 'Nightly price with taxes + fees' && tk[i + 2] === 'Stay total with taxes + fees' && tk[i - 1] !== 'Nightly base price';
        if (!layoutA && !layoutB) continue;
        const p = tk.slice(i + 3, i + 7);
        if (!p.every((x) => /^[^\d\s]{0,4}\s?\d[\d,.]*$/.test(x))) continue;
        // walk back to provider name: token before badge / "N guests" / "Free cancellation" / with taxes line
        let j = i - 1; let official = false; let provider = null; let freeCancellation = false; let deal = false;
        for (let k = 0; k < 12 && j >= 0; k++, j--) {
            if (/^Official Site$/i.test(tk[j])) { official = true; continue; }
            if (/^Free cancellation/i.test(tk[j])) freeCancellation = true;
            if (/^Deal$|% less than usual$/i.test(tk[j])) deal = true;
            if (/with taxes \+ fees$|^\d+ guests?$|^Free cancellation|^[,·]$|^Deal$|^Sponsored$|^\d+% less than usual$|^Total per night$|^Nightly (base )?price$/i.test(tk[j])) continue;
            provider = tk[j]; break;
        }
        const key = `${provider}|${p.join()}`;
        if (seen.has(key)) continue; seen.add(key);
        offers.push({ provider, official, nightlyBase: layoutA ? money(p[0]) : null, nightlyInclTax: money(p[2]), stayTotalInclTax: money(p[3]), currencySymbol: p[0].replace(/[\d,.\s]/g, '') || null, freeCancellation, deal, ...(layoutB ? { layout: 'taxIncl' } : {}) });
    }
    // Second layout (entity Prices tab): "<provider> | Official Site | [notes] | $a | $b | $c [| $d]" without column labels
    const isMoney = (x) => /^[^\d\s]{0,4}\s?\d[\d,.]*$/.test(x);
    for (let i = 0; i < tk.length; i++) {
        if (!/^Official Site$/i.test(tk[i])) continue;
        const provider = tk[i - 1];
        if (offers.some((o) => o.official && o.provider === provider)) continue;
        let j = i + 1; let guard = 0;
        while (j < tk.length && !isMoney(tk[j]) && guard++ < 6) {
            if (tk[j] === 'Nightly base price' || tk[j] === 'Nightly price with taxes + fees' || /^Visit site$|^Get price$/.test(tk[j])) break;
            j++;
        }
        if (tk[j] === 'Nightly base price' || tk[j] === 'Nightly price with taxes + fees') continue; // handled by first loop
        const p = []; while (j < tk.length && isMoney(tk[j]) && p.length < 4) p.push(tk[j++]);
        let nb = null; let ni = null; let tot = null;
        if (p.length === 4) { nb = money(p[0]); ni = money(p[2]); tot = money(p[3]); } else if (p.length === 3) { nb = money(p[0]); ni = money(p[1]); tot = money(p[2]); } else continue;
        if (!(nb <= ni && tot >= ni * 0.95)) continue; // inconsistent block (e.g. member price mixed in) → skip, never guess
        offers.push({ provider, official: true, nightlyBase: nb, nightlyInclTax: ni, stayTotalInclTax: tot, currencySymbol: p[0].replace(/[\d,.\s]/g, '') || null, layout: 'compact' });
    }
    const am = html.match(/hotel address is ([^"<]{5,200})/);
    const address = am ? JSON.parse(JSON.stringify(am[1].replace(/&amp;/g, '&').replace(/&#39;/g, "'").trim())) : null;
    // Google marks closed hotels in the page data, and temporary closures also in the page header
    const cm = [...html.matchAll(/\[\[\["(Temporarily|Permanently) closed",\d+\]\]\]/g)];
    const closed = cm.length === 1 ? cm[0][1].toLowerCase() : null;
    return { status: offers.length ? 'ok' : closed ? `${closed}_closed` : (noRates ? 'no_rates_on_google' : 'no_prices'), closed, dates: dd ? dd.split(',') : null, entityName, website, address, geo: geoList(html).find((g) => !entityName || g.name === entityName)?.geo || null, officialUrl: officialLink(html), nearby: nearbyHotels(html), offers };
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
