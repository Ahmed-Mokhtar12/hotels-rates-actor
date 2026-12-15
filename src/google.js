// Google Hotels "official site" price. Plain HTTP GET, 1 attempt, no retries/rotation loops.
import { buildTs } from './gts.js';

export function googleUrl({ query, checkIn, checkOut, adults = 2, currency = 'USD', gl = 'ae' }) {
    return `https://www.google.com/travel/search?hl=en&gl=${gl}&curr=${currency}&q=${encodeURIComponent(query)}&ts=${buildTs({ checkIn, checkOut, adults, currency })}`;
}

const decode = (s) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&middot;/g, '·').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));
const money = (s) => { const m = s && s.replace(/,/g, '').match(/(\d+(?:\.\d+)?)/); return m ? Number(m[1]) : null; };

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
    const entityName = (tk.find((x) => /^Open .+ in a new tab\.$/.test(x)) || '').replace(/^Open (.+) in a new tab\.$/, '$1') || null;
    const noRates = tk.includes('Call or visit website for rates and availability');
    const offers = []; const seen = new Set();
    for (let i = 0; i < tk.length; i++) {
        if (tk[i] !== 'Nightly base price' || tk[i + 1] !== 'Nightly price with taxes + fees' || tk[i + 2] !== 'Stay total with taxes + fees') continue;
        const p = tk.slice(i + 3, i + 7);
        if (!p.every((x) => /^[^\d\s]{0,4}\s?\d[\d,.]*$/.test(x))) continue;
        // walk back to provider name: token before badge / "N guests" / "Free cancellation" / with taxes line
        let j = i - 1; let official = false; let provider = null;
        for (let k = 0; k < 12 && j >= 0; k++, j--) {
            if (/^Official Site$/i.test(tk[j])) { official = true; continue; }
            if (/with taxes \+ fees$|^\d+ guests?$|^Free cancellation|^[,·]$|^Deal$|^Sponsored$|^\d+% less than usual$/i.test(tk[j])) continue;
            provider = tk[j]; break;
        }
        const key = `${provider}|${p.join()}`;
        if (seen.has(key)) continue; seen.add(key);
        offers.push({ provider, official, nightlyBase: money(p[0]), nightlyInclTax: money(p[2]), stayTotalInclTax: money(p[3]), currencySymbol: p[0].replace(/[\d,.\s]/g, '') || null });
    }
    return { status: offers.length ? 'ok' : (noRates ? 'no_rates_on_google' : 'no_prices'), dates: dd ? dd.split(',') : null, entityName, offers };
}
