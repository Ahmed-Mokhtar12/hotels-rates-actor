// Hotels Direct Rates (DigitLab). Direct booking-engine price (Cloudbeds, SiteMinder) + Google Hotels official-site price.
import { Actor, log } from 'apify';
import { createHttp, BlockedError } from './http.js';
import { makeRate, makeSummary, makeError } from './schema.js';
import { detect, targetFromUrl, SUPPORTED, nameFromUrl, siteKey } from './detect.js';
import { googleUrl, parseGooglePage, entityKeys, entityPricesUrl, geoList } from './google.js';
import { similar, nameConfidence, chainProof, chainOfSite, distanceKm, placeArea, dateProblem, countryCode } from './match.js';
import { fxRate, applyFx } from './fx.js';
import { createDirectrate, chainCodeFromUrl, perNightRate, DR_CHAINS, DR_SHOP_CREDITS } from './directrate.js';
import { withRetry, createDeadline, createBlockWatch, createAddressPool } from './reliability.js';
import { createShare, storeName } from './share.js';
import { resolveChains, chainOf, listFromSearch, chainQueries, CHAINS } from './chains.js';

await Actor.init();
const input = Object.fromEntries(Object.entries((await Actor.getInput()) || {}).filter(([, v]) => v != null)); // null = not given
const {
    hotels = [], chains = [], locations = [], maxHotelsPerChainLocation = 100, maxDistanceKm = null, brandsPerChain = 25, checkIn: checkIn0, checkInDates = [], dateFrom, dateTo, maxDates = 60, includeAllOffers = false, nights = 1, adults = 2, childrenAges = [], currency = 'USD',
    includeGoogle = true, googleMode = 'fallback', googleCountry: googleCountry0 = 'ae', googleCountryFallbacks = ['us', 'gb'], googleDevice = 'desktop', maxConcurrency = 8, useProxy = true, debugSaveHtml = false, useChainApi = true, chainApiMaxCredits = 10,
} = input;
const googleCountry = /^[a-z]{2}$/i.test(String(googleCountry0).trim()) ? String(googleCountry0).trim().toLowerCase() : 'ae';
if (googleCountry !== String(googleCountry0).trim().toLowerCase()) log.warning(`googleCountry "${googleCountry0}" is not a two-letter country code, using "ae".`);

// Owner-only: record chain-API quota (scheduled reminder). Input: { chainApiUsageOnly: true }
if (input.chainApiUsageOnly && process.env.DIRECTRATE_API_KEY) {
    const u = (await createDirectrate(process.env.DIRECTRATE_API_KEY, { log }).usage()).json || {};
    await (await Actor.openKeyValueStore('directrate-usage')).setValue('LATEST', { at: new Date().toISOString(), plan: u.plan, used: u.credits_used, limit: u.credits_limit, remaining: u.credits_remaining, resetsOn: u.resets_on });
    log.info(`directrate: ${u.credits_remaining} of ${u.credits_limit} credits left (plan ${u.plan}, resets ${u.resets_on})`);
    await Actor.exit();
}
// Dev-only: directrate API test (free credits). Input: { directrateTest: { chains, location, checkIn, nights, maxHotels, currency } }
if (input.directrateTest && process.env.DIRECTRATE_API_KEY) {
    const t = input.directrateTest; const dr = createDirectrate(process.env.DIRECTRATE_API_KEY, { log });
    // shopCodes: { chain: [..] } lists every rate of single hotels (1+ credit each), to explain a price difference
    for (const [chain, codes] of Object.entries(t.shopCodes || {})) for (const code of codes) {
        try { const sh = await dr.shop({ chain, code, checkIn: t.checkIn, nights: t.nights || 1, filters: null }); await Actor.pushData({ rowType: 'drShop', chain, code, credits: sh.credits, lowest: sh.json?.lowest, rates: (sh.json?.rates || []).slice(0, 60) }); }
        catch (e) { await Actor.pushData({ rowType: 'drError', chain, message: e.message, status: e.status ?? null }); }
    }
    for (const chain of t.chains || []) {
        try {
            const h = t.codes?.[chain] ? { credits: 0, json: { hotels: t.codes[chain].map((code) => ({ code })) } } : await dr.hotels(chain, t.location); // codes: { chain: [..] } skips the paid lookup
            const list = (h.json?.hotels || []).slice(0, t.maxHotels || 25);
            log.info(`${chain} ${t.location}: ${h.json?.hotels?.length ?? 0} hotels, ${h.credits} cr`);
            await Actor.pushData({ rowType: 'drHotels', chain, location: t.location, credits: h.credits, count: h.json?.hotels?.length ?? 0, supported: h.json?.supported, hotels: list.map((x) => ({ code: x.code, name: x.name, brand: x.brand })) });
            if (!list.length) continue;
            const c = await dr.compset({ chain, codes: list.map((x) => x.code), checkIn: t.checkIn, nights: t.nights || 1, currency: t.currency });
            log.info(`${chain} compset: ${c.credits} cr`);
            await Actor.pushData({ rowType: 'drCompset', chain, credits: c.credits, hotels: c.json?.hotels || [], currency: c.json?.currency });
            if (t.shop) { const sh = await dr.shop({ chain, code: list[0].code, checkIn: t.checkIn, nights: t.nights || 1 }); await Actor.pushData({ rowType: 'drShop', chain, credits: sh.credits, status: sh.json?.status, lowest: sh.json?.lowest, hotel: sh.json?.hotel, nRates: sh.json?.rates?.length }); }
        } catch (e) { log.warning(e.message); await Actor.pushData({ rowType: 'drError', chain, message: e.message, status: e.status ?? null }); }
    }
    const u = await dr.usage().catch((e) => ({ json: { error: e.message } }));
    await Actor.pushData({ rowType: 'drUsage', creditsThisRun: dr.credits, usage: u.json });
    await Actor.exit();
}
// Wrong input ends the run with a clear message (nothing is charged).
async function badInput(message) { log.error(message); await Actor.fail(`Input problem: ${message}`); }
const addDays = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
let DATES = [checkIn0, ...(checkInDates || [])].map((d) => String(d || '').trim()).filter(Boolean);
if (dateFrom || dateTo) {
    const bad = dateProblem(dateFrom) || dateProblem(dateTo);
    if (bad) await badInput(`dateFrom / dateTo: ${bad}. Give both dates.`);
    if (dateFrom > dateTo) await badInput(`dateFrom (${dateFrom}) is after dateTo (${dateTo}).`);
    for (let d = dateFrom; d <= dateTo && DATES.length < 400; d = addDays(d, 1)) DATES.push(d);
}
const badDates = [...new Set(DATES)].map((d) => dateProblem(d)).filter(Boolean);
if (badDates.length) await badInput(`check-in date ${badDates.join('; ')}.`);
if (!DATES.length) { DATES = [addDays(new Date().toISOString().slice(0, 10), 30)]; log.warning(`No check-in date given: using ${DATES[0]} (30 days from today).`); }
DATES = [...new Set(DATES)].sort();
if (DATES.length > maxDates) { log.warning(`${DATES.length} check-in dates requested, capped to maxDates=${maxDates}`); DATES = DATES.slice(0, maxDates); }
let checkIn = DATES[0];
let checkOut = addDays(checkIn, nights);
let stay = { checkIn, checkOut, nights, adults, childrenAges };
const setDate = (d) => { checkIn = d; checkOut = addDays(d, nights); stay = { checkIn, checkOut, nights, adults, childrenAges }; };
const entityCache = new Map(); // hotel input → Google entity key (resolved once, reused for every date)
const http = await createHttp({ useProxy, minDelayMs: Actor.isAtHome() ? 400 : (input.minGoogleDelayMs ?? 400) });
// Some engines (Rotana) answer the Apify direct IP but challenge datacenter proxies: no proxy, slow pacing
const httpDirect = await createHttp({ useProxy: false, minDelayMs: 3000 });
let stopAll = false;

// ---- Staying alive: the platform can move or restart a run at any moment, and every run has a time limit.
// Progress is saved, so a restarted run goes on where it stopped: no hotel twice, no second charge.
const saved = (key) => withRetry(() => Actor.getValue(key), { retryIf: () => true });
const state = { charged: {}, ...((await saved('STATE')) || {}) };
const { charged } = state;
const done = new Set(); // hotel-stays already in the dataset
let writing = Promise.resolve(); let queued = null;
// One write at a time; calls that come while a write waits share it, and it carries their changes too
const saveState = () => (queued ||= (writing = writing.then(() => { queued = null; return Actor.setValue('STATE', state); }).catch((e) => log.warning(`state not saved: ${e.message}`))));
const stayKey = (hotelKey) => `${hotelKey}|${checkIn}`;
const push = (rows) => withRetry(() => Actor.pushData(rows), { retryIf: () => true, onRetry: (e) => log.warning(`saving rows failed, trying again: ${e.message}`) });
const deadline = createDeadline(Actor.isAtHome() ? Actor.getEnv().timeoutAt : (process.env.TEST_TIMEOUT_AT || null));
const delivering = new Set(); // hotels being charged and saved right now: they finish before the run leaves
const leave = async () => { await Promise.race([Promise.allSettled([...delivering]), new Promise((r) => setTimeout(r, 10000).unref())]); await saveState(); };
let leaving = false; // the platform moves the run to another server: start nothing new, the restarted run goes on
Actor.on('migrating', () => { leaving = true; log.info('The platform moves this run to another server. Progress is saved.'); return leave(); });
Actor.on('aborting', () => { stopAll = true; return leave(); });
const halted = () => stopAll || leaving;
state.priced0 = 0;
if (state.started) {
    const ds = await Actor.openDataset();
    for (let offset = 0; ; offset += 1000) {
        const { items } = await withRetry(() => ds.getData({ offset, limit: 1000, fields: ['rowType', 'hotelKey', 'checkIn', 'noPriceReason'] }), { retryIf: () => true });
        for (const x of items) if (x.rowType === 'hotelSummary') { done.add(`${x.hotelKey}|${x.checkIn}`); if (!x.noPriceReason) state.priced0 = (state.priced0 || 0) + 1; }
        if (items.length < 1000) break;
    }
    log.info(`Run continues after a restart: ${done.size} hotel-stays were already read.`);
}
state.started = true; await saveState();


// same hotel site: same registrable domain and, for multi-hotel (chain) paths, overlapping path words
const pathWords = (u) => { try { return new URL(u).pathname.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !/^(en|hotels?|html?|overview|index|home)$/.test(w)); } catch { return []; } };
function siteMatch(a, b) {
    if (!siteKey(a) || siteKey(a) !== siteKey(b)) return false;
    const A = pathWords(a); const B = new Set(pathWords(b));
    if (!A.length || !B.size) return A.length === 0 && B.size === 0 || (A.length <= 1 && B.size <= 1);
    return A.filter((w) => B.has(w)).length >= Math.min(2, A.length, B.size);
}

// Google statuses that still identify the hotel, even without a price
const KNOWN_HOTEL = /^(ok|no_rates_on_google|(temporarily|permanently)_closed)$/;
// The hotel's own offer can be missing for one Google country: read the same hotel, dates and currency in others.
// The hotel's own country comes first, because chains often send their price only to the home market.
async function otherCountries(key, q, p, url, sum) {
    for (const gl of new Set([countryCode(p.address), ...googleCountryFallbacks])) {
        if (p.closed || p.status === 'blocked' || (p.status === 'ok' && p.offers.some((o) => o.official))) break;
        if (!gl || gl === googleCountry) continue;
        const u2 = entityPricesUrl(key, { ...q, gl });
        const p2 = parseGooglePage((await gget(u2)).text);
        if (p2.closed || (p2.status === 'ok' && (p2.offers.some((o) => o.official) || p.status !== 'ok'))) { p = p2; url = u2; sum.googlePointOfSale = gl; }
    }
    return { p, url };
}

async function processHotel(raw) {
    // input: "name" | "url" | "url | name hint" | {url, name}
    let inputStr = typeof raw === 'string' ? raw.trim() : (raw.url || raw.name || '');
    let nameHint = typeof raw === 'object' && raw.url && raw.name ? String(raw.name).trim() : null;
    if (typeof raw === 'string' && /^https?:\/\/\S+\s+\|\s+\S/.test(inputStr)) { const i = inputStr.indexOf(' | '); nameHint = inputStr.slice(i + 3).trim(); inputStr = inputStr.slice(0, i).trim(); }
    if (/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(\/\S*)?$/i.test(inputStr)) inputStr = `https://${inputStr}`; // "hotel.com/page" without https
    const isUrl = /^https?:\/\//i.test(inputStr);
    const hotelKey = inputStr.toLowerCase();
    if (done.has(stayKey(hotelKey))) return;
    const base = { hotelKey, checkIn, checkOut, nights, adults, children: childrenAges.length, currencyRequested: currency };
    const sum = { hotelKey, input: inputStr, checkIn, checkOut, adults, children: childrenAges.length, directStatus: 'not_attempted', googleStatus: 'not_attempted' };
    const out = [];
    let hotelName = isUrl ? null : inputStr;
    let nameCands = [hotelName];

    // 1) Direct
    if (isUrl) {
        try {
            let target = targetFromUrl(inputStr); let det = {};
            if (!target && /(^|\.)rotana\.com\//i.test(inputStr.replace(/^https?:\/\//, ''))) det = { unsupported: 'rotana (hotel not in id map yet)' };
            else if (!target) { det = await detect(inputStr, { http }); target = det.target; hotelName = det.name; sum.website = inputStr; }
            if (target) {
                sum.engine = target.engine; sum.engineId = target.code;
                const res = await SUPPORTED[target.engine].fetchRates(target, stay, { http, httpDirect, currency });
                hotelName = res.hotelName || hotelName;
                sum.directStatus = res.status;
                let fx = null;
                if (res.currency && res.currency.toUpperCase() !== currency.toUpperCase() && res.rows.length) {
                    fx = await fxRate(res.currency, currency).catch((e) => { log.warning(e.message); return null; });
                }
                for (const r of res.rows) {
                    const row = makeRate({ ...base, ...r, hotelName, source: 'direct', engine: target.engine, provider: 'official_booking_engine', currencyReturned: res.currency, bookingUrl: res.bookingUrl,
                        pricePerNightInclTax: r.priceTotalInclTax != null ? r.priceTotalInclTax / nights : null });
                    out.push(fx ? applyFx(row, fx, currency) : row);
                }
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
    setLowestDirect(sum, directRates);

    // 2) Google official site (fallback by default)
    const wantGoogle = includeGoogle && (googleMode === 'always' || !directRates.length);
    if (wantGoogle && hotelName) {
        try {
            const gq = { checkIn, checkOut, adults, currency, gl: googleCountry };
            const names = [...new Set(nameCands.filter(Boolean))];
            const inSite = isUrl ? siteKey(inputStr) : null;
            const nameSim = (x) => Math.max(0, ...names.map((n) => similar(n, x)));
            // accept: same hotel website (strong), or similar name unless Google's website is a different domain (then need a near-exact name)
            const ambiguousSeen = [];
            const matches = (pg) => {
                if (!isUrl) { // typed name: every distinctive word must fit, and it must name one hotel
                    const c = nameConfidence(inputStr, pg.entityName, pg.address, chainOf);
                    if (c === 'ambiguous') ambiguousSeen.push(pg.entityName);
                    if (c === 'none' || c === 'ambiguous') return false;
                    sum.matchConfidence = c; return true;
                }
                sum.matchConfidence = 'medium';
                if (pg.website && siteMatch(inputStr, pg.website)) { sum.matchConfidence = 'high'; return true; }
                const sim = Math.max(nameSim(pg.entityName), ...pg.offers.filter((o) => o.official).map((o) => nameSim(o.provider)));
                if (sim < 0.5) return false;
                if (inSite && pg.website && siteKey(pg.website) !== inSite && !/google\./.test(pg.website)) return sim >= 0.75;
                return true;
            };
            // up to 3 distinct query candidates (hint, site name, URL words) until Google resolves the hotel
            let cands = [...new Set(nameCands.filter((x) => x && x.length >= 3).map((x) => x.trim()))].slice(0, 3);
            // Google sometimes returns an empty search for long URL-derived names: add shorter variants (first 4 / 3 words); list results are ranked by name
            const w0 = (cands[0] || '').split(/\s+/);
            const shorts = [w0.length > 4 ? w0.slice(0, 4).join(' ') : null, w0.length >= 4 ? w0.slice(0, 3).join(' ') : null].filter(Boolean);
            cands = [...new Set([...cands.slice(0, 2), ...shorts, ...cands.slice(2)])].slice(0, 4);
            let url; let p; let entityOk = false; let g;
            const tried = new Set();
            const cachedKey = entityCache.get(hotelKey);
            if (cachedKey) {
                url = entityPricesUrl(cachedKey, gq); p = parseGooglePage((await gget(url)).text); entityOk = KNOWN_HOTEL.test(p.status);
            }
            const options = new Set();
            for (const q of (entityOk ? [] : cands)) {
                url = googleUrl({ query: q, ...gq });
                g = await gget(url);
                p = parseGooglePage(g.text);
                if (debugSaveHtml && p.status !== 'ok') await Actor.setValue(`G_${hotelKey.replace(/[^a-z0-9]+/g, '_').slice(0, 60)}`, g.text, { contentType: 'text/html' });
                if (p.status === 'blocked' || p.status === 'consent') break;
                entityOk = p.status === 'ok' && matches(p);
                if (entityOk && p.offers.some((o) => o.official)) break;
                // Search page shows only top offers: open the Google "Prices" page of the best-matching hotels (detail panel first, then by name)
                const listed = listFromSearch(g.text); listed.slice(0, 6).forEach((x) => options.add(x.name));
                if (ambiguousSeen.length) break;
                const ranked = listed.map((it) => ({ key: it.key, s: nameSim(it.name) })).filter((x) => x.s >= 0.5).sort((x, y) => y.s - x.s);
                const keys = [...new Set([entityKeys(g.text)[0], ...ranked.map((x) => x.key)].filter((k) => k && !tried.has(k)))].slice(0, 3);
                for (const key of keys) {
                    tried.add(key);
                    const eu = entityPricesUrl(key, gq);
                    const p2 = parseGooglePage((await gget(eu)).text);
                    if (KNOWN_HOTEL.test(p2.status) && matches(p2)) { p = p2; url = eu; entityOk = true; entityCache.set(hotelKey, key); break; }
                    if (!entityOk && p2.status !== 'ok' && KNOWN_HOTEL.test(p2.status)) p = p2;
                }
                if (entityOk || ambiguousSeen.length) break;
            }
            const foundKey = entityOk ? entityCache.get(hotelKey) || (g ? entityKeys(g.text)[0] : null) : null;
            if (foundKey) ({ p, url } = await otherCountries(foundKey, gq, p, url, sum));
            if (entityOk && p.entityName) hotelName = isUrl && !nameHint ? p.entityName : hotelName;
            const datesOk = !p.dates || (p.dates[0] === checkIn && p.dates[1] === checkOut);
            sum.googleEntityName = p.entityName; sum.address = entityOk ? p.address : null; sum.website = sum.website || (entityOk ? p.website : null); sum.googleEntityKey = entityCache.get(hotelKey) || null;
            if (!entityOk) sum.matchConfidence = null;
            if (!entityOk && ambiguousSeen.length) {
                sum.googleStatus = 'ambiguous_name'; sum.googleEntityName = null;
                out.push(makeError({ hotelKey, input: inputStr, checkIn, code: 'ambiguous_hotel_name', message: `"${inputStr}" can mean several hotels. Add the full name and city, for example: ${[...options].slice(0, 5).join(' / ') || ambiguousSeen[0]}` }));
            } else if (p.status !== 'ok') sum.googleStatus = p.status;
            else if (!datesOk) sum.googleStatus = 'date_mismatch';
            else if (!entityOk) sum.googleStatus = 'hotel_mismatch';
            else {
                const off = p.offers.filter((o) => o.official);
                const ota = p.offers.filter((o) => !o.official);
                sum.googleStatus = off.length ? 'ok' : 'no_official_price';
                sum.googleCurrency = currency;
                if (ota.length) { const m = ota.reduce((a, b) => (a.stayTotalInclTax <= b.stayTotalInclTax ? a : b)); sum.otaMin = m.stayTotalInclTax; sum.otaMinProvider = m.provider; }
                if (includeAllOffers) pushOtaRows(out, ota, { ...base, hotelName: p.entityName || hotelName }, url);
                if (off.length) {
                    const o = off.reduce((a, b) => (a.stayTotalInclTax <= b.stayTotalInclTax ? a : b));
                    sum.googleOfficial = o.stayTotalInclTax; sum.googleOfficialProvider = o.provider; hotelName = hotelName || o.provider;
                    out.push(makeRate({ ...base, hotelName: p.entityName || hotelName, source: 'google_official', engine: 'google', provider: o.provider, roomName: null,
                        priceBeforeTax: o.nightlyBase != null ? o.nightlyBase * nights : null, taxesAndFees: o.nightlyBase != null ? o.stayTotalInclTax - o.nightlyBase * nights : null,
                        priceTotalInclTax: o.stayTotalInclTax, pricePerNightInclTax: o.nightlyInclTax, refundable: o.freeCancellation ? true : null, currencyReturned: currency, bookingUrl: p.officialUrl || p.website || url, sourceUrl: url }));
                }
            }
        } catch (e) {
            sum.googleStatus = e instanceof BlockedError ? 'blocked' : 'error';
            out.push(makeError({ hotelKey, input: inputStr, checkIn, code: e instanceof BlockedError ? 'google_blocked' : 'google_error', message: e.message }));
        }
    } else if (wantGoogle) sum.googleStatus = 'no_hotel_name';

    sum.hotelName = hotelName;
    sum.chain = chainOf(sum.googleEntityName || hotelName);
    if (readAgain(raw, sum, out)) return;
    const finish = async () => {
        // parity (same basis + currency only)
        const officialIncl = sum.lowestDirectBasis === 'inclTax' && sum.lowestDirectCurrency === currency ? sum.lowestDirect : sum.googleOfficial;
        if (officialIncl != null && sum.otaMin != null) sum.parityDiff = officialIncl - sum.otaMin;
        else sum.parityNote = 'needs official and OTA price in same currency incl. tax';
        // 3) Charge + deliver: 1 event per hotel-stay with ≥1 priced rate; dedupe across retries/resurrects
        await deliver(sum, out, `${hotelKey}|${checkIn}|${nights}|${adults}|${childrenAges.join('-')}`);
    };
    // No official price anywhere, but the address carries the chain's own hotel code: ask the chain API (batched later)
    const drChain = dr && !childrenAges.length && sum.googleOfficial == null && sum.lowestDirect == null && !NOT_ON_SALE.test(sum.googleStatus)
        ? Object.keys(DR_CHAINS).find((c) => chainCodeFromUrl(c, sum.website)) : null;
    if (drChain) { sum.chain = drChain; sum.googleEntityName = sum.googleEntityName || hotelName; deferred.push({ sum, out, base, finish }); return; }
    await finish();
}

// Page not readable, or without any price block: read it once more after the others, a fresh page often has it. A blocked page is asked once more too, at the end and after the pause, never more (Ahmed's OK, 23 Dec 2026).
let secondLook = new Set(); let isSecondLook = false;
function readAgain(item, sum, out) {
    if (isSecondLook || halted() || gstats.tripped || deadline.closing() || out.some((r) => r.rowType === 'rate') || !/^(error|no_prices|date_mismatch|consent|blocked)$/.test(sum.googleStatus)) return false;
    secondLook.add(item); return true;
}

// Lowest price anyone can book; the member-only price is reported apart.
function setLowestDirect(sum, rates) {
    const val = (r) => r.priceTotalInclTax ?? r.priceBeforeTax;
    const low = (xs) => (xs.length ? xs.reduce((a, b) => (val(a) <= val(b) ? a : b)) : null);
    const priced = rates.filter((r) => val(r) > 0);
    const best = low(priced.filter((r) => !r.memberRate)); const mem = low(priced.filter((r) => r.memberRate));
    if (best) { sum.lowestDirect = val(best); sum.lowestDirectCurrency = best.currencyReturned; sum.lowestDirectBasis = best.priceTotalInclTax != null ? 'inclTax' : 'beforeTax'; }
    if (mem) { sum.lowestMember = val(mem); sum.lowestDirectCurrency = sum.lowestDirectCurrency || mem.currencyReturned; }
}

// One event per hotel-stay with a price. Returns false when the user's budget is used up: then the priced rows are not delivered.
async function chargeStay(key) {
    if (charged[key]) return true;
    if (stopAll) return false;
    let res; try { res = await Actor.charge({ eventName: 'hotel-stay' }); } catch (e) { log.warning(`charge failed, row delivered free: ${e.message}`); return 'free'; }
    if (res?.eventChargeLimitReached) { stopAll = true; log.info('Charge limit reached, stopping.'); if (!res.chargedCount) return false; }
    charged[key] = true; await saveState();
    return true;
}
async function deliver(...args) {
    const p = deliverNow(...args); delivering.add(p);
    try { await p; } finally { delivering.delete(p); }
}
async function deliverNow(sum, out, chargeKey) {
    const priced = out.some((r) => r.rowType === 'rate' && (r.priceTotalInclTax ?? r.priceBeforeTax) > 0);
    const paid = priced ? await chargeStay(chargeKey) : false;
    if (priced && !paid) return;
    sum.charged = paid === true; gstats.stays++; if (priced) gstats.priced++;
    await push([...out, makeSummary(sum)]);
    done.add(`${sum.hotelKey}|${sum.checkIn}`);
}

function pushOtaRows(out, ota, base, url) {
    for (const o of ota) {
        if (!(o.stayTotalInclTax > 0)) continue;
        out.push(makeRate({ ...base, source: 'google_ota', engine: 'google', provider: o.provider,
            priceBeforeTax: o.nightlyBase != null ? o.nightlyBase * nights : null, taxesAndFees: o.nightlyBase != null ? o.stayTotalInclTax - o.nightlyBase * nights : null,
            priceTotalInclTax: o.stayTotalInclTax, pricePerNightInclTax: o.nightlyInclTax, refundable: o.freeCancellation ? true : null, currencyReturned: currency, bookingUrl: url, sourceUrl: url }));
    }
}

// ---- Chain mode: chain(s) × location(s) → all chain hotels on Google → brand.com ("Official Site") price per hotel
const chainName = Object.fromEntries(CHAINS.map((c) => [c.id, c.name]));
// Google shows no seller at all: the chain never had a room either (0 prices in 25 answers, Dec 2026), so the paid chain API is not asked
const NOT_ON_SALE = /^(no_rates_on_google|no_prices)$|_closed$/;
const gstats = { seen: 0, retries: 0, notRead: 0, req: 0, sorry: 0, skipped: 0, pauseUntil: 0, tripped: false, stays: done.size, priced: state.priced0 };
const MOBILE_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
// Apify's free plan has only 5 datacenter addresses
const ADDRESSES = Actor.isAtHome() && process.env.APIFY_USER_IS_PAYING === '0' ? 5 : 20;
const blockWatch = createBlockWatch();
const addresses = createAddressPool(ADDRESSES);
const PAUSE_SCALE = Actor.isAtHome() ? 1 : Number(process.env.TEST_PAUSE_SCALE || 1);
async function gget(url, { mobile = false } = {}) {
    if (blockWatch.tripped) { gstats.tripped = true; throw new BlockedError('Google blocked too many requests in this run, so it was not asked for this hotel. Nothing was charged. Try again later.', 429); }
    // A pause can get longer while waiting; near the end of the run nothing waits any more
    for (let pause; (pause = Math.max(gstats.pauseUntil - Date.now(), http.hasProxy ? addresses.waitMs() : 0)) > 0;) {
        if (deadline.closing()) throw new BlockedError('Google blocked requests and the run time is almost over, so this hotel was not read. Nothing was charged. Try again later.', 429);
        await new Promise((r) => setTimeout(r, Math.min(pause, 5000)));
    }
    gstats.req++; let address = null;
    try {
        const r = await withRetry(() => http.request(url, { sessionId: (address = addresses.next())?.id, headers: { accept: 'text/html,application/xhtml+xml', ...(mobile ? { 'user-agent': MOBILE_UA } : {}) }, timeoutMs: 45000 }), { onRetry: (e) => { gstats.retries++; log.debug(`Google request, trying again: ${e.message}`); } });
        if (/\/sorry\/|unusual traffic from your computer/i.test(r.text.slice(0, 20000))) throw new BlockedError('google block page', 429);
        addresses.ok(address);
        if (blockWatch.ok()) http.faster();
        return r;
    } catch (e) {
        // A blocked page is not asked again now: everything waits, longer each time, and the rest of the run asks more slowly
        if (e instanceof BlockedError) {
            gstats.sorry++; const known = address?.good > 0; addresses.rest(address); const wait = blockWatch.blocked(known) * PAUSE_SCALE; gstats.pauseUntil = Math.max(gstats.pauseUntil, Date.now() + wait); if (known) http.slower();
            log.info(`Google blocked a request (${gstats.sorry} of ${gstats.req}): ${known ? `address worked ${address.good} times before` : 'address was blocked already'}, ${addresses.left()} of ${ADDRESSES} in use, waiting ${Math.round(wait / 1000)} s`);
        }
        throw e;
    }
}
async function enumerateChainHotels(chainList, locs) {
    const found = new Map(); enumState.found = found; const jobs = []; const points = new Map(); const far = (loc, geo) => { const a = areas.get(loc); return a && geo ? distanceKm(a.center, geo) > a.radiusKm : false; };
    for (const c of chainList) for (const loc of locs) for (const q of chainQueries(c, loc, brandsPerChain)) jobs.push({ c, loc, q });
    // Generic city lists catch chain hotels that brand searches miss (e.g. single-property luxury brands)
    const wanted = new Set(chainList.map((c) => c.id)); enumState.wanted = wanted;
    for (const loc of locs) for (const g of ['luxury hotels in', '5 star hotels in', '4 star hotels in', 'hotels in']) jobs.push({ c: null, loc, q: `${g} ${loc}` });
    const { perCL } = enumState; let j = 0; const more = []; const failed = []; const broken = new Set(); const FULL_PAGE = 12;
    const runJobs = (list) => { j = 0; const jobs = list; return Promise.all(Array.from({ length: Math.min(maxConcurrency, jobs.length) }, async () => {
        while (j < jobs.length && !halted() && !gstats.tripped && !deadline.closing()) {
            const job = jobs[j++]; const { c, loc, q, area } = job;
            if (j % 50 === 0) log.info(`chain mode: searched ${j}/${jobs.length}, hotels so far ${found.size}`);
            const k = c ? `${c.id}|${loc}` : null;
            if (k && (perCL.get(k) || 0) >= maxHotelsPerChainLocation) { enumState.full.add(k); continue; }
            try {
                const g = await gget(googleUrl({ query: q, checkIn, checkOut, adults, currency, gl: googleCountry }));
                const geos = new Map(geoList(g.text).map((x) => [x.name, x.geo]));
                if (!c) points.set(loc, [...(points.get(loc) || []), ...geos.values()]);
                const hits = listFromSearch(g.text);
                // A page full of this brand means there are more of them than one page shows: search the parts of the city too
                if (c && !area && hits.filter((h) => c.re.test(h.name) && !far(loc, geos.get(h.name))).length >= FULL_PAGE) for (const x of ['north', 'south', 'east', 'west', 'airport']) more.push({ c, loc, q: `${q} ${x}`, area: true });
                for (const h of hits) {
                    if (found.has(h.key)) continue;
                    if (far(loc, geos.get(h.name))) { gstats.skipped++; log.info(`skip, outside ${loc}: ${h.name}`); continue; }
                    const cid = c && c.re.test(h.name) ? c.id : chainOf(h.name); // name must carry one of the chain's brands
                    if (!cid || !wanted.has(cid)) continue;
                    const kk = `${cid}|${loc}`;
                    if ((perCL.get(kk) || 0) >= maxHotelsPerChainLocation) { enumState.full.add(kk); continue; }
                    found.set(h.key, { ...h, geo: geos.get(h.name) || null, chain: cid, location: loc }); perCL.set(kk, (perCL.get(kk) || 0) + 1);
                }
            } catch (e) {
                log.warning(`search "${q}": ${e.message}`);
                if (!job.again) failed.push({ ...job, again: true }); // read again at the end
                else if (c && !area) broken.add(`${c.id}|${loc}`);
            }
        }
    })); };
    const runAll = async (list) => { await runJobs(list); if (failed.length) await runJobs(failed.splice(0)); };
    // City lists first: they give the centre and size of the place, so far-away hotels of the brand are dropped in the brand searches
    await runAll(jobs.filter((x) => !x.c));
    for (const [loc, pts] of points) { const a = placeArea(pts); if (a && maxDistanceKm > 0) a.radiusKm = maxDistanceKm; if (a) { areas.set(loc, a); log.info(`chain mode: ${loc} centre ${a.center.map((x) => x.toFixed(3)).join(',')} radius ${a.radiusKm} km`); } }
    await runAll(jobs.filter((x) => x.c));
    if (more.length) { const n = found.size; await runAll(more); log.info(`chain mode: ${more.length} more searches by part of the city, ${found.size - n} more hotels`); }
    for (const [key, h] of found) if (far(h.location, h.geo)) { found.delete(key); gstats.skipped++; log.info(`skip, outside ${h.location}: ${h.name}`); }
    log.info(`chain mode: ${found.size} hotels found (${[...perCL].map(([k, n]) => `${k}=${n}`).join(', ')})`);
    if (halted()) return [...found.values()];
    if (deadline.closing()) await push(makeError({ hotelKey: 'search', input: locs.join(', '), checkIn, code: 'time_limit', message: 'The run time limit came before all searches were done, so the hotel list is not complete. Raise the timeout or ask for fewer cities or chains per run.' }));
    else if (gstats.tripped) await push(makeError({ hotelKey: 'search', input: locs.join(', '), checkIn, code: 'google_blocked', message: 'Google blocked too many searches, so the hotel list is not complete. Nothing was charged for missing hotels. Try again later.' }));
    else for (const c of chainList) for (const loc of locs) if (!perCL.get(`${c.id}|${loc}`)) {
        const bad = broken.has(`${c.id}|${loc}`);
        await push(makeError({ hotelKey: `${c.id}|${loc}`.toLowerCase(), input: `${c.name} @ ${loc}`, checkIn, code: bad ? 'search_failed' : 'chain_not_found_on_google', message: bad ? `The search for ${c.name} hotels in "${loc}" did not work. Try again later.` : `No ${c.name} hotels found on Google for "${loc}"` }));
    }
    return [...found.values()];
}

const enumState = { found: null, wanted: new Set(), perCL: new Map(), full: new Set() }; // shared by the search and the hotel pages
// Google lists change between searches, so one search can miss a hotel. Hotel pages link to hotels around them: add those of the wanted chains.
function addNearby(h, nearby) {
    if (!h.location || !enumState.found) return;
    for (const n of nearby || []) {
        const cid = chainOf(n.name); const kk = `${cid}|${h.location}`;
        if (!cid || !enumState.wanted.has(cid) || enumState.found.has(n.key)) continue;
        if ((enumState.perCL.get(kk) || 0) >= maxHotelsPerChainLocation) { enumState.full.add(kk); continue; }
        const x = { ...n, geo: null, chain: cid, location: h.location, viaNearby: true };
        enumState.found.set(n.key, x); enumState.perCL.set(kk, (enumState.perCL.get(kk) || 0) + 1);
        chainHotels?.push(x); // the pool that reads the hotels is still running and picks it up
        log.info(`found next to ${h.name}: ${n.name}`);
    }
}
const areas = new Map(); // location → centre + radius
async function processChainHotel(h) {
    const hotelKey = `google:${h.key}`;
    const base = { hotelKey, checkIn, checkOut, nights, adults, children: 0, currencyRequested: currency, chain: h.chain };
    const sum = { hotelKey, input: h.input || `${chainName[h.chain]} @ ${h.location}`, hotelName: h.name, chain: h.chain, chainName: chainName[h.chain], location: h.location, googleEntityKey: h.key,
        checkIn, checkOut, adults, children: 0, directStatus: 'not_attempted', googleStatus: 'not_attempted', parityNote: null };
    const out = [];
    try {
        let url = entityPricesUrl(h.key, { checkIn, checkOut, adults, currency, gl: googleCountry });
        let p = parseGooglePage((await gget(url, { mobile: googleDevice === 'mobile' })).text);
        ({ p, url } = await otherCountries(h.key, { checkIn, checkOut, adults, currency }, p, url, sum));
        sum.googleEntityName = p.entityName || h.name; sum.website = p.website;
        sum.address = p.address || null;
        // Chain mode: Google city searches also list far-away hotels of the brand and brand/sales pages. Skip those.
        if (h.location && !h.input) {
            const nm = sum.googleEntityName || '';
            const area = areas.get(h.location); const km = area && p.geo ? distanceKm(area.center, p.geo) : null;
            if (km != null && km > area.radiusKm) { gstats.skipped++; log.info(`skip, ${Math.round(km)} km from ${h.location}: ${nm}`); return; }
            sum.distanceKm = km;
            let proof = chainProof(h.chain, nm, p.website);
            // The name fits one chain but the website is another's ("DoubleTree by Hilton Fairfield"): the website decides
            const site = proof ? null : chainOfSite(p.website);
            if (site && enumState.wanted.has(site) && (proof = chainProof(site, nm, p.website))) { h.chain = site; sum.chain = site; sum.chainName = chainName[site]; }
            if (!proof) { gstats.skipped++; log.info(`skip, not a ${chainName[h.chain]} hotel: ${nm} (${p.website || 'no website'})`); return; }
            sum.chainVerifiedBy = proof;
            addNearby(h, p.nearby);
        }
        if (!h.chain) { sum.chain = chainOf(sum.googleEntityName); sum.chainName = chainName[sum.chain] || null; sum.hotelName = sum.googleEntityName; }
        const datesOk = !p.dates || (p.dates[0] === checkIn && p.dates[1] === checkOut);
        if (p.status !== 'ok') sum.googleStatus = p.status;
        else if (!datesOk) sum.googleStatus = 'date_mismatch';
        else {
            const off = p.offers.filter((o) => o.official); const ota = p.offers.filter((o) => !o.official);
            sum.googleStatus = off.length ? 'ok' : 'no_official_price'; sum.googleCurrency = currency;
            if (ota.length) { const m = ota.reduce((a, b) => (a.stayTotalInclTax <= b.stayTotalInclTax ? a : b)); sum.otaMin = m.stayTotalInclTax; sum.otaMinProvider = m.provider; }
            if (includeAllOffers) pushOtaRows(out, ota, { ...base, hotelName: sum.googleEntityName }, url);
            if (off.length) {
                const o = off.reduce((a, b) => (a.stayTotalInclTax <= b.stayTotalInclTax ? a : b));
                sum.googleOfficial = o.stayTotalInclTax; sum.googleOfficialProvider = o.provider;
                out.push(makeRate({ ...base, hotelName: sum.googleEntityName, source: 'google_official', engine: 'google', provider: o.provider,
                    priceBeforeTax: o.nightlyBase != null ? o.nightlyBase * nights : null, taxesAndFees: o.nightlyBase != null ? o.stayTotalInclTax - o.nightlyBase * nights : null,
                    priceTotalInclTax: o.stayTotalInclTax, pricePerNightInclTax: o.nightlyInclTax, refundable: o.freeCancellation ? true : null, currencyReturned: currency, bookingUrl: p.officialUrl || p.website || url, sourceUrl: url }));
            }
        }
    } catch (e) {
        sum.googleStatus = e instanceof BlockedError ? 'blocked' : 'error';
        out.push(makeError({ hotelKey, input: sum.input, checkIn, code: e instanceof BlockedError ? 'google_blocked' : 'google_error', message: e.message }));
    }
    if (readAgain(h, sum, out)) return;
    // Own booking engine for chains we support directly (Rotana) when Google has no brand.com price
    const own = sum.googleOfficial == null && sum.website ? targetFromUrl(sum.website) : null;
    if (own && SUPPORTED[own.engine]) {
        try {
            const res = await SUPPORTED[own.engine].fetchRates(own, { checkIn, checkOut, nights, adults, childrenAges: [] }, { http, httpDirect, currency });
            sum.engine = own.engine; sum.engineId = own.code; sum.directStatus = res.status;
            let fx = null;
            if (res.currency && res.currency.toUpperCase() !== currency.toUpperCase() && res.rows.length) fx = await fxRate(res.currency, currency).catch(() => null);
            for (const r of res.rows) {
                const row = makeRate({ ...base, ...r, hotelName: sum.googleEntityName, source: 'direct', engine: own.engine, provider: 'official_booking_engine', currencyReturned: res.currency, bookingUrl: res.bookingUrl,
                    pricePerNightInclTax: r.priceTotalInclTax != null ? r.priceTotalInclTax / nights : null });
                out.push(fx ? applyFx(row, fx, currency) : row);
            }
            setLowestDirect(sum, out.filter((r) => r.source === 'direct'));
        } catch (e) { sum.directStatus = e instanceof BlockedError ? 'blocked' : 'error'; }
    }
    // Hybrid: no brand.com price on Google -> brand-direct rate from the chain-rate API (batched later per chain+location)
    if (dr && sum.googleOfficial == null && DR_CHAINS[sum.chain] && sum.googleStatus !== 'blocked' && !NOT_ON_SALE.test(sum.googleStatus) && chainCodeFromUrl(sum.chain, sum.website)) { deferred.push({ h, sum, out, base }); return; }
    await finalizeChainHotel(sum, out);
}

async function finalizeChainHotel(sum, out) {
    const { hotelKey } = sum;
    if (sum.googleOfficial != null && sum.otaMin != null) sum.parityDiff = sum.googleOfficial - sum.otaMin;
    else sum.parityNote = 'needs official and OTA price in same currency incl. tax';
    await deliver(sum, out, `${hotelKey}|${checkIn}|${nights}|${adults}|`);
}

// Chain-rate API fill for Google misses: comp sets of up to 25 hotels, asked by the hotel code in the web address.
const dr = useChainApi && process.env.DIRECTRATE_API_KEY ? createDirectrate(process.env.DIRECTRATE_API_KEY, { log }) : null;
if (useChainApi && !dr) log.debug('chain API: not configured, Google only');
let deferred = [];
const creditCap = Math.min(Number(chainApiMaxCredits) || 0, 25); // per run
async function drFill() {
    const items = deferred; deferred = [];
    const groups = new Map();
    for (const it of items) {
        const drc = DR_CHAINS[it.sum.chain]; it.code = chainCodeFromUrl(it.sum.chain, it.sum.website);
        groups.set(drc, [...(groups.get(drc) || []), it]);
    }
    // Out of credits is not the hotel's fault: skip quietly (the usage call is free)
    const left = await dr.usage().then((r) => r.json?.credits_remaining ?? null).catch(() => null);
    if (left != null && left < 1) { log.info('chain API: no credits left, Google prices only'); groups.clear(); }
    if (deadline.closing() || leaving) groups.clear();
    for (const [drc, arr] of groups) {
        for (let i = 0; i < arr.length; i += 25) {
            const batch = arr.slice(i, i + 25);
            if (dr.credits >= creditCap) { log.warning(`chain API: limit of ${creditCap} credits per run reached`); break; }
            if (dr.dead || deadline.closing()) break;
            try {
                // one bad code makes the chain's site refuse the whole batch: split it until the bad one is alone
                const ask = async (codes) => {
                    try { return (await dr.compset({ chain: drc, codes, checkIn, nights, adults })).json?.hotels || []; } catch (e) {
                        log.warning(e.message);
                        if (codes.length < 2 || !(e.status >= 500) || dr.dead || dr.credits >= creditCap) return codes.map((code) => ({ code, status: 'error' }));
                        const mid = Math.ceil(codes.length / 2); return [...await ask(codes.slice(0, mid)), ...await ask(codes.slice(mid))];
                    }
                };
                const byCode = new Map((await ask([...new Set(batch.map((b) => b.code))])).map((x) => [x.code, x]));
                for (const it of batch) {
                    const x = byCode.get(it.code); let lo = x?.lowest || {};
                    // comp set gave only the member rate: one cheap shop for the public rate
                    if (x && lo.bar == null && lo.member != null && DR_SHOP_CREDITS[drc] === 1 && dr.credits < creditCap) {
                        try { const sh = await dr.shop({ chain: drc, code: it.code, checkIn, nights, adults }); if (sh.json?.lowest?.bar != null) lo = { ...lo, ...sh.json.lowest }; } catch (e) { log.debug(e.message); }
                    }
                    const { member, base: perNightBase, total: perNight } = perNightRate(drc, lo, x?.currency);
                    if (!x || x.status !== 'available' || !(perNight || perNightBase)) { it.sum.chainApiStatus = x?.status || 'not_found'; continue; }
                    it.sum.chainApiStatus = 'ok';
                    let row = makeRate({ ...it.base, hotelName: it.sum.googleEntityName, source: 'chain_api', engine: 'directrate', provider: `${chainName[it.sum.chain]} (brand-direct)`,
                        ratePlan: member ? 'lowest member rate' : 'lowest public rate', memberRate: member, priceBeforeTax: perNightBase != null ? perNightBase * nights : null,
                        taxesAndFees: perNightBase != null && perNight != null ? (perNight - perNightBase) * nights : null,
                        priceTotalInclTax: perNight != null ? perNight * nights : null, pricePerNightInclTax: perNight, currencyReturned: x.currency || null });
                    if (row.currencyReturned && row.currencyReturned.toUpperCase() !== currency.toUpperCase()) {
                        const fx = await fxRate(row.currencyReturned, currency).catch(() => null); if (fx) row = applyFx(row, fx, currency);
                    }
                    it.out.push(row); it.sum.chainApiOfficial = row.priceTotalInclTax ?? row.priceBeforeTax; it.sum.chainApiBasis = row.priceTotalInclTax != null ? 'inclTax' : 'beforeTax'; it.sum.chainApiCurrency = row.currencyReturned;
                }
            } catch (e) { log.warning(e.message); for (const it of batch) it.sum.chainApiStatus = 'error'; }
        }
    }
    if (dr.dead) log.warning(`chain API: left out for the rest of the run (${dr.dead}), Google prices only`);
    for (const it of items) {
        it.sum.chainApiStatus = it.sum.chainApiStatus || 'skipped';
        try { await (it.finish ? it.finish() : finalizeChainHotel(it.sum, it.out)); } catch (e) { log.exception(e, `not delivered: ${it.sum.hotelKey}`); }
    }
    log.info(`chain API: ${items.length} Google misses, credits used so far ${dr.credits}`);
}

async function drTrackUsage() {
    // Track the chain-API quota in a named store so the owner can be reminded before it runs out
    try {
        const u = (await dr.usage()).json || {};
        const st = await Actor.openKeyValueStore('directrate-usage');
        await st.setValue('LATEST', { at: new Date().toISOString(), plan: u.plan, used: u.credits_used, limit: u.credits_limit, remaining: u.credits_remaining, resetsOn: u.resets_on, runCredits: dr.credits });
        if (u.credits_remaining != null && u.credits_remaining < 50) log.warning(`chain API credits low: ${u.credits_remaining} left (plan ${u.plan}, resets ${u.resets_on})`);
    } catch (e) { log.warning(`chain API usage: ${e.message}`); }
}

// Time is up: say so for every hotel that was not read, never end silently.
async function notRead(items) {
    gstats.notRead += items.length;
    await push(items.map((h) => {
        const input = typeof h === 'string' ? h : (h.name || h.input || h.url || h.key);
        return makeError({ hotelKey: h.key ? `google:${h.key}` : String(input).toLowerCase(), input, checkIn, code: 'time_limit', message: 'The run time limit came before this hotel was read. Nothing was charged for it. Raise the timeout or ask for fewer hotels or dates per run.' });
    }));
}
const itemKey = (h) => stayKey(h?.key ? `google:${h.key}` : null);
async function runPool(items, fn) {
    // `items` can grow while it is read (hotels found next to others)
    const work = async (list, from = 0) => {
        let i = from;
        await Promise.all(Array.from({ length: Math.min(maxConcurrency, list.length - from) }, async () => {
            while (i < list.length && !halted() && !deadline.closing()) {
                const h = list[i++];
                if (done.has(itemKey(h))) continue;
                try { await fn(h); } catch (e) {
                    log.exception(e, `item failed: ${JSON.stringify(h)}`);
                    await push(makeError({ hotelKey: String(h.key || h), input: String(h.name || h), checkIn, code: 'error', message: e.message })).catch(() => {});
                }
                gstats.seen++;
            }
        }));
        return i;
    };
    let next = await work(items);
    const again = [...secondLook]; secondLook = new Set(); let readTwice = 0;
    if (again.length && !halted()) {
        log.info(`${again.length} pages came without prices or did not load: reading them once more`);
        isSecondLook = true;
        try { readTwice = await work(again); } finally { isSecondLook = false; }
        next = await work(items, next);
        const late = [...secondLook]; secondLook = new Set();
        if (late.length) { isSecondLook = true; try { readTwice += await work(late); again.push(...late); } finally { isSecondLook = false; } }
    }
    const left = [...items.slice(next), ...again.slice(readTwice)].filter((h) => !done.has(itemKey(h)));
    if (left.length && !halted() && deadline.closing()) await notRead(left);
}

const seenInput = new Set();
const list = hotels.filter(Boolean).filter((x) => { const k = JSON.stringify(typeof x === 'string' ? x.trim().toLowerCase() : x); if (k === '""' || seenInput.has(k)) return false; seenInput.add(k); return true; });
const locs = locations.map((x) => String(x).trim()).filter(Boolean);
const wantChains = chains.filter(Boolean).length > 0 || locs.length > 0;
if (!list.length && !wantChains) await badInput('give "hotels", or "chains" with "locations".');
if (wantChains && !locs.length) await badInput('chain mode needs "locations", for example ["Dubai", "Riyadh"].');
let chainList = [];
try { chainList = wantChains ? resolveChains(chains) : []; } catch (e) { await badInput(e.message); }
log.info(`hotels=${list.length} chains=${chainList.map((c) => c.id).join(',') || '-'} locations=${locs.join('|') || '-'} stay=${checkIn}..${checkOut} adults=${adults} children=${childrenAges.length} google=${includeGoogle}/${googleMode} proxy=${http.hasProxy}`);
// Google entity keys / Google Hotels entity URLs in "hotels" go straight to the hotel's Prices page (stable for monitoring)
const entityOf = (x) => { const m = String(typeof x === 'string' ? x : x.url || '').trim().match(/^google:(Ch[\w-]{8,})$|\/travel\/hotels\/entity\/(Ch[\w-]{8,})/); return m ? (m[1] || m[2]) : null; };
const entityItems = list.filter((x) => entityOf(x)).map((x) => ({ key: entityOf(x), name: null, chain: null, location: null, input: String(typeof x === 'string' ? x : x.url) }));
const plainList = list.filter((x) => !entityOf(x));
let chainHotels = null;
log.info(`dates=${DATES.length} (${DATES[0]}..${DATES[DATES.length - 1]}), nights=${nights}`);

// Last line of the run, also used when the time is almost up
const ending = () => `${gstats.priced} of ${gstats.stays} hotel-stays priced${gstats.notRead ? `; ${gstats.notRead} not read because of the run time limit, raise the timeout for more` : ''}${gstats.tripped ? '; stopped early because Google blocked too many requests' : (gstats.sorry ? `; ${gstats.sorry} Google requests blocked` : '')}${stopAll ? '; charge limit reached' : ''}${enumState.full.size ? `; hotel list cut at maxHotelsPerChainLocation=${maxHotelsPerChainLocation} for ${[...enumState.full].join(', ')}` : ''}`;
if (deadline.hardStopInMs) setTimeout(async () => {
    log.warning('The run time limit is almost reached: ending now with what was read.');
    await saveState(); await Actor.exit(`${ending()}; the run time limit was reached, raise the timeout for more`);
}, deadline.hardStopInMs).unref();
setInterval(() => { if (!halted() && (gstats.seen || enumState.found)) Actor.setStatusMessage(gstats.seen ? `${gstats.stays} hotel-stays read, ${gstats.priced} priced so far` : `Searching: ${enumState.found?.size || 0} hotels found so far`).catch(() => {}); }, 30000).unref();
// A bug in one place must not throw away the hotels already read
process.on('unhandledRejection', (e) => log.exception(e instanceof Error ? e : new Error(String(e)), 'unexpected error, the run goes on'));

const share = createShare({ openStore: () => Actor.openKeyValueStore(storeName(Actor.getEnv().actorId)), runId: Actor.getEnv().actorRunId || process.pid, onCount: (n) => http.share(n), log });
if (http.hasProxy || process.env.TEST_SHARE) await share.start();
for (const d of DATES) {
    if (halted()) break;
    setDate(d);
    try {
        if (plainList.length) await runPool(plainList, processHotel);
        if (entityItems.length) await runPool(entityItems, processChainHotel);
        if (wantChains && !halted()) {
            const before = chainHotels || !state.listed ? null : await saved('HOTELS');
            if (before) { // list saved before a restart
                chainHotels = before.hotels;
                enumState.found = new Map(chainHotels.map((h) => [h.key, h])); enumState.wanted = new Set(chainList.map((c) => c.id));
                for (const h of chainHotels) { const k = `${h.chain}|${h.location}`; enumState.perCL.set(k, (enumState.perCL.get(k) || 0) + 1); }
                for (const [k, v] of before.areas || []) areas.set(k, v);
            }
            if (!chainHotels) {
                if (childrenAges.length) log.warning('Chain mode uses Google prices: adults only, children ignored.');
                chainHotels = await enumerateChainHotels(chainList, locs);
                if (halted()) break; // half a list is not worth saving
                await withRetry(() => Actor.setValue('HOTELS', { hotels: chainHotels, areas: [...areas] }), { retryIf: () => true }); state.listed = true; await saveState();
                log.info(`estimated Google requests: ≈${chainHotels.length * DATES.length} hotel pages for ${DATES.length} date(s)`);
            }
            await runPool(chainHotels, processChainHotel);
        }
        if (dr && deferred.length && !leaving) await drFill();
    } catch (e) {
        log.exception(e, `unexpected error on ${d}, the run goes on`);
        await push(makeError({ hotelKey: 'run', input: d, checkIn: d, code: 'error', message: `Not every hotel was read for this date: ${e.message}` })).catch(() => {});
    }
}
await saveState(); if (!leaving) await share.stop();
if (leaving) { log.info('Waiting for the move to the other server.'); await new Promise((r) => setTimeout(r, Actor.isAtHome() ? 15000 : 10)); await Actor.reboot(); if (Actor.isAtHome()) await new Promise((r) => setTimeout(r, 300000)); }
if (dr && input.trackChainApiUsage) await drTrackUsage(); // owner-only: writes a named store in the running account
log.info(`google requests=${gstats.req} blocked=${gstats.sorry} retried=${gstats.retries} skipped_outside_location=${gstats.skipped || 0}`);
await Actor.exit(ending());
