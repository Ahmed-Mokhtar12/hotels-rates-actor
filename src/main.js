// Hotels Direct Rates (DigitLab). Direct booking-engine price (Cloudbeds, SiteMinder) + Google Hotels official-site price.
import { Actor, log } from 'apify';
import { createHttp, BlockedError } from './http.js';
import { makeRate, makeSummary, makeError } from './schema.js';
import { detect, targetFromUrl, SUPPORTED } from './detect.js';
import { googleUrl, parseGooglePage } from './google.js';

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

async function processHotel(raw) {
    const inputStr = typeof raw === 'string' ? raw.trim() : (raw.url || raw.name || '');
    const isUrl = /^https?:\/\//i.test(inputStr);
    const hotelKey = inputStr.toLowerCase();
    const base = { hotelKey, checkIn, checkOut, nights, adults, children: childrenAges.length, currencyRequested: currency };
    const sum = { hotelKey, input: inputStr, checkIn, checkOut, adults, children: childrenAges.length, directStatus: 'not_attempted', googleStatus: 'not_attempted' };
    const out = [];
    let hotelName = isUrl ? null : inputStr;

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
            const url = googleUrl({ query: hotelName, checkIn, checkOut, adults, currency, gl: googleCountry });
            const g = await http.request(url, { headers: { accept: 'text/html,application/xhtml+xml' } });
            const p = parseGooglePage(g.text);
            if (debugSaveHtml && p.status !== 'ok') await Actor.setValue(`G_${hotelKey.replace(/[^a-z0-9]+/g, '_').slice(0, 60)}`, g.text, { contentType: 'text/html' });
            const datesOk = !p.dates || (p.dates[0] === checkIn && p.dates[1] === checkOut);
            if (p.status !== 'ok') sum.googleStatus = p.status;
            else if (!datesOk) sum.googleStatus = 'date_mismatch';
            else {
                // entity check: Google's hotel panel name (or the official provider) must match the hotel
                const entityOk = similar(hotelName, p.entityName) >= 0.5 || p.offers.some((o) => o.official && similar(hotelName, o.provider) >= 0.5);
                sum.googleEntityName = p.entityName;
                const off = entityOk ? p.offers.filter((o) => o.official) : [];
                const ota = p.offers.filter((o) => !o.official);
                sum.googleStatus = !entityOk ? 'hotel_mismatch' : (off.length ? 'ok' : 'no_official_price');
                sum.googleCurrency = currency;
                // OTA min only when the Google entity is confirmed
                if (entityOk && ota.length) { const m = ota.reduce((a, b) => (a.stayTotalInclTax <= b.stayTotalInclTax ? a : b)); sum.otaMin = m.stayTotalInclTax; sum.otaMinProvider = m.provider; }
                if (off.length) sum.googleOfficialProvider = off[0].provider;
                if (off.length) {
                    const o = off[0]; sum.googleOfficial = o.stayTotalInclTax; hotelName = hotelName || o.provider;
                    out.push(makeRate({ ...base, hotelName, source: 'google_official', engine: 'google', provider: o.provider, roomName: null,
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
