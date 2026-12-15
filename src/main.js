// Hotels Direct Rates (DigitLab). Direct booking-engine price (Cloudbeds, SiteMinder) + Google Hotels official-site price.
import { Actor, log } from 'apify';
import { createHttp, BlockedError } from './http.js';
import { makeRate, makeSummary, makeError } from './schema.js';
import { detect, targetFromUrl, SUPPORTED, nameFromUrl, siteKey } from './detect.js';
import { googleUrl, parseGooglePage, entityKeys, entityPricesUrl } from './google.js';

await Actor.init();
const input = (await Actor.getInput()) || {};
const {
    hotels = [], checkIn, nights = 1, adults = 2, childrenAges = [], currency = 'USD',
    includeGoogle = true, googleMode = 'fallback', googleCountry = 'ae', maxConcurrency = 5, useProxy = true, debugSaveHtml = false,
} = input;
if (!checkIn || !/^\d{4}-\d{2}-\d{2}$/.test(checkIn)) throw new Error('checkIn (YYYY-MM-DD) is required');
const checkOut = new Date(Date.parse(checkIn) + nights * 864e5).toISOString().slice(0, 10);
const stay = { checkIn, checkOut, nights, adults, childrenAges };
const http = await createHttp({ useProxy });
const charged = (await Actor.getValue('CHARGED')) || {};
let stopAll = false;

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\b(the|hotel|hotels|resort|by|and|&)\b/g, ' ').split(/\s+/).filter(Boolean);
const similar = (a, b) => { const A = new Set(norm(a)); const B = norm(b); if (!A.size || !B.length) return 0; return B.filter((w) => A.has(w)).length / Math.min(A.size, B.length); };

// same hotel site: same registrable domain and, for multi-hotel (chain) paths, overlapping path words
const pathWords = (u) => { try { return new URL(u).pathname.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !/^(en|hotels?|html?|overview|index|home)$/.test(w)); } catch { return []; } };
function siteMatch(a, b) {
    if (!siteKey(a) || siteKey(a) !== siteKey(b)) return false;
    const A = pathWords(a); const B = new Set(pathWords(b));
    if (!A.length || !B.size) return A.length === 0 && B.size === 0 || (A.length <= 1 && B.size <= 1);
    return A.filter((w) => B.has(w)).length >= Math.min(2, A.length, B.size);
}

async function processHotel(raw) {
    // input: "name" | "url" | "url | name hint" | {url, name}
    let inputStr = typeof raw === 'string' ? raw.trim() : (raw.url || raw.name || '');
    let nameHint = typeof raw === 'object' && raw.url && raw.name ? String(raw.name).trim() : null;
    if (typeof raw === 'string' && /^https?:\/\/\S+\s+\|\s+\S/.test(inputStr)) { const i = inputStr.indexOf(' | '); nameHint = inputStr.slice(i + 3).trim(); inputStr = inputStr.slice(0, i).trim(); }
    const isUrl = /^https?:\/\//i.test(inputStr);
    const hotelKey = inputStr.toLowerCase();
    const base = { hotelKey, checkIn, checkOut, nights, adults, children: childrenAges.length, currencyRequested: currency };
    const sum = { hotelKey, input: inputStr, checkIn, checkOut, adults, children: childrenAges.length, directStatus: 'not_attempted', googleStatus: 'not_attempted' };
    const out = [];
    let hotelName = isUrl ? null : inputStr;
    let nameCands = [hotelName];

    // 1) Direct
    if (isUrl) {
        try {
            let target = targetFromUrl(inputStr); let det = {};
            if (!target) { det = await detect(inputStr, { http }); target = det.target; hotelName = det.name; sum.website = inputStr; }
            if (target) {
                sum.engine = target.engine; sum.engineId = target.code;
                const res = await SUPPORTED[target.engine].fetchRates(target, stay, { http, currency });
                hotelName = res.hotelName || hotelName;
                sum.directStatus = res.status;
                for (const r of res.rows) out.push(makeRate({ ...base, ...r, hotelName, source: 'direct', engine: target.engine, provider: 'official_booking_engine', currencyReturned: res.currency, bookingUrl: res.bookingUrl,
                    pricePerNightInclTax: r.priceTotalInclTax != null ? r.priceTotalInclTax / nights : null }));
            } else {
                sum.directStatus = det.unsupported ? 'engine_unsupported' : 'engine_not_found';
                out.push(makeError({ hotelKey, input: inputStr, checkIn, code: sum.directStatus, message: det.unsupported ? `booking engine "${det.unsupported}" not supported yet` : 'no supported booking engine found on website' }));
            }
        } catch (e) {
            sum.directStatus = e instanceof BlockedError ? 'blocked' : 'error';
            out.push(makeError({ hotelKey, input: inputStr, checkIn, code: sum.directStatus, message: e.message }));
        }
        sum.website = sum.website || inputStr;
        nameCands = [nameHint, hotelName, nameFromUrl(inputStr)];
        hotelName = nameHint || hotelName || nameFromUrl(inputStr);
    }
    const directRates = out.filter((r) => r.rowType === 'rate');
    if (directRates.length) {
        const best = directRates.reduce((a, b) => ((a.priceTotalInclTax ?? a.priceBeforeTax) <= (b.priceTotalInclTax ?? b.priceBeforeTax) ? a : b));
        sum.lowestDirect = best.priceTotalInclTax ?? best.priceBeforeTax; sum.lowestDirectCurrency = best.currencyReturned;
        sum.lowestDirectBasis = best.priceTotalInclTax != null ? 'inclTax' : 'beforeTax';
    }

    // 2) Google official site (fallback by default)
    const wantGoogle = includeGoogle && (googleMode === 'always' || !directRates.length);
    if (wantGoogle && hotelName) {
        try {
            const gq = { checkIn, checkOut, adults, currency, gl: googleCountry };
            const names = [...new Set(nameCands.filter(Boolean))];
            const matches = (pg) => names.some((n) => similar(n, pg.entityName) >= 0.5) || (isUrl && pg.website && siteMatch(inputStr, pg.website))
                || pg.offers.some((o) => o.official && names.some((n) => similar(n, o.provider) >= 0.5));
            // try up to 2 distinct name candidates until Google resolves the hotel (entity page or matched offers)
            const cands = [...new Set(nameCands.filter((x) => x && x.length >= 3))].slice(0, 2);
            let url; let p; let entityOk = false; let g;
            for (const q of cands) {
                url = googleUrl({ query: q, ...gq });
                g = await http.request(url, { headers: { accept: 'text/html,application/xhtml+xml' } });
                p = parseGooglePage(g.text);
                if (debugSaveHtml && p.status !== 'ok') await Actor.setValue(`G_${hotelKey.replace(/[^a-z0-9]+/g, '_').slice(0, 60)}`, g.text, { contentType: 'text/html' });
                entityOk = p.status === 'ok' && matches(p);
                // Search page shows only top offers: open the hotel's Google "Prices" page when no confirmed official offer
                if (!(entityOk && p.offers.some((o) => o.official))) {
                    const key = entityKeys(g.text)[0];
                    if (key) {
                        const eu = entityPricesUrl(key, gq);
                        const e2 = await http.request(eu, { headers: { accept: 'text/html,application/xhtml+xml' } });
                        const p2 = parseGooglePage(e2.text);
                        if ((p2.status === 'ok' || p2.status === 'no_rates_on_google') && matches(p2)) { p = p2; url = eu; entityOk = true; }
                        else if (!entityOk && p2.status !== 'ok') p = p2.status === 'no_rates_on_google' ? p2 : p;
                    }
                }
                if (entityOk || p.status === 'blocked' || p.status === 'consent') break;
            }
            if (entityOk && p.entityName) hotelName = isUrl && !nameHint ? p.entityName : hotelName;
            const datesOk = !p.dates || (p.dates[0] === checkIn && p.dates[1] === checkOut);
            sum.googleEntityName = p.entityName;
            if (p.status !== 'ok') sum.googleStatus = p.status;
            else if (!datesOk) sum.googleStatus = 'date_mismatch';
            else if (!entityOk) sum.googleStatus = 'hotel_mismatch';
            else {
                const off = p.offers.filter((o) => o.official);
                const ota = p.offers.filter((o) => !o.official);
                sum.googleStatus = off.length ? 'ok' : 'no_official_price';
                sum.googleCurrency = currency;
                if (ota.length) { const m = ota.reduce((a, b) => (a.stayTotalInclTax <= b.stayTotalInclTax ? a : b)); sum.otaMin = m.stayTotalInclTax; sum.otaMinProvider = m.provider; }
                if (off.length) {
                    const o = off.reduce((a, b) => (a.stayTotalInclTax <= b.stayTotalInclTax ? a : b));
                    sum.googleOfficial = o.stayTotalInclTax; sum.googleOfficialProvider = o.provider; hotelName = hotelName || o.provider;
                    out.push(makeRate({ ...base, hotelName: p.entityName || hotelName, source: 'google_official', engine: 'google', provider: o.provider, roomName: null,
                        priceBeforeTax: o.nightlyBase != null ? o.nightlyBase * nights : null, taxesAndFees: o.nightlyBase != null ? o.stayTotalInclTax - o.nightlyBase * nights : null,
                        priceTotalInclTax: o.stayTotalInclTax, pricePerNightInclTax: o.nightlyInclTax, currencyReturned: currency, bookingUrl: url }));
                }
            }
        } catch (e) {
            sum.googleStatus = e instanceof BlockedError ? 'blocked' : 'error';
            out.push(makeError({ hotelKey, input: inputStr, checkIn, code: e instanceof BlockedError ? 'google_blocked' : 'google_error', message: e.message }));
        }
    } else if (wantGoogle) sum.googleStatus = 'no_hotel_name';

    // parity (same basis + currency only)
    const officialIncl = sum.lowestDirectBasis === 'inclTax' && sum.lowestDirectCurrency === currency ? sum.lowestDirect : sum.googleOfficial;
    if (officialIncl != null && sum.otaMin != null) sum.parityDiff = officialIncl - sum.otaMin;
    else sum.parityNote = 'needs official and OTA price in same currency incl. tax';
    sum.hotelName = hotelName;

    // 3) Charge: 1 event per hotel-stay with ≥1 priced rate; dedupe across retries/resurrects
    const priced = out.some((r) => r.rowType === 'rate' && (r.priceTotalInclTax ?? r.priceBeforeTax) > 0);
    const chargeKey = `${hotelKey}|${checkIn}|${nights}|${adults}|${childrenAges.join('-')}`;
    if (priced && !charged[chargeKey]) {
        const res = await Actor.charge({ eventName: 'hotel-stay' }).catch((e) => { log.warning(`charge failed: ${e.message}`); return null; });
        charged[chargeKey] = true; await Actor.setValue('CHARGED', charged);
        if (res?.eventChargeLimitReached) { stopAll = true; log.info('Charge limit reached, stopping.'); }
    }
    sum.charged = priced;
    await Actor.pushData([...out, makeSummary(sum)]);
}

const list = hotels.filter(Boolean);
log.info(`hotels=${list.length} stay=${checkIn}..${checkOut} adults=${adults} children=${childrenAges.length} google=${includeGoogle}/${googleMode} proxy=${http.hasProxy}`);
let i = 0;
await Promise.all(Array.from({ length: Math.min(maxConcurrency, list.length) }, async () => {
    while (i < list.length && !stopAll) {
        const h = list[i++];
        try { await processHotel(h); } catch (e) { log.exception(e, `hotel failed: ${JSON.stringify(h)}`); await Actor.pushData(makeError({ hotelKey: String(h), input: String(h), checkIn, code: 'error', message: e.message })); }
    }
}));
await Actor.exit();
