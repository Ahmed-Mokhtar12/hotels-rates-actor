// Hotels Direct Rates (DigitLab). Direct booking-engine price (Cloudbeds, SiteMinder) + Google Hotels official-site price.
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { Actor, log } from 'apify';
import { createHttp, BlockedError } from './http.js';
import { createBrowser } from './browser.js';
import { makeRate, makeSummary, makeError, rowPrice } from './schema.js';
import { detect, targetFromUrl, SUPPORTED, nameFromUrl } from './detect.js';
import { googleUrl, parseGooglePage, entityPricesUrl, geoList, wrongSymbol, OTA_HOST } from './google.js';
import { anotherHotel, chainProof, chainOfSite, similar, distanceKm, placeArea, dateProblem, countryCode } from './match.js';
import { currencyOf } from './currency.js';
import { createResolver, isHotelPage, accorPage } from './resolve.js';
import { googleStay, pageProblem, setLowestDirect, setGap } from './stay.js';
import { checkFields, readAges, readDate, planStays } from './input.js';
import { isOwnerActor, runOwnerTool, recordUsage } from './owner.js';
import { servicePolicy, stayEvent, groupChains, bookingPolicy, STAY, BOOKING_STAY, CHAIN_STAY, CHAIN_GROUP, PUBLIC_RATE } from './paid.js';
import { fxRate, applyFx } from './fx.js';
import { createDirectrate, chainCodeFromUrl, perNightRate, DR_CHAINS, DR_MEMBER_ONLY, DR_SHOP_CREDITS, DR_UNPROVEN, NOT_SOLD, compsetCredits } from './directrate.js';
import { createBookingApi, enoughLeft, readAnswer, priceMeaning, CALL_CREDITS } from './booking-api.js';
import { withRetry, createDeadline, createBlockWatch, createAddressPool, askTwice, gated } from './reliability.js';
import { findPlace, listedHotels, listDate } from './hotel-list.js';
import { createShare, storeName } from './share.js';
import { resolveChains, chainOf, listFromSearch, chainQueries, CHAINS, CHAIN_IDS } from './chains.js';

await Actor.init();
const input = Object.fromEntries(Object.entries((await Actor.getInput()) || {}).filter(([, v]) => v != null)); // null = not given
const {
    hotels = [], chains = [], locations = [], maxHotelsPerChainLocation = 100, maxDistanceKm = null, brandsPerChain = 25, checkIn: checkIn0, checkInDates = [], dateFrom: dateFrom0, dateTo: dateTo0, maxDates = 60, includeAllOffers = false, includeRooms = false, nights: nights0 = 1, checkOut: checkOut0, stayMode, adults = 2, childrenAges: childrenAges0 = [], currency = 'USD',
    useGooglePrices = false, useHotelList = true, chainPublicRate = false, includeGoogle = true, googleMode = 'fallback', googleCountry: googleCountry0 = 'ae', googleCountryFallbacks = ['us', 'gb'], googleDevice = 'desktop', maxConcurrency = 8, useProxy = true, debugSaveHtml = false, useChainApi, chainApiMaxCredits, useIndependentApi, bookingApiMaxCredits,
} = input;
const googleCountry = /^[a-z]{2}$/i.test(String(googleCountry0).trim()) ? String(googleCountry0).trim().toLowerCase() : 'ae';
if (googleCountry !== String(googleCountry0).trim().toLowerCase()) log.warning(`googleCountry "${googleCountry0}" is not a two-letter country code, using "ae".`);

if (await runOwnerTool(input)) await Actor.exit();
// Wrong input ends the run with a clear message (nothing is charged).
async function badInput(message) { log.error(message); await Actor.fail(`Input problem: ${message}`); }
// A field that is not known would be ignored, and the price would be for another stay than the one asked for
const fields = checkFields(input);
if (fields.ignored.length) log.warning(`These input fields are not known and are ignored: ${fields.ignored.join(', ')}`);
if (fields.wrong.length) {
    const message = `Input field not known: ${fields.wrong.map((x) => `"${x.field}" (use ${x.use})`).join(', ')}. Nothing was read and nothing was charged.`;
    await Actor.pushData(makeError({ hotelKey: 'input', input: fields.wrong.map((x) => x.field).join(', '), code: 'unknown_field', message }));
    await Actor.exit(message);
}
const childrenAges = readAges(childrenAges0);
const saved = (key) => withRetry(() => Actor.getValue(key), { retryIf: () => true });
const state = { charged: {}, groups: {}, pins: {}, done: {}, saving: {}, ...((await saved('STATE')) || {}) };
const addDays = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
// The day the run started, kept over a restart: "+30d" and the default date do not move after midnight
state.today ||= new Date().toISOString().slice(0, 10);
const plan = planStays({ checkIn: checkIn0, checkOut: checkOut0, checkInDates, nights: nights0, stayMode, hasRange: !!(dateFrom0 || dateTo0) }, state.today);
if (plan.problem) await badInput(`${plan.problem}.`);
const { nights } = plan;
let DATES = plan.starts;
const dateTo = readDate(dateTo0, state.today); let dateFrom = readDate(dateFrom0, state.today);
if (/^\d{4}-\d{2}-\d{2}$/.test(dateFrom) && dateFrom < state.today && dateTo >= state.today) { log.warning(`The date range starts in the past (${dateFrom}): it is read from today, ${state.today}.`); dateFrom = state.today; }
if (dateFrom || dateTo) {
    const bad = dateProblem(dateFrom) || dateProblem(dateTo);
    if (bad) await badInput(`dateFrom / dateTo: ${bad}. Give both dates.`);
    if (dateFrom > dateTo) await badInput(`dateFrom (${dateFrom}) is after dateTo (${dateTo}).`);
    for (let d = dateFrom; d <= dateTo && DATES.length < 400; d = addDays(d, 1)) DATES.push(d);
}
const badDates = [...new Set(DATES)].map((d) => ({ d, problem: dateProblem(d, new Date(state.today)) })).filter((x) => x.problem);
const gone = badDates.filter((x) => /in the past$/.test(x.problem)).map((x) => x.d);
// A day that has gone by in a list of dates does not stop the others
if (badDates.length > gone.length || (gone.length && gone.length === new Set(DATES).size)) await badInput(`check-in date ${badDates.map((x) => x.problem).join('; ')}.`);
if (gone.length) {
    DATES = DATES.filter((d) => !gone.includes(d)); log.warning(`Check-in dates in the past are left out: ${gone.join(', ')}`);
    if (!state.started) await Actor.pushData(gone.map((d) => makeError({ hotelKey: 'input', input: d, checkIn: d, code: 'past_date', message: `"${d}" is in the past, so it was not read. Nothing was charged for it. A date like "+30d" moves with the day of the run.` })));
}
if (!DATES.length) { DATES = [addDays(state.today, 30)];
    log.warning(`No check-in date given: using ${DATES[0]} (30 days from today).`); }
DATES = [...new Set(DATES)].sort();
if (DATES.length > maxDates) { log.warning(`${DATES.length} check-in dates requested, capped to maxDates=${maxDates}`); DATES = DATES.slice(0, maxDates); }
// Everything that belongs to one check-in date. Hotels of several dates are read side by side, so each job carries its own day; code outside a job works on `mainDay`.
// brake: hotel pages read before the first price of any seller
const days = new Map(DATES.map((d) => [d, { checkIn: d, checkOut: addDays(d, nights), brake: { pages: new Set(), seller: false, on: false } }]));
let mainDay = days.get(DATES[0]);
const jobDay = new AsyncLocalStorage();
const day = () => jobDay.getStore() || mainDay;
const http = await createHttp({ useProxy, minDelayMs: Actor.isAtHome() ? 750 : (input.minGoogleDelayMs ?? 400) }); // at most 1.3 pages a second
// Some engines (Rotana) answer the Apify direct IP but challenge datacenter proxies: no proxy, slow pacing
const httpDirect = await createHttp({ useProxy: false, minDelayMs: Number(process.env.TEST_DIRECT_DELAY_MS) || 3000 });
// Four Seasons and SiteMinder only answer a browser
const browser = createBrowser({ maxPages: Number(process.env.APIFY_MEMORY_MBYTES) >= 2048 ? 3 : 2 }); // hotels of different sites side by side; visits to one site stay seconds apart
let stopAll = false;

// ---- Staying alive: the platform can move or restart a run at any moment, and every run has a time limit.
// Progress is saved, so a restarted run goes on where it stopped: no hotel twice, no second charge.
const { charged, pins } = state; // charged: hotel-stay -> input that paid for it; pins: input -> its Google hotel, the same for every date
const done = new Set(Object.keys(state.done)); // hotel-stays already in the dataset; state.done: hotel-stay -> 1 with a price, 0 without; state.saving: the same for rows on their way
let writing = Promise.resolve(); let queued = null; let hotelsWriting = Promise.resolve();
// One write at a time; calls that come while a write waits share it, and it carries their changes too
const saveState = () => (queued ||= (writing = writing.then(() => { queued = null; return Actor.setValue('STATE', state); }).catch((e) => log.warning(`state not saved: ${e.message}`))));
const stayKey = (hotelKey, d = day()) => `${hotelKey}|${d.checkIn}`;
const arrived = (stay) => { if (stay in state.saving) { state.done[stay] = state.saving[stay]; delete state.saving[stay]; done.add(stay); } };
const push = (rows) => withRetry(() => Actor.pushData(rows), { retryIf: () => true, onRetry: (e) => log.warning(`saving rows failed, trying again: ${e.message}`) });
const deadline = createDeadline(Actor.isAtHome() ? Actor.getEnv().timeoutAt : (process.env.TEST_TIMEOUT_MS ? Date.now() + Number(process.env.TEST_TIMEOUT_MS) : process.env.TEST_TIMEOUT_AT || null));
const delivering = new Set(); // hotels being charged and saved right now: they finish before the run leaves
const leave = async () => { await Promise.race([Promise.allSettled([...delivering]), new Promise((r) => setTimeout(r, 10000).unref())]); await Promise.all([saveState(), hotelsWriting]); };
let leaving = false; // the platform moves the run to another server: start nothing new, the restarted run goes on
Actor.on('migrating', () => { leaving = true; log.info('The platform moves this run to another server. Progress is saved.'); return leave(); });
Actor.on('aborting', () => { stopAll = true; return leave(); });
const halted = () => stopAll || leaving;
if (state.started) {
    // Only the hotels that were being saved when the run stopped are looked up in the dataset: did their rows arrive?
    for (let offset = 0; Object.keys(state.saving).length; offset += 1000) {
        const { items } = await withRetry(async () => (await Actor.openDataset()).getData({ offset, limit: 1000, desc: true, fields: ['rowType', 'hotelKey', 'checkIn'] }), { retryIf: () => true });
        for (const x of items) if (x.rowType === 'hotelSummary') arrived(`${x.hotelKey}|${x.checkIn}`);
        if (items.length < 1000) break;
    }
    state.saving = {};
    log.info(`Run continues after a restart: ${done.size} hotel-stays were already read.`);
}
state.started = true; await saveState();


// ---- Reading hotel pages
const symbols = new Set(); // currency asked for + symbol seen, for the log
const layout = { known: 0, unknown: new Set(), broken: false };
let unfinished = 0; let finished = 0; // pages asked again because Google sent them without results
async function readPage(url, options) {
    const { brake, checkIn } = day();
    let { text } = await gget(url, options); let p = parseGooglePage(text);
    // An unfinished page is a fault at Google, not a refusal: two more tries
    for (let n = 0; n < 2 && p.unfinished && !halted() && !deadline.closing(); n++) { unfinished++; ({ text } = await gget(url, options)); p = parseGooglePage(text); if (!p.unfinished) finished++; }
    const key = url.match(/\/entity\/([^/?]+)/)?.[1];
    if (key && isHotelPage(p)) {
        layout.known++; brake.pages.add(key);
        if (p.offers.length) brake.seller = true;
        // Nobody sells anything at 100 hotels: more pages would only cost the customer time and money
        if (!brake.on && !brake.seller && brake.pages.size >= 100) { brake.on = true; log.warning(`100 hotel pages read and no seller shows a price for ${checkIn}: the rest of this date is not read.`); }
    } else if (key && /^(layout_unknown|not_read)$/.test(p.status)) { layout.unknown.add(key); if (layout.unknown.size >= 10 && !layout.known) await checkLayout(); }
    for (const o of p.offers || []) if (o.currencySymbol) symbols.add(`${currency}=${o.currencySymbol}`);
    return { p, text };
}
// Ten hotels and not one readable page: is it Google's page or these hotels? Two big hotels that always have a page decide.
const REFERENCE_HOTELS = ['ChUIrOmZudHNsKo4GgkvbS8wYnk3dDgQAQ', 'ChUIzYGfsLP03b1HGgkvbS8wMnE4emYQAQ'];
let layoutCheck = null;
const checkLayout = () => (layoutCheck ||= (async () => {
    for (const key of REFERENCE_HOTELS) {
        const p = parseGooglePage((await gget(entityPricesUrl(key, stayQuery()))).text);
        if (isHotelPage(p) || !/^(layout_unknown|not_read)$/.test(p.status)) return;
    }
    layout.broken = true; stopAll = true;
    log.error('Google changed its hotel page and this version cannot read it: stopping the run.');
})().catch((e) => log.warning(`reference hotels not read: ${e.message}`)));
const stayQuery = () => ({ checkIn: day().checkIn, checkOut: day().checkOut, adults, currency, gl: googleCountry });
const resolver = createResolver({ read: (url) => readPage(url), urls: { search: (query) => googleUrl({ query, ...stayQuery() }), hotel: (key) => entityPricesUrl(key, stayQuery()) } });

// The hotel's own offer can be missing for one Google country: read the same hotel, dates and currency in others.
// The hotel's own country comes first, because chains often send their price only to the home market.
async function otherCountries(key, p, url, sum) {
    for (const gl of new Set([countryCode(p.address), ...googleCountryFallbacks])) {
        if (p.closed || /^(blocked|not_read|layout_unknown)$/.test(p.status) || (p.status === 'ok' && p.offers.some((o) => o.official))) break;
        if (!gl || gl === googleCountry) continue;
        const u2 = entityPricesUrl(key, { ...stayQuery(), gl });
        let p2; try { p2 = (await readPage(u2)).p; } catch (e) { if (p.status !== 'ok') throw e; log.debug(e.message); break; } // keep the prices already read
        if (p2.closed || (p2.status === 'ok' && (p2.offers.some((o) => o.official) || p.status !== 'ok'))) { p = p2; url = u2; sum.googlePointOfSale = gl; }
    }
    return { p, url };
}

// Google hotel of a typed name or address. Asked once per run: later dates use the same hotel, or give no price.
async function findHotel(hotelKey, ask) {
    const pin = pins[hotelKey];
    if (pin?.key) return { ok: true, ...pin };
    if (pin?.failed) return pin.failed;
    const r = await ask();
    const now = pins[hotelKey]; if (now?.key) return { ok: true, ...now }; // another date of the same hotel was faster: every date keeps one hotel
    if (r.ok) {
        if (pin?.name && pin.name !== r.name) return { ok: false, status: 'not_read', options: [], final: false };
        pins[hotelKey] = { key: r.key, name: r.name, confidence: r.confidence };
    } else if (r.final) pins[hotelKey] = { failed: r };
    if (r.ok || r.final) saveState();
    return r;
}

// The hotel's own booking engine. An engine that answers with a challenge is not asked again in this run.
const engineOff = new Set(); const siteInfo = new Map();
function refused(engine, why) {
    const { oneSite, site } = SUPPORTED[engine]; if (!oneSite || engineOff.has(engine)) return;
    engineOff.add(engine); log.info(`${site} refused a request${why ? ` (${why})` : ''}: it is left alone for the rest of the run.`);
}
const stoppedFor = (engine) => () => (engineOff.has(engine) ? new BlockedError(`${SUPPORTED[engine].site} refused earlier in this run`) : null);
async function ownEngine(target, sum, base, hotelName, ages = childrenAges, clue = null, expected = null) {
    sum.engine = target.engine; sum.engineId = target.code;
    if (engineOff.has(target.engine)) { sum.directStatus = 'blocked'; return { rows: [] }; }
    const off = stoppedFor(target.engine); const clients = { http: gated(http, off), httpDirect: gated(httpDirect, off), browser };
    let res; try { res = await SUPPORTED[target.engine].fetchRates(target, { checkIn: day().checkIn, checkOut: day().checkOut, today: state.today, nights, adults, childrenAges: ages }, { ...clients, currency, clue, fxRate }); } catch (e) { if (e instanceof BlockedError) refused(target.engine, e.message); throw e; }
    if (res.status === 'blocked') refused(target.engine);
    if (expected && anotherHotel(res.hotelName, expected.name, expected.address)) { log.info(`${expected.name}: its website leads to the booking page of ${res.hotelName}, not used`); sum.directStatus = 'other_hotel'; return { rows: [] }; }
    sum.directStatus = res.status;
    const fx = res.currency && res.currency.toUpperCase() !== currency.toUpperCase() && res.rows.length ? await fxRate(res.currency, currency).catch((e) => { log.warning(e.message); return null; }) : null;
    const rows = res.rows.map((r) => {
        const row = makeRate({ ...base, ...r, hotelName: hotelName || res.hotelName, source: 'direct', engine: target.engine, provider: target.site || SUPPORTED[target.engine].site || 'official_booking_engine', currencyReturned: res.currency, bookingUrl: res.bookingUrl,
            pricePerNightInclTax: r.priceTotalInclTax != null ? r.priceTotalInclTax / nights : null });
        return fx ? applyFx(row, fx, currency) : row;
    });
    setLowestDirect(sum, rows, currency);
    if (rows.length) sum.priceSite = target.site || SUPPORTED[target.engine].site || hostOf(res.bookingUrl);
    return { rows, hotelName: res.hotelName };
}
const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return null; } };

// The hotel's own website, found through its name or its chain. Without prices from Google this is the only source next to the chain API.
async function ownSite(sum, base, name, ages = childrenAges, page = null) {
    if (!sum.website) { sum.directStatus = 'no_website'; return []; }
    try {
        // The hotel's own booking link, when Google's page of the hotel has it, names the booking page without a search on the website
        let info = siteInfo.get(sum.website) || { target: targetFromUrl(sum.website) || targetFromUrl(page?.officialUrl) };
        // An independent hotel can use a booking engine this Actor reads: look for its link on the hotel's page. Chain sites have their own.
        if (!info.target && !info.unsupported && !info.none) info = !useGooglePrices && independent(name, sum.website) ? { none: true, ...await detect(sum.website, { http, browser }) } : { none: true };
        siteInfo.set(sum.website, info);
        if (!info.target) { sum.directStatus = 'engine_unsupported'; return []; }
        // a link found on the website can belong to a sister hotel; an address of the hotel itself cannot
        return (await ownEngine(info.target, sum, base, name, ages, currencyClue(page), info.none ? { name, address: page?.address || sum.address } : null)).rows;
    } catch (e) {
        sum.directStatus = e instanceof BlockedError ? 'blocked' : 'error'; log.debug(`${sum.website}: ${e.message}`);
        if (sum.directStatus === 'blocked' && !siteInfo.has(sum.website)) siteInfo.set(sum.website, { none: true });
        return [];
    }
}
// What Google shows for the hotel's own offer, only to prove the currency of a booking page that does not name it
function currencyClue(p) {
    if (!p?.officialUrl || pageProblem(p, { ...day(), currency }) !== 'ok') return null;
    const o = p.offers.filter((x) => x.official); if (o.length !== 1 || wrongSymbol(o[0].currencySymbol, currency)) return null;
    return { link: p.officialUrl, total: o[0].stayTotalInclTax, base: o[0].nightlyBase ? o[0].nightlyBase * nights : null, currency: currency.toUpperCase(), country: countryCode(p.address) };
}
// Google finds the hotel; its prices are left out
function identityOnly(sum, p) { sum.googleStatus = /_closed$/.test(p.status) ? p.status : isHotelPage(p) ? 'not_used' : p.status === 'not_opened' ? 'not_read' : p.status; sum.notOnSale = /_closed$/.test(p.status); }

// input: "name" | "url" | "url | name hint" | {url, name}
function readHotelInput(raw) {
    let text = typeof raw === 'string' ? raw.trim() : String(raw.url || raw.name || '').trim();
    let hint = typeof raw === 'object' && raw.url && raw.name ? String(raw.name).trim() : null;
    if (/^\S+\.\S+\s+\|\s+\S/.test(text)) { const i = text.indexOf(' | '); hint = text.slice(i + 3).trim() || hint; text = text.slice(0, i).trim(); }
    if (/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(\/\S*)?$/i.test(text)) text = `https://${text}`; // "hotel.com/page" without https
    const isUrl = /^https?:\/\//i.test(text);
    return { text, hint, isUrl, hotelKey: isUrl ? text.toLowerCase().replace(/^http:/, 'https:').replace(/\/+$/, '') : text.toLowerCase().replace(/\s+/g, ' ') };
}
// Booking sites and maps are not a hotel's own address
const notHotelSite = (url) => { try { const h = new URL(url).hostname; return OTA_HOST.test(h) || /(^|\.)(google\.[a-z.]+|goo\.gl|g\.co|facebook\.com|instagram\.com)$/i.test(h); } catch { return true; } };

// ---- Independent hotels whose booking page this Actor cannot read: a paid service reads it. Asked last, once per hotel and date.
const eventPrices = () => { const info = Actor.getChargingManager().getPricingInfo(); return info.isPayPerEvent ? info.perEventPrices : null; };
const booking = bookingPolicy({ hasKey: !!process.env.SCRAPERCOMPANY_API_KEY, owner: isOwnerActor(), paying: process.env.APIFY_USER_IS_PAYING === '1', wanted: useIndependentApi, credits: bookingApiMaxCredits, prices: eventPrices() });
const ba = booking.on ? createBookingApi(process.env.SCRAPERCOMPANY_API_KEY, { log, spent: state.bookingCredits || 0, onCredits: (n) => { state.bookingCredits = n; saveState(); } }) : null;
// Free accounts bring no income: asked once, before the first hotel, whether enough credits are left for them. Not known counts as no
let bookingReserve; const reserveKept = () => (bookingReserve ??= enoughLeft(ba, booking.reserve));
const meanings = new Map(); const bookingAnswers = new Map(); let bookingOpen = 0; // answers of this run; hotels asked for and not charged yet
const NOTHING_TO_ASK = /^(sold_out|no_availability|min_stay|max_stay|not_on_sale|other_hotel)$/; // the hotel's own page has answered, or it leads to another hotel
const independent = (name, website) => !chainOfSite(website) && !(chainOf(name) && chainProof(chainOf(name), name, website));
// What Google shows as the hotel's own price for the stay: only to check an answer against
function ruler(p) {
    if (!p || pageProblem(p, { ...day(), currency }) !== 'ok') return null;
    const totals = p.offers.filter((o) => o.official && o.stayTotalInclTax > 0 && !wrongSymbol(o.currencySymbol, currency)).map((o) => o.stayTotalInclTax);
    return totals.length ? { total: Math.min(...totals), currency: currency.toUpperCase() } : null;
}
// The lowest price of any site for the stay, for the same use
function anyRuler(p) {
    if (!p || pageProblem(p, { ...day(), currency }) !== 'ok') return null;
    const totals = p.offers.filter((o) => o.stayTotalInclTax > 0 && !wrongSymbol(o.currencySymbol, currency)).map((o) => o.stayTotalInclTax);
    return totals.length ? { total: Math.min(...totals), currency: currency.toUpperCase() } : null;
}
const withoutTracking = (url) => { try { const u = new URL(url); for (const k of [...u.searchParams.keys()]) if (/^(utm_|gclid|fbclid|gad_)/i.test(k)) u.searchParams.delete(k); return u.href; } catch { return url; } };
async function askBookingApi(sum, base, name, page, ages = childrenAges) {
    const accor = !!sum.website && (!!accorPage(sum.website) || chainOf(name) === 'accor'); // the one chain the service reads that this Actor cannot
    const several = [siteInfo.get(sum.hotelKey), siteInfo.get(sum.website)].some((x) => /several hotels/.test(x?.unsupported || ''));
    if (!ba || sum.lowestDirect != null || sum.googleOfficial != null || !sum.website || sum.notOnSale || several || NOTHING_TO_ASK.test(sum.directStatus) || !/^(not_used|not_attempted|no_official_price|no_rates_on_google|no_prices)$/.test(sum.googleStatus) || !(independent(name, sum.website) || accor)) return [];
    const { checkIn, checkOut } = day(); const url = accorPage(sum.website) || (accor && accorPage(page?.officialUrl)) || withoutTracking(sum.website); const id = `${sum.googleEntityKey || url}|${checkIn}`;
    if (!(await reserveKept())) { sum.independentApiStatus = 'free_plan'; return []; }
    if (!bookingAnswers.has(id)) {
        if (ba.dead || deadline.closing() || deadline.leftMs() < 150_000 || halted()) { sum.independentApiStatus = 'skipped'; return []; }
        if (ba.credits + ba.reserved + CALL_CREDITS > booking.cap) { sum.independentApiStatus = booking.trial ? 'free_plan' : 'skipped'; return []; }
        if (eventsLeft(BOOKING_STAY) <= bookingOpen) { sum.independentApiStatus = 'over_budget'; return []; } // never ask for a hotel that cannot be paid for
        bookingOpen++; sum.bookingOpen = true;
        const ask = (address) => ba.rates({ url: address, checkIn, nights, adults, childrenAges: ages, currency });
        // No booking page found on the website (422, free): the booking link the website itself has, then the one on Google's page of the hotel. A refusal is never asked again
        const pages = [siteInfo.get(sum.hotelKey), siteInfo.get(sum.website)].flatMap((x) => x?.pages || []);
        const addresses = [...new Set([url, ...pages, page?.officialUrl].filter(Boolean))].slice(0, 4);
        bookingAnswers.set(id, (async () => {
            for (let i = 0; ; i++) {
                try { return { json: await ask(addresses[i]), address: addresses[i] }; } catch (e) {
                    if (e.status !== 422 || i + 1 >= addresses.length || halted() || deadline.leftMs() < 150_000) throw e;
                    log.debug(`${name}: ${e.message}; asking with its booking link`);
                }
            }
        })());
    }
    try {
        const { json: answer, address } = await bookingAnswers.get(id); if (debugSaveHtml && isOwnerActor()) await Actor.setValue(`BOOKING-${id.replace(/[^\w-]/g, '_').slice(0, 200)}`, answer);
        const stay = { checkIn, checkOut, nights, adults, children: ages.length }; const how = { official: ruler(page), market: anyRuler(page), local: currencyOf(countryCode(page?.address || sum.address) || googleCountry), rate: fxRate };
        let a = await readAnswer(answer, stay, how);
        // Nothing says whether the figure is for a night or for the stay: the same hotel asked for one night tells. Once a hotel in a run
        if (a.status === 'unproven' && nights > 1) {
            const key = sum.googleEntityKey || address;
            if (!meanings.has(key) && !ba.dead && !halted() && deadline.leftMs() > 150_000 && ba.credits + ba.reserved + CALL_CREDITS <= booking.cap) meanings.set(key, ba.rates({ url: address, checkIn, nights: 1, adults, childrenAges: ages, currency }).then((one) => priceMeaning(answer, one, nights)).catch((e) => { log.debug(`${name}, one night: ${e.message}`); return null; }));
            const meaning = await meanings.get(key); if (meaning) a = await readAnswer(answer, stay, { ...how, meaning });
        }
        sum.independentApiStatus = a.status;
        if (a.status !== 'ok') { log.info(`booking service, ${name}: ${a.status}`); return []; }
        const fx = a.currency !== currency.toUpperCase() ? await fxRate(a.currency, currency).catch((e) => { log.warning(e.message); return null; }) : null;
        const rows = a.rows.map((r) => {
            const row = makeRate({ ...base, ...r, source: 'independent_api', engine: 'booking_page', provider: 'official_booking_engine', currencyReturned: a.currency, bookingUrl: a.bookingUrl || page?.officialUrl || address, sourceUrl: sum.website, pricePerNightInclTax: r.priceTotalInclTax != null ? r.priceTotalInclTax / nights : null });
            return fx ? applyFx(row, fx, currency) : row;
        });
        setLowestDirect(sum, rows, currency); sum.priceSite = hostOf(a.bookingUrl || page?.officialUrl) || hostOf(sum.website);
        return rows;
    } catch (e) {
        if (e.busy) { sum.independentApiBusy = true; bookingAnswers.delete(id); }
        sum.independentApiStatus = e.skipped ? 'skipped' : e.status === 422 ? 'not_supported' : e.status === 503 && !e.busy ? 'refused' : 'error';
        log[(e.status === 422 || (e.status === 503 && !e.busy)) && !debugSaveHtml ? 'debug' : 'warning'](`${name}: ${e.message}`); return [];
    }
}

// The booking service had no free worker, also after its waits: the hotel is asked once more at the end of the run
function serviceBusy(sum, item) {
    const busy = sum.independentApiBusy; delete sum.independentApiBusy; if (!busy || isSecondLook || halted() || deadline.closing()) return false;
    if (sum.bookingOpen) bookingOpen--; secondLook.add({ day: day(), item }); return true;
}

async function processHotel(raw) {
    const { text: inputStr, hint: nameHint, isUrl, hotelKey } = readHotelInput(raw);
    if (done.has(stayKey(hotelKey))) return;
    const { checkIn, checkOut } = day();
    const base = { hotelKey, checkIn, checkOut, nights, adults, children: childrenAges.length, currencyRequested: currency };
    const sum = { hotelKey, input: inputStr, checkIn, checkOut, nights, adults, currency, children: childrenAges.length, directStatus: 'not_attempted', googleStatus: 'not_attempted' };
    const out = []; const notes = []; // notes: why the hotel's own site gave no price, only of interest when nothing else did
    const fail = (code, message) => makeError({ hotelKey, input: inputStr, checkIn, code, message });
    let hotelName = isUrl ? nameHint : inputStr;
    let nameCands = [inputStr]; let page = null;

    // 1) The hotel's own booking engine
    if (isUrl && notHotelSite(inputStr)) {
        sum.googleStatus = 'unsupported_address';
        await deliver(sum, [fail('unsupported_address', 'This is a booking site, a map or a social page, not a hotel\'s own web address. Give the hotel name with its city, or its own website.')]);
        return;
    }
    if (isUrl) {
        let siteName = null;
        try {
            const info = siteInfo.get(hotelKey) || await (async () => {
                const target = targetFromUrl(inputStr);
                if (target) return { target };
                if (/(^|\.)rotana\.com\//i.test(inputStr.replace(/^https?:\/\//, ''))) return { unsupported: 'rotana (hotel not in id map yet)' };
                return detect(inputStr, { http, browser });
            })();
            siteInfo.set(hotelKey, info); siteName = info.name || null;
            if (info.target) { const own = await ownEngine(info.target, sum, base, nameHint); siteName ||= own.hotelName; out.push(...own.rows); } else {
                sum.directStatus = info.unsupported ? 'engine_unsupported' : 'engine_not_found';
                notes.push(fail(sum.directStatus, info.unsupported ? `booking engine "${info.unsupported}" not supported yet` : 'no supported booking engine found on website'));
            }
        } catch (e) {
            sum.directStatus = e instanceof BlockedError ? 'blocked' : 'error';
            if (sum.directStatus === 'blocked') siteInfo.set(hotelKey, siteInfo.get(hotelKey) || { unsupported: 'site blocks cloud addresses' });
            notes.push(fail(sum.directStatus, e.message));
        }
        sum.website = inputStr;
        nameCands = [nameHint, siteName, nameFromUrl(inputStr)];
        hotelName = nameHint || siteName || nameFromUrl(inputStr);
    }

    // 2) The hotel's own offer on Google (by default only when its site gave no price)
    if (includeGoogle && ((useGooglePrices && googleMode === 'always') || !out.length)) {
        try {
            const found = await findHotel(hotelKey, () => (isUrl ? resolver.byUrl(inputStr, nameCands) : resolver.byName(inputStr)));
            if (!found.ok) {
                sum.googleStatus = found.status; sum.didYouMean = found.options;
                if (found.status !== 'not_read') out.push(fail(found.status === 'ambiguous_name' ? 'ambiguous_hotel_name' : found.status, googleRefusal(inputStr, found)));
            } else {
                sum.googleEntityKey = found.key; sum.matchConfidence = found.confidence;
                // A search page with the hotel open often has its official offer already; its Prices page has everything
                let { page: p, url } = found; const first = p;
                if (!p || (found.key && !/\/entity\//.test(url) && !(p.status === 'ok' && p.offers.some((o) => o.official)))) { url = entityPricesUrl(found.key, stayQuery()); ({ p } = await readPage(url)); }
                // The Prices page came back unfinished: the page that named the hotel still has its website
                if (!useGooglePrices && first && isHotelPage(first) && !isHotelPage(p)) p = first;
                if (useGooglePrices && found.key && isHotelPage(p)) ({ p, url } = await otherCountries(found.key, p, url, sum));
                if (p.entityName && similar(p.entityName, found.name) < 0.5 && similar(found.name, p.entityName) < 0.5) { log.warning(`the page of ${found.name} shows ${p.entityName}: not used`); p = { ...p, status: 'not_read', entityName: null, offers: [] }; }
                sum.googleEntityName = p.entityName || found.name; sum.address = p.address || null; sum.website = sum.website || p.website || null; page = p;
                if (isUrl && !nameHint) hotelName = sum.googleEntityName;
                if (useGooglePrices) out.push(...googleStay(p, { base: { ...base, hotelName: sum.googleEntityName }, sum, url, currency, nights, includeAllOffers, includeRooms }));
                else {
                    identityOnly(sum, p);
                    // A typed name, or an address without a readable booking page: the website Google lists for the hotel
                    if (sum.googleStatus === 'not_used' && !/^(blocked|sold_out|no_availability|min_stay|max_stay|children_not_supported|not_on_sale)$/.test(sum.directStatus)) {
                        const listed = { ...sum, website: isUrl ? (p.website && p.website !== inputStr ? p.website : null) : p.website };
                        if (!isUrl || listed.website) { out.push(...await ownSite(listed, { ...base, hotelName: sum.googleEntityName }, sum.googleEntityName, childrenAges, p)); Object.assign(sum, listed, { website: sum.website || listed.website }); }
                    }
                }
            }
        } catch (e) {
            sum.googleStatus = e instanceof BlockedError ? 'blocked' : 'error';
            out.push(fail(e instanceof BlockedError ? 'google_blocked' : 'google_error', e.message));
        }
    }
    sum.hotelName = hotelName;
    sum.chain = chainOf(sum.googleEntityName || hotelName);
    if (readAgain(raw, sum, out)) return;
    out.push(...await askBookingApi(sum, { ...base, hotelName: sum.googleEntityName || hotelName }, sum.googleEntityName || hotelName, page));
    if (serviceBusy(sum, raw)) return;
    if (!out.some((r) => r.rowType === 'rate')) out.push(...notes);
    const finish = async () => { setGap(sum); try { await deliver(sum, out); } finally { if (sum.bookingOpen) bookingOpen--; } };
    // Not read on the hotel's own website, and the address carries the chain's own hotel code: ask the chain API (batched later).
    // Google's official price, when it was asked for, is a second figure beside it, not a reason to leave the chain's own out.
    const drChain = dr && !childrenAges.length && sum.lowestDirect == null && sum.googleStatus !== 'address_conflict' && !sum.notOnSale && !NOT_ON_SALE.test(sum.googleStatus)
        ? Object.keys(DR_CHAINS).find((c) => chainCodeFromUrl(c, sum.website)) : null;
    if (drChain) { sum.chain = drChain; sum.googleEntityName = sum.googleEntityName || hotelName; deferred.push({ sum, out, base, finish, notes }); return; }
    await finish();
}
function googleRefusal(input, { status, options }) {
    const list = options.length ? options.join(' / ') : null;
    if (status === 'ambiguous_name') return `"${input}" can mean several hotels. Add the full name and city${list ? `, for example: ${list}` : ''}.`;
    if (status === 'address_conflict') return `The hotel code in "${input}" does not belong to the hotel named in it${list ? ` (${list})` : ''}. Open the page of the hotel you want, copy its address again, or type the hotel name with its city.`;
    if (status === 'wrong_place') return `"${input}" was found only in another place${list ? `: ${list}` : ''}. Check the city.`;
    if (status === 'no_hotel_name') return 'No hotel name could be read from this address. Add it: "address | hotel name, city".';
    if (/[^\u0000-\u024f\s\d]/.test(input) && !list) return `"${input}" was not found. Names in other scripts are not read yet: use the English name with the city, or the hotel's website.`;
    return `No hotel on Google matches "${input}" well enough.${list ? ` Did you mean: ${list}?` : ' Check the spelling and add the city.'}`;
}

// Page not readable, or without any price block: read it once more after the others, a fresh page often has it. A blocked page is asked once more too, at the end and after the pause, never more (Ahmed's OK, 23 Dec 2026).
let secondLook = new Set(); let isSecondLook = false;
function readAgain(item, sum, out) { // called by a job, with its day
    if (isSecondLook || halted() || gstats.tripped || deadline.closing() || out.some((r) => r.rowType === 'rate') || !(/^(error|date_mismatch|date_unproven|currency_mismatch|consent|blocked|not_read|layout_unknown)$/.test(sum.googleStatus) || (sum.googleStatus === 'no_prices' && !sum.availableForNights))) return false;
    secondLook.add({ day: day(), item }); return true;
}

// One event per real hotel and date with a price. Returns true (paid), 'free' (Apify refused the call), 'duplicate',
// or false when the user's budget is used up: then the priced rows are not delivered.
async function chargeStay(sum, out) {
    const ids = [sum.googleEntityKey ? `google:${sum.googleEntityKey}` : null, sum.engineId ? `${sum.engine}:${sum.engineId}` : null, sum.chainCode ? `${sum.chain}:${sum.chainCode}`.toLowerCase() : null].filter(Boolean);
    const keys = (ids.length ? ids : [sum.hotelKey]).map((id) => `${id}|${sum.checkIn}|${nights}|${adults}|${childrenAges.join('-')}`);
    const payer = keys.map((k) => charged[k]).find(Boolean);
    if (payer === sum.hotelKey) { await saveState(); return true; }
    if (payer) { sum.duplicateOf = payer; return 'duplicate'; }
    if (stopAll) return false;
    const eventName = stayEvent(out, sum.chainGroup);
    if (eventName !== STAY && eventsLeft(eventName) < 1) { stopAll = true; log.info('Charge limit reached, stopping.'); return false; }
    for (const k of keys) charged[k] = sum.hotelKey; // before the call, so a second spelling of the hotel cannot pay at the same moment
    const undo = () => { for (const k of keys) delete charged[k]; };
    const id = `${Actor.getEnv().actorRunId || 'local'}|${keys[0]}`; // the same key after a restart is not charged again by Apify
    let res; try { res = await Actor.charge({ eventName, idempotencyKey: createHash('sha256').update(id).digest('hex').slice(0, 40) }); } catch (e) { undo(); log.warning(`charge failed, row delivered free: ${e.message}`); return 'free'; }
    if (res?.eventChargeLimitReached) { stopAll = true; log.info('Charge limit reached, stopping.'); if (!res.chargedCount) { undo(); return false; } }
    sum.chargedEvent = eventName; await saveState();
    return true;
}
// The public rate of a chain that otherwise gives its member rate only is an extra the customer asked for (chainPublicRate), paid once per hotel-stay.
// false = the budget is used up: the public rate is not delivered, the member rate is.
let noPublicRate = false;
// How many more of these events the budget allows. The SDK itself would charge one event over the budget to end the run, too much for the dearer ones.
function eventsLeft(eventName) {
    const m = Actor.getChargingManager(); const info = m.getPricingInfo();
    if (!info.isPayPerEvent) return Infinity; // not a paid Actor (our own test version)
    if (process.env.APIFY_IS_AT_HOME && !info.perEventPrices[eventName]) return 0; // no price set for it: never buy at our own cost
    return m.calculateMaxEventChargeCountWithinLimit(eventName);
}
const publicLeft = () => eventsLeft(PUBLIC_RATE);
const eventPrice = (eventName) => { const info = Actor.getChargingManager().getPricingInfo(); return info.isPayPerEvent ? info.perEventPrices[eventName] ?? 1 : 0; };
// Counted in the smaller event too, so what is left over below one hotel-stay is not lost
const moneyLeft = () => Math.max(...[CHAIN_STAY, CHAIN_GROUP, PUBLIC_RATE].map((e) => (eventsLeft(e) === Infinity ? Infinity : eventsLeft(e) * eventPrice(e))));
async function chargePublicRate(sum) {
    if (publicLeft() < 1) { noPublicRate = true; return false; }
    const id = `${Actor.getEnv().actorRunId || 'local'}|public|${sum.hotelKey}|${sum.checkIn}`;
    let res; try { res = await Actor.charge({ eventName: PUBLIC_RATE, idempotencyKey: createHash('sha256').update(id).digest('hex').slice(0, 40) }); } catch (e) { log.warning(`charge failed, public rate delivered free: ${e.message}`); return 'free'; }
    if (res?.eventChargeLimitReached) { noPublicRate = true; if (!res.chargedCount) return false; }
    return true;
}
async function deliver(...args) {
    const p = deliverNow(...args); delivering.add(p);
    try { await p; } finally { delivering.delete(p); }
}
async function deliverNow(sum, out) {
    const stayId = `${sum.hotelKey}|${sum.checkIn}`;
    if (done.has(stayId) || inHand.has(stayId)) return;
    inHand.add(stayId);
    const priced = out.some((r) => r.rowType === 'rate' && rowPrice(r) > 0);
    state.saving[stayId] = priced ? 1 : 0; // known before the charge and the rows, so a restart knows which hotels to look up
    const paid = priced ? await chargeStay(sum, out) : false;
    if (priced && !paid) { delete state.saving[stayId]; return; }
    if (paid !== true) await saveState(); // a charge has saved it already
    if (paid === true && sum.publicRateBought) {
        const extra = await chargePublicRate(sum); sum.publicRateCharged = extra === true;
        if (!extra && sum.lowestMember != null) { out = out.filter((r) => r.source !== 'chain_api' || r.memberRate); sum.chainApiOfficial = null; sum.chainInCurrency = null; setGap(sum); }
    }
    sum.charged = paid === true; gstats.stays++; if (priced) gstats.priced++;
    // The prices of a hotel given twice are in the rows of the first one
    await push([...(paid === 'duplicate' ? out.filter((r) => r.rowType !== 'rate') : out), makeSummary(sum)]);
    arrived(stayId);
}
const inHand = new Set();

// ---- Chain mode: chain(s) × location(s) → all chain hotels on Google → brand.com ("Official Site") price per hotel
const chainName = Object.fromEntries(CHAINS.map((c) => [c.id, c.name]));
// Google shows no seller at all: the chain never had a room either (0 prices in 25 answers, Dec 2026), so the paid chain API is not asked
const NOT_ON_SALE = /^(no_rates_on_google|no_prices)$|_closed$/;
const gstats = { seen: 0, retries: 0, notRead: 0, req: 0, sorry: 0, skipped: 0, pauseUntil: 0, tripped: false, stays: done.size, priced: Object.values(state.done).filter(Boolean).length, ms: [], twice: 0 };
const MOBILE_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
// Apify's free plan has only 5 datacenter addresses
const ADDRESSES = Number(process.env.TEST_ADDRESSES) || (Actor.isAtHome() && process.env.APIFY_USER_IS_PAYING === '0' ? 5 : 20);
// Five addresses at the speed made for twenty would be blocked soon: after a normal start each one gets more time between two pages
const FEW = { addresses: 5, start: 20, delayMs: Number(process.env.TEST_FEW_DELAY_MS) || 2500 };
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
    if (++gstats.req === FEW.start + 1 && ADDRESSES <= FEW.addresses) { http.atLeast(FEW.delayMs); log.info(`This Apify plan has ${ADDRESSES} proxy addresses: from here on one Google page every ${FEW.delayMs / 1000} s, so that none is blocked. Big cities take longer.`); }
    let address = null;
    try {
        // A page that is late is asked from a second address too; the slow one of the two is swapped
        let calls = 0;
        const ask = async (signal, onStart) => {
            const first = !calls++; if (!first) gstats.twice++;
            const from = first ? addresses.next() : addresses.proven(); address = from;
            try {
                const r = await http.request(url, { sessionId: from.id, headers: { accept: 'text/html,application/xhtml+xml', ...(mobile ? { 'user-agent': MOBILE_UA } : {}) }, timeoutMs: 45000, signal, onStart });
                return { ...r, from };
            } catch (e) { if ((first && signal.aborted) || e.name === 'TimeoutError') addresses.took(from, Infinity); if (!signal.aborted) e.from = from; throw e; }
        };
        const r = await withRetry(() => askTwice(ask, { afterMs: addresses.canSwap ? addresses.lateMs : null, stop: (e) => e instanceof BlockedError }), { onRetry: (e) => { gstats.retries++; log.debug(`Google request, trying again: ${e.message}`); } });
        address = r.from;
        gstats.ms.push(r.ms); addresses.ok(address);
        addresses.took(address, r.ms);
        if (blockWatch.ok()) http.faster();
        return r;
    } catch (e) {
        // A blocked page is not asked again now: everything waits, longer each time, and the rest of the run asks more slowly
        if (e instanceof BlockedError) {
            address = e.from || address; gstats.sorry++; const known = address?.good > 0; addresses.rest(address); const wait = blockWatch.blocked(known) * PAUSE_SCALE; gstats.pauseUntil = Math.max(gstats.pauseUntil, Date.now() + wait); if (known) http.slower();
            log.info(`Google blocked a request (${gstats.sorry} of ${gstats.req}): ${known ? `address worked ${address.good} times before` : 'address was blocked already'}, ${addresses.left()} of ${ADDRESSES} in use, waiting ${Math.round(wait / 1000)} s`);
        }
        throw e;
    }
}
async function enumerateChainHotels(chainList, locs) {
    const found = new Map(); enumState.found = found; const jobs = []; const points = new Map(); const far = (loc, geo) => { const a = areas.get(loc); return a && geo ? distanceKm(a.center, geo) > a.radiusKm : false; };
    const wanted = new Set(chainList.map((c) => c.id)); enumState.wanted = wanted; const { perCL, listed } = enumState;
    // Chains with a complete open list need no search: their hotels in the area come with the address of their own page
    if (useHotelList && !useGooglePrices) for (const loc of locs) {
        const place = findPlace(loc); if (!place) { log.info(`hotel list: "${loc}" is not known there or can be two places, Google decides`); continue; }
        if (maxDistanceKm > 0) Object.assign(place, { radiusKm: maxDistanceKm, others: [] });
        for (const c of chainList) {
            const k = `${c.id}|${loc}`; const all = listedHotels(c.id, place); if (!all.length) continue;
            const hotels = all.slice(0, maxHotelsPerChainLocation); if (hotels.length < all.length) enumState.full.add(k);
            for (const h of hotels) found.set(h.website, { ...h, key: h.website, chain: c.id, location: loc, listed: true });
            listed.add(k); perCL.set(k, hotels.length); areas.set(loc, { center: place.center, radiusKm: maxDistanceKm > 0 ? maxDistanceKm : 60 });
        }
    }
    if (listed.size) log.info(`hotel list of ${listDate()}: ${found.size} hotels without Google (${[...listed].map((k) => `${k}=${perCL.get(k)}`).join(', ')})`);
    for (const c of chainList) for (const loc of locs) if (!listed.has(`${c.id}|${loc}`)) for (const q of chainQueries(c, loc, brandsPerChain)) jobs.push({ c, loc, q });
    // Generic city lists catch chain hotels that brand searches miss (e.g. single-property luxury brands)
    for (const loc of locs) if (chainList.some((c) => !listed.has(`${c.id}|${loc}`))) for (const g of ['luxury hotels in', '5 star hotels in', '4 star hotels in', 'hotels in']) jobs.push({ c: null, loc, q: `${g} ${loc}` });
    let j = 0; const more = []; const failed = []; const broken = new Set(); const FULL_PAGE = 12;
    const runJobs = (list) => { j = 0; const jobs = list; return Promise.all(Array.from({ length: Math.min(maxConcurrency, jobs.length) }, async () => {
        while (j < jobs.length && !halted() && !gstats.tripped && !deadline.closing()) {
            const job = jobs[j++]; const { c, loc, q, area } = job;
            if (j % 50 === 0) log.info(`chain mode: searched ${j}/${jobs.length}, hotels so far ${found.size}`);
            const k = c ? `${c.id}|${loc}` : null;
            if (k && (perCL.get(k) || 0) >= maxHotelsPerChainLocation) { enumState.full.add(k); continue; }
            try {
                const g = await gget(googleUrl({ query: q, ...stayQuery() }));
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
                    const kk = `${cid}|${loc}`; if (listed.has(kk)) continue;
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
    for (const [loc, pts] of points) { if (areas.has(loc)) continue; const a = placeArea(pts); if (a && maxDistanceKm > 0) a.radiusKm = maxDistanceKm; if (a) { areas.set(loc, a); log.info(`chain mode: ${loc} centre ${a.center.map((x) => x.toFixed(3)).join(',')} radius ${a.radiusKm} km`); } }
    await runAll(jobs.filter((x) => x.c));
    if (more.length) { const n = found.size; await runAll(more); log.info(`chain mode: ${more.length} more searches by part of the city, ${found.size - n} more hotels`); }
    for (const [key, h] of found) if (far(h.location, h.geo)) { found.delete(key); gstats.skipped++; log.info(`skip, outside ${h.location}: ${h.name}`); }
    log.info(`chain mode: ${found.size} hotels found (${[...perCL].map(([k, n]) => `${k}=${n}`).join(', ')})`);
    if (halted()) return [...found.values()];
    enumState.cut = deadline.closing() || gstats.tripped;
    const { checkIn } = day();
    if (deadline.closing()) await push(makeError({ hotelKey: 'search', input: locs.join(', '), checkIn, code: 'time_limit', message: 'The run time limit came before all searches were done, so the hotel list is not complete. Raise the timeout or ask for fewer cities or chains per run.' }));
    else if (gstats.tripped) await push(makeError({ hotelKey: 'search', input: locs.join(', '), checkIn, code: 'google_blocked', message: 'Google blocked too many searches, so the hotel list is not complete. Nothing was charged for missing hotels. Try again later.' }));
    for (const k of broken) if (!enumState.cut && !perCL.get(k)) {
        const [id, loc] = k.split('|'); enumState.broken.add(k);
        await push(makeError({ hotelKey: k.toLowerCase(), input: `${chainName[id]} @ ${loc}`, checkIn, code: 'search_failed', message: `The search for ${chainName[id]} hotels in "${loc}" did not work. Try again later.` }));
    }
    return [...found.values()];
}

const enumState = { found: null, wanted: new Set(), perCL: new Map(), full: new Set(), broken: new Set(), listed: new Set() }; // shared by the search and the hotel pages
// Google lists change between searches, so one search can miss a hotel. Hotel pages link to hotels around them: add those of the wanted chains.
function addNearby(h, nearby) {
    if (!h.location || !enumState.found) return;
    for (const n of nearby || []) {
        const cid = chainOf(n.name); const kk = `${cid}|${h.location}`;
        if (!cid || !enumState.wanted.has(cid) || enumState.listed.has(kk) || enumState.found.has(n.key)) continue;
        if ((enumState.perCL.get(kk) || 0) >= maxHotelsPerChainLocation) { enumState.full.add(kk); continue; }
        const x = { ...n, geo: null, chain: cid, location: h.location, viaNearby: true };
        enumState.found.set(n.key, x); enumState.perCL.set(kk, (enumState.perCL.get(kk) || 0) + 1);
        chainHotels?.push(x); // the pool that reads the hotels is still running and picks it up
        if (state.listed) saveHotels();
        log.info(`found next to ${h.name}: ${n.name}`);
    }
}
// One write at a time, like the state
let hotelsQueued = null;
const saveHotels = () => (hotelsQueued ||= (hotelsWriting = hotelsWriting.then(() => { hotelsQueued = null; return withRetry(() => Actor.setValue('HOTELS', { hotels: chainHotels, areas: [...areas] }), { retryIf: () => true }); }).catch((e) => log.warning(`hotel list not saved: ${e.message}`))));
const areas = new Map(); // location → centre + radius
const keyOf = (h) => (h.listed ? h.website.toLowerCase().replace(/\/+$/, '') : `google:${h.key}`); // a hotel from the open list goes by its own page
async function processChainHotel(h) {
    const hotelKey = keyOf(h); const { checkIn, checkOut } = day();
    const base = { hotelKey, checkIn, checkOut, nights, adults, children: 0, currencyRequested: currency, chain: h.chain };
    const sum = { hotelKey, input: h.input || `${chainName[h.chain]} @ ${h.location}`, hotelName: h.name, chain: h.chain, chainName: chainName[h.chain], location: h.location, googleEntityKey: h.listed ? null : h.key,
        checkIn, checkOut, nights, adults, currency, children: 0, directStatus: 'not_attempted', googleStatus: 'not_attempted' };
    const out = []; let page = null;
    if (h.listed) Object.assign(sum, { googleStatus: 'not_used', googleEntityName: h.name, website: h.website, distanceKm: h.km, chainCode: h.chainCode, chainVerifiedBy: 'hotel_list' });
    else try {
        let url = entityPricesUrl(h.key, stayQuery());
        let { p } = await readPage(url, { mobile: googleDevice === 'mobile' });
        if (useGooglePrices) ({ p, url } = await otherCountries(h.key, p, url, sum));
        sum.googleEntityName = p.entityName || h.name; sum.website = p.website; sum.address = p.address || null; page = p;
        // Chain mode: Google city searches also list far-away hotels of the brand and brand/sales pages. Skip those.
        if (h.location && !h.input && isHotelPage(p)) {
            const nm = sum.googleEntityName || '';
            const area = areas.get(h.location); const km = area && p.geo ? distanceKm(area.center, p.geo) : null;
            if (km != null && km > area.radiusKm) { gstats.skipped++; log.info(`skip, ${Math.round(km)} km from ${h.location}: ${nm}`); return; }
            sum.distanceKm = km;
            let proof = chainProof(h.chain, nm, p.website);
            // The name fits one chain but the website is another's ("DoubleTree by Hilton Fairfield"): the website decides
            const site = proof ? null : chainOfSite(p.website);
            if (site && enumState.wanted.has(site) && (proof = chainProof(site, nm, p.website))) { h.chain = site; sum.chain = site; sum.chainName = chainName[site]; }
            if (enumState.listed.has(`${h.chain}|${h.location}`)) { gstats.skipped++; log.debug(`already in the hotel list: ${nm}`); return; }
            if (!proof) { gstats.skipped++; log.info(`skip, not a ${chainName[h.chain]} hotel: ${nm} (${p.website || 'no website'})`); return; }
            sum.chainVerifiedBy = proof;
            addNearby(h, p.nearby);
        }
        if (!h.chain) { sum.chain = chainOf(sum.googleEntityName); sum.chainName = chainName[sum.chain] || null; sum.hotelName = sum.googleEntityName; }
        if (useGooglePrices) out.push(...googleStay(p, { base: { ...base, chain: sum.chain, hotelName: sum.googleEntityName }, sum, url, currency, nights, includeAllOffers, includeRooms }));
        else identityOnly(sum, p);
    } catch (e) {
        sum.googleStatus = e instanceof BlockedError ? 'blocked' : 'error';
        out.push(makeError({ hotelKey, input: sum.input, checkIn, code: e instanceof BlockedError ? 'google_blocked' : 'google_error', message: e.message }));
    }
    if (readAgain(h, sum, out)) return;
    chainSeen.add(`${sum.chain}|${h.location}`);
    // The hotel's own website: always when Google's prices are off, else only when Google has no brand.com price
    if (useGooglePrices ? sum.googleOfficial == null && targetFromUrl(sum.website) : sum.googleStatus === 'not_used') out.push(...await ownSite(sum, { ...base, chain: sum.chain }, sum.googleEntityName, []));
    // Google's address of one independent hotel. Whole chains are never asked for here
    if (!h.chain) out.push(...await askBookingApi(sum, { ...base, hotelName: sum.googleEntityName }, sum.googleEntityName, page, []));
    if (serviceBusy(sum, h)) return;
    const finish = async () => { setGap(sum); try { await deliver(sum, out); } finally { if (sum.bookingOpen) bookingOpen--; } };
    // The chain's own price through the chain-rate API (batched later per chain+location)
    if (dr && DR_CHAINS[sum.chain] && sum.lowestDirect == null && !sum.notOnSale && sum.googleStatus !== 'blocked' && !NOT_ON_SALE.test(sum.googleStatus) && (sum.chainCode || chainCodeFromUrl(sum.chain, sum.website))) { deferred.push({ sum, out, base, finish }); return; }
    await finish();
}

// Chain-rate API: comp sets of up to 25 hotels, asked by the hotel code in the web address.
const service = servicePolicy({ hasKey: !!process.env.DIRECTRATE_API_KEY, owner: isOwnerActor(), paying: process.env.APIFY_USER_IS_PAYING === '1', wanted: useChainApi, credits: chainApiMaxCredits,
    prices: Actor.getChargingManager().getPricingInfo().isPayPerEvent ? Actor.getChargingManager().getPricingInfo().perEventPrices : null });
const dr = service.on ? createDirectrate(process.env.DIRECTRATE_API_KEY, { log, spent: state.credits || 0, onCredits: (n) => { state.credits = n; saveState(); } }) : null;
let deferred = [];
const creditCap = service.cap; // per run
const wantPublic = () => chainPublicRate && !noPublicRate && publicLeft() > 0;
async function shopEach(list) { // public and member rate of one hotel per call; a call that gives nothing leaves the answer as it was
    const { checkIn } = day(); let next = 0;
    await Promise.all(Array.from({ length: 3 }, async () => {
        while (next < list.length && !dr.dead && !deadline.closing() && !leaving) {
            const it = list[next++]; it.shopped = true;
            try {
                const { json } = await dr.shop({ chain: DR_CHAINS[it.sum.chain], code: it.code, checkIn, nights, adults });
                const lowest = json?.lowest || {}; const status = json?.status || 'available';
                if (status !== 'available') { it.asked = true; it.answer ||= { status }; } // sold out and the like: known, no second question
                else if (lowest.bar != null || lowest.member != null) {
                    it.asked = true; it.answer = { ...it.answer, status, currency: json.hotel?.currency || json.currency || it.answer?.currency, lowest: { ...it.answer?.lowest, ...lowest } };
                    it.sum.publicRateBought = lowest.bar != null;
                }
            } catch (e) { log.debug(e.message); }
        }
    }));
}
async function drFill() {
    const { checkIn } = day(); const items = deferred.filter((x) => x.sum.checkIn === checkIn); deferred = deferred.filter((x) => x.sum.checkIn !== checkIn);
    if (!items.length) return;
    const groups = new Map();
    // Never ask for a hotel the customer's own maximum cost cannot pay for: the answer would cost credits and could not be delivered
    let money = moneyLeft(); const codes = new Map();
    for (const it of items) { const c = it.sum.chain; it.code = it.sum.chainCode ||= chainCodeFromUrl(c, it.sum.website); codes.set(c, (codes.get(c) || new Set()).add(it.code)); }
    // Kept in the state: after a restart the hotels still to come may be fewer than a group
    for (const c of groupChains(codes, { priced: eventsLeft(CHAIN_GROUP) > 0, perHotel: chainPublicRate ? [...DR_MEMBER_ONLY] : [] })) state.groups[`${c}|${checkIn}`] = 1;
    for (const it of items) {
        const drc = DR_CHAINS[it.sum.chain]; it.sum.chainGroup = !!state.groups[`${it.sum.chain}|${checkIn}`];
        if (!DR_UNPROVEN.has(drc)) {
            const cost = eventPrice(it.sum.chainGroup ? CHAIN_GROUP : CHAIN_STAY) + (wantPublic() && DR_MEMBER_ONLY.has(drc) ? eventPrice(PUBLIC_RATE) : 0);
            if (cost > money + 1e-9) { it.sum.chainApiStatus = 'over_budget'; continue; }
            money -= cost;
        }
        groups.set(drc, [...(groups.get(drc) || []), it]);
    }
    // Out of credits is not the hotel's fault: skip quietly (the usage call is free)
    const left = await dr.usage().then((r) => r.json?.credits_remaining ?? null).catch(() => null);
    const leftOut = (status) => { for (const [drc, arr] of groups) if (!DR_UNPROVEN.has(drc)) { for (const it of arr) it.sum.chainApiStatus = status; groups.delete(drc); } };
    if (left != null && left < 1) { log.warning('chain API: no credits left this month'); leftOut('month_used_up'); }
    else if (service.reserve && !(left > service.reserve)) leftOut('free_plan'); // unknown counts as not enough
    else if (creditCap < 1) leftOut(service.trial ? 'free_plan' : 'skipped');
    for (const drc of DR_UNPROVEN) { for (const it of groups.get(drc) || []) it.sum.chainApiStatus = 'unproven'; groups.delete(drc); }
    if (deadline.closing() || leaving) groups.clear();
    // The public rate was asked for: one call per hotel gives both rates, so the group call before it is left out when the credits allow it
    for (const drc of wantPublic() ? DR_MEMBER_ONLY : []) {
        const arr = groups.get(drc) || []; const others = [...groups].reduce((n, [c, list]) => n + (c === drc ? 0 : compsetCredits(c, list.length)), 0);
        if (!arr.length || dr.credits + others + arr.length * DR_SHOP_CREDITS[drc] > creditCap) continue;
        await shopEach(arr); const rest = arr.filter((it) => !it.answer); if (rest.length) groups.set(drc, rest); else groups.delete(drc);
    }
    for (const [drc, arr] of groups) {
        for (let i = 0; i < arr.length; i += 25) {
            const batch = arr.slice(i, i + 25); const codes0 = [...new Set(batch.map((b) => b.code))];
            if (dr.credits + compsetCredits(drc, codes0.length) > creditCap) { log.warning(`chain API: limit of ${creditCap} credits per run reached`); if (service.trial) for (const it of arr.slice(i)) it.sum.chainApiStatus = 'free_plan'; break; }
            if (dr.dead || deadline.closing() || leaving) break;
            try {
                // one bad code makes the chain's site refuse the whole batch: split it until the bad one is alone
                const ask = async (codes) => {
                    try { return (await dr.compset({ chain: drc, codes, checkIn, nights, adults })).json?.hotels || []; } catch (e) {
                        log.warning(e.message);
                        if (dr.dead) return []; // not asked is not the same as no answer
                        if (codes.length === 1 && NOT_SOLD.test(e.message)) return [{ code: codes[0], status: 'closed' }];
                        if (codes.length < 2 || !(e.status >= 500) || dr.credits >= creditCap) return codes.map((code) => ({ code, status: 'error' }));
                        const mid = Math.ceil(codes.length / 2); return [...await ask(codes.slice(0, mid)), ...await ask(codes.slice(mid))];
                    }
                };
                const byCode = new Map((await ask(codes0)).map((x) => [x.code, x]));
                for (const it of batch) { it.asked = !dr.dead; it.answer = byCode.get(it.code); if (!it.answer && dr.dead) it.sum.chainApiStatus = 'skipped'; }
            } catch (e) { log.warning(e.message); for (const it of batch) it.sum.chainApiStatus = dr.dead ? 'skipped' : 'error'; }
        }
    }
    // A hotel the chain did not answer for is asked once more, a failed answer costs nothing
    for (const drc of groups.keys()) {
        const failed = items.filter((it) => DR_CHAINS[it.sum.chain] === drc && it.answer?.status === 'error').slice(0, 25); const codes = [...new Set(failed.map((it) => it.code))];
        if (!codes.length || dr.dead || deadline.closing() || dr.credits + compsetCredits(drc, codes.length) > creditCap) continue;
        try { const again = new Map(((await dr.compset({ chain: drc, codes, checkIn, nights, adults })).json?.hotels || []).map((x) => [x.code, x])); for (const it of failed) it.answer = again.get(it.code) || it.answer; } catch (e) { log.debug(e.message); if (codes.length === 1 && NOT_SOLD.test(e.message)) for (const it of failed) it.answer = { status: 'closed' }; }
    }
    // More hotels than the credits allow: every hotel has its member rate from the group call, the rest of the credits buys public rates
    if (wantPublic()) await shopEach(items.filter(({ shopped, answer: x, sum }) => !shopped && x?.status === 'available' && x.lowest?.bar == null && x.lowest?.member != null && DR_MEMBER_ONLY.has(DR_CHAINS[sum.chain])).slice(0, Math.max(0, Math.floor(creditCap - dr.credits))));
    for (const it of items) {
        const x = it.answer; if (it.sum.chainApiStatus) continue;
        if (!x) { it.sum.chainApiStatus = it.asked ? 'not_found' : 'skipped'; continue; }
        const drc = DR_CHAINS[it.sum.chain]; const lo = x.lowest || {}; const rates = [perNightRate(drc, lo, x.currency, nights)];
        if (lo.bar != null && lo.member != null && lo.member < lo.bar) rates.push(perNightRate(drc, { member: lo.member, member_after_tax: lo.member_after_tax }, x.currency, nights));
        if (x.status !== 'available' || !rates.some((r) => r.total || r.base)) { it.sum.chainApiStatus = x.status === 'available' ? 'not_found' : x.status || 'not_found'; continue; }
        if (!x.currency) { it.sum.chainApiStatus = 'error'; it.sum.publicRateBought = false; log.warning(`chain API: no currency for ${it.code}, its price is not used`); continue; } // a number without a currency is no price
        it.sum.chainApiStatus = 'ok';
        for (const note of it.notes || []) if (it.out.includes(note)) it.out.splice(it.out.indexOf(note), 1); // why the website gave nothing no longer matters
        for (const { member, base: perNightBase, total: perNight } of rates) {
            if (!(perNight || perNightBase)) continue;
            let row = makeRate({ ...it.base, hotelName: it.sum.googleEntityName, source: 'chain_api', engine: 'directrate', provider: `${chainName[it.sum.chain]} (brand-direct)`,
                ratePlan: member ? 'lowest member rate' : 'lowest public rate', memberRate: member, priceBeforeTax: perNightBase != null ? perNightBase * nights : null,
                taxesAndFees: perNightBase != null && perNight != null ? (perNight - perNightBase) * nights : null,
                priceTotalInclTax: perNight != null ? perNight * nights : null, pricePerNightInclTax: perNight, currencyReturned: x.currency || null });
            if (row.currencyReturned && row.currencyReturned.toUpperCase() !== currency.toUpperCase()) {
                const fx = await fxRate(row.currencyReturned, currency).catch(() => null); if (fx) row = applyFx(row, fx, currency);
            }
            it.out.push(row); it.sum.chainApiCurrency = row.currencyReturned;
            const value = row.priceTotalInclTax ?? row.priceBeforeTax; const basis = row.priceTotalInclTax != null ? 'inclTax' : 'beforeTax';
            // What members pay is never shown as the hotel's public price
            if (member) { it.sum.lowestMember = value; it.sum.chainApiBasis ||= basis; } else { it.sum.chainApiOfficial = value; it.sum.chainApiBasis = basis; it.sum.chainInCurrency = basis !== 'inclTax' ? null : row.currencyReturned.toUpperCase() === currency.toUpperCase() ? value : row.priceTotalConverted ?? null; }
        }
    }
    if (dr.dead) log.warning(`chain API: left out for the rest of the run (${dr.dead})`);
    for (const it of items) {
        it.sum.chainApiStatus = it.sum.chainApiStatus || 'skipped';
        try { await it.finish(); } catch (e) { log.exception(e, `not delivered: ${it.sum.hotelKey}`); }
    }
    log.info(`chain API: ${items.length} hotels, credits used so far ${dr.credits}`);
}

// Chains without one hotel of their own in the place, told after the hotel pages were read: a hotel can still turn up next to
// another one, and search hits can all turn out to be look-alikes. All chains asked = one row per place.
const chainSeen = new Set(); // chain|location with at least one hotel of its own
async function reportEmptyChains() {
    const { checkIn } = day();
    for (const loc of locs) {
        const none = chainList.filter((c) => !chainSeen.has(`${c.id}|${loc}`) && !enumState.broken.has(`${c.id}|${loc}`)); if (!none.length) continue;
        const row = (hotelKey, input, message) => makeError({ hotelKey: `${hotelKey}|${loc}`.toLowerCase(), input: `${input} @ ${loc}`, checkIn, code: 'chain_not_found_on_google', message });
        await push(everyChain ? row('all', 'all', `Google shows no hotels of these chains in "${loc}": ${none.map((c) => c.name).join(', ')}.`) : none.map((c) => row(c.id, c.name, `Google shows no hotel of this chain in "${loc}": ${c.name}.`)));
    }
}
// Time is up, or nobody sells rooms on this date: say so for every hotel that was not read, never end silently.
async function notRead(jobs, nobodySells = false) {
    if (nobodySells) gstats.notSold = (gstats.notSold || 0) + jobs.length; else gstats.notRead += jobs.length;
    const [code, message] = nobodySells ? ['no_prices_for_date', '100 hotels were read for this date and no seller showed a price, so this hotel was not read. Nothing was charged for it. Try a nearer date, another currency or another number of nights.']
        : ['time_limit', 'The run time limit came before this hotel was read. Nothing was charged for it. Raise the timeout or ask for fewer hotels or dates per run.'];
    await push(jobs.map(({ day: { checkIn }, item: h }) => {
        const input = typeof h === 'string' ? h : (h.name || h.input || h.url || h.key);
        return makeError({ hotelKey: h.key ? keyOf(h) : String(input).toLowerCase(), input, checkIn, code, message });
    }));
}
const jobKey = ({ day: d, item: h }) => (h?.key ? stayKey(keyOf(h), d) : null);
// items: hotels of the current date, or jobs { day, item } of several dates. The list can grow while it is read (hotels found next to others).
async function runPool(items, fn) {
    const job = (x) => (x?.day ? x : { day: mainDay, item: x });
    const work = async (list, from = 0) => {
        let i = from; const skipped = []; // dates on which nobody sells rooms
        await Promise.all(Array.from({ length: Math.min(maxConcurrency, list.length - from) }, async () => {
            while (i < list.length && !halted() && !deadline.closing()) {
                const j = job(list[i++]);
                if (done.has(jobKey(j))) continue;
                if (j.day.brake.on) { skipped.push(j); continue; }
                const h = j.item;
                try { await jobDay.run(j.day, () => fn(h)); } catch (e) {
                    log.exception(e, `item failed: ${JSON.stringify(h)}`);
                    await push(makeError({ hotelKey: String(h.key || h), input: String(h.name || h), checkIn: j.day.checkIn, code: 'error', message: e.message })).catch(() => {});
                }
                gstats.seen++;
            }
        }));
        const unsold = skipped.filter((j) => !done.has(jobKey(j))); if (unsold.length && !halted()) await notRead(unsold, true);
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
    const left = [...items.slice(next), ...again.slice(readTwice)].map(job).filter((j) => !done.has(jobKey(j)));
    if (left.length && !halted() && deadline.closing()) await notRead(left);
}

const seenInput = new Set();
// The same address given twice is read once, and the one that carries a hotel name wins
const list = hotels.filter(Boolean).map((x) => ({ x, ...readHotelInput(x) })).filter((x) => x.text).sort((a, b) => !!b.hint - !!a.hint).filter(({ hotelKey }) => !seenInput.has(hotelKey) && seenInput.add(hotelKey)).map(({ x }) => x);
const locs = locations.map((x) => String(x).trim()).filter(Boolean);
const wantChains = chains.filter(Boolean).length > 0 || locs.length > 0;
if (!list.length && !wantChains) await badInput('give "hotels", or "chains" with "locations".');
if (locs.length > 5) await badInput(`${locs.length} locations given, at most 5 per run. Start one run for each group of 5.`);
if (wantChains && !locs.length) await badInput('chain mode needs "locations", for example ["Dubai", "Riyadh"].');
let chainList = [];
try { chainList = wantChains ? resolveChains(chains) : []; } catch (e) { await badInput(e.message); }
const everyChain = chainList.length === CHAIN_IDS.length;
log.info(`hotels=${list.length} chains=${chainList.map((c) => c.id).join(',') || '-'} locations=${locs.join('|') || '-'} stay=${mainDay.checkIn}..${mainDay.checkOut} adults=${adults} children=${childrenAges.length} google=${includeGoogle}/${googleMode} proxy=${http.hasProxy}`);
// Google entity keys / Google Hotels entity URLs in "hotels" go straight to the hotel's Prices page (stable for monitoring)
const entityOf = (x) => { const m = String(typeof x === 'string' ? x : x.url || '').trim().match(/^google:(C[\w-]{9,})$|\/travel\/hotels\/entity\/(C[\w-]{9,})/); return m ? (m[1] || m[2]) : null; };
const entityItems = list.filter((x) => entityOf(x)).map((x) => ({ key: entityOf(x), name: null, chain: null, location: null, input: String(typeof x === 'string' ? x : x.url) }));
const plainList = list.filter((x) => !entityOf(x));
let chainHotels = null;
log.info(`dates=${DATES.length} (${DATES[0]}..${DATES[DATES.length - 1]}), nights=${nights}`);

// Last line of the run, also used when the time is almost up
const ending = () => `${gstats.priced} of ${gstats.stays} hotel-stays priced${gstats.notRead ? `; ${gstats.notRead} not read because of the run time limit, raise the timeout for more` : ''}${gstats.notSold ? `; ${gstats.notSold} not read because nobody sells rooms on that date` : ''}${gstats.tripped ? '; stopped early because Google blocked too many requests' : (gstats.sorry ? `; ${gstats.sorry} Google requests blocked` : '')}${stopAll ? '; charge limit reached' : ''}${enumState.full.size ? `; hotel list cut at maxHotelsPerChainLocation=${maxHotelsPerChainLocation} for ${[...enumState.full].join(', ')}` : ''}`;
if (deadline.hardStopInMs) setTimeout(async () => {
    log.warning('The run time limit is almost reached: ending now with what was read.');
    await leave(); await Actor.exit(`${ending()}; the run time limit was reached, raise the timeout for more`);
}, deadline.hardStopInMs).unref();
setInterval(() => { if (!halted() && (gstats.seen || enumState.found)) Actor.setStatusMessage(gstats.seen ? `${gstats.stays} hotel-stays read, ${gstats.priced} priced so far` : `Searching: ${enumState.found?.size || 0} hotels found so far`).catch(() => {}); }, 30000).unref();
// A bug in one place must not throw away the hotels already read
process.on('unhandledRejection', (e) => log.exception(e instanceof Error ? e : new Error(String(e)), 'unexpected error, the run goes on'));

const share = createShare({ openStore: () => Actor.openKeyValueStore(storeName(Actor.getEnv().actorId)), runId: Actor.getEnv().actorRunId || process.pid, onCount: (n) => http.share(n), log });
if (http.hasProxy || process.env.TEST_SHARE) await share.start();
// Hotels given by the user: the first date of every hotel comes first, because it finds the hotel for the other dates. Then all other dates in one queue.
const given = [...plainList, ...entityItems]; const isEntity = new Set(entityItems);
const readGiven = (jobs) => runPool(jobs, (h) => (isEntity.has(h) ? processChainHotel(h) : processHotel(h)));
if (given.length) {
    const jobs = [...days.values()].flatMap((d) => given.map((item) => ({ day: d, item })));
    for (const part of [jobs.slice(0, given.length), jobs.slice(given.length)]) {
        if (!part.length || halted()) break;
        try { await readGiven(part); } catch (e) {
            log.exception(e, 'unexpected error, the run goes on');
            await push(makeError({ hotelKey: 'run', input: 'hotels', checkIn: part[0].day.checkIn, code: 'error', message: `Not every hotel was read: ${e.message}` })).catch(() => {});
        }
    }
}
for (const d of DATES) {
    if (halted()) break;
    mainDay = days.get(d);
    try {
        if (wantChains) {
            const before = chainHotels || !state.listed ? null : await saved('HOTELS');
            if (before) { // list saved before a restart
                chainHotels = before.hotels;
                enumState.found = new Map(chainHotels.map((h) => [h.key, h])); enumState.wanted = new Set(chainList.map((c) => c.id));
                for (const h of chainHotels) { const k = `${h.chain}|${h.location}`; enumState.perCL.set(k, (enumState.perCL.get(k) || 0) + 1); if (h.listed) enumState.listed.add(k); }
                for (const [k, v] of before.areas || []) areas.set(k, v);
            }
            if (!chainHotels) {
                if (childrenAges.length) log.warning('Chain mode uses Google prices: adults only, children ignored.');
                chainHotels = await enumerateChainHotels(chainList, locs);
                if (halted()) break; // half a list is not worth saving
                // A list cut by the time limit or by blocks is not kept: a run started again searches again
                if (!enumState.cut) { await saveHotels(); state.listed = true; await saveState(); }
                log.info(`estimated Google requests: ≈${chainHotels.filter((h) => !h.listed).length * DATES.length} hotel pages for ${DATES.length} date(s)`);
            }
            await runPool(chainHotels, processChainHotel);
            if (d === DATES[0] && !halted() && !deadline.closing() && !gstats.tripped && !mainDay.brake.on) await reportEmptyChains();
        }
        if (dr && deferred.length && !leaving) await drFill();
    } catch (e) {
        log.exception(e, `unexpected error on ${d}, the run goes on`);
        await push(makeError({ hotelKey: 'run', input: d, checkIn: d, code: 'error', message: `Not every hotel was read for this date: ${e.message}` })).catch(() => {});
    }
}
await browser.close(); await saveState(); if (!leaving) await share.stop();
if (leaving) { log.info('Waiting for the move to the other server.'); await new Promise((r) => setTimeout(r, Actor.isAtHome() ? 15000 : 10)); await Actor.reboot(); if (Actor.isAtHome()) await new Promise((r) => setTimeout(r, 300000)); }
if (dr && input.trackChainApiUsage) await recordUsage(dr, dr.credits).catch((e) => log.warning(`chain API usage: ${e.message}`));
gstats.ms.sort((a, b) => a - b); const seconds = (q) => ((gstats.ms[Math.ceil(gstats.ms.length * q) - 1] || 0) / 1000).toFixed(1);
if (ba) log.info(`booking service: ${bookingAnswers.size} hotel-stays asked, ${ba.credits} credits used${ba.left == null ? '' : `, ${ba.left} left`}${ba.dead ? `; left out for the rest of the run (${ba.dead})` : ''}`);
log.info(`google requests=${gstats.req} blocked=${gstats.sorry} retried=${gstats.retries} asked_twice=${gstats.twice} skipped_outside_location=${gstats.skipped || 0} unfinished=${unfinished} finished_on_retry=${finished} seconds per page (half / 9 of 10 / slowest)=${[0.5, 0.9, 1].map((q) => seconds(q)).join('/')} slow_addresses_swapped=${addresses.swapped}`);
if (symbols.size) log.debug(`currency symbols seen: ${[...symbols].join(' ')}`);
if (layout.broken) await Actor.fail('Google changed its hotel page and this version cannot read it. Nothing was charged for the hotels that were not read. Please report it on the Issues page and try again later.');
await Actor.exit(ending());
