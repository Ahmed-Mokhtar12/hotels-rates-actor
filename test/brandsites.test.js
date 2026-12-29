// Readers of the brands' own websites, on answers saved from the sites on 29 Dec 2026.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as fourseasons from '../src/engines/fourseasons.js';
import * as siteminder from '../src/engines/siteminder.js';
import { createBrowser } from '../src/browser.js';
import { BlockedError } from '../src/http.js';
import * as travelodge from '../src/engines/travelodge.js';
import * as ihotelier from '../src/engines/ihotelier.js';
import * as mandarin from '../src/engines/mandarin.js';
import * as langham from '../src/engines/langham.js';
import * as hworld from '../src/engines/hworld.js';
import * as bestwestern from '../src/engines/bestwestern.js';
import * as rosewood from '../src/engines/rosewood.js';
import * as aman from '../src/engines/aman.js';
import { freeCancel } from '../src/engines/rateterms.js';
import { targetFromUrl } from '../src/detect.js';
import { noPriceReason, stayStatus } from '../src/schema.js';

const saved = (f) => JSON.parse(readFileSync(new URL(`./fixtures/${f}.json`, import.meta.url), 'utf8'));
const rooms = saved('rosewood_rooms'); const rates = saved('aman_rates'); const today = '2026-12-29';
const stay = { checkIn: '2027-03-10', checkOut: '2027-03-12', adults: 2, childrenAges: [], today };
const answer = (status, data) => ({ http: { request: async (url) => { answer.url = url; return { status, data, text: JSON.stringify(data) }; } } });

test('hotel pages of the brands lead to their readers', () => {
    assert.deepEqual(targetFromUrl('https://www.rosewoodhotels.com/en/doha?utm_source=google'), { engine: 'rosewood', code: 'doha' });
    assert.equal(targetFromUrl('https://www.rosewoodhotels.com/zh-cn/hotel-de-crillon/overview').code, 'hotel-de-crillon');
    assert.equal(targetFromUrl('https://www.rosewoodhotels.com/en/the-carlyle-new-york').code, 'the-carlyle-new-york');
    for (const u of ['https://www.rosewoodhotels.com/en/offers', 'https://www.rosewoodhotels.com/', 'https://rosewoodhotels.com.example.org/en/doha', 'https://www.rosewoodhotels.com/en/constructor']) assert.equal(targetFromUrl(u), null, u);
    assert.deepEqual(targetFromUrl('https://www.aman.com/hotels/aman-venice'), { engine: 'aman', code: 'aman-venice' });
    assert.equal(targetFromUrl('https://www.aman.com/resorts/amanpuri/dining').code, 'amanpuri');
    assert.equal(targetFromUrl('https://www.aman.com/stories'), null);
});

test('rosewood: the hotel\'s own currency and the full price with taxes, not the converted one', () => {
    const { rows } = rosewood.parseRooms(rooms.crillon, stay);
    const flexible = rows.find((r) => r.ratePlan === 'Flexible Rate');
    assert.equal(flexible.currency, 'EUR'); assert.equal(flexible.priceTotalInclTax, 4463.72); assert.ok(Math.abs(flexible.priceBeforeTax - 4400) < 0.01); assert.equal(flexible.refundable, true);
    assert.equal(rows.find((r) => r.ratePlan === 'Advance Purchase').refundable, false);
    const ny = rosewood.parseRooms(rooms.carlyle, stay).rows.find((r) => r.ratePlan === 'Flexible Rate');
    assert.equal(ny.priceTotalInclTax, 3564.24); assert.ok(Math.abs(ny.taxesAndFees - 464.24) < 0.01);
});

test('rosewood: prices of other dates and rooms that are gone are never used', async () => {
    const other = await rosewood.fetchRates({ code: 'hotel-de-crillon' }, { ...stay, checkIn: '2027-03-11' }, answer(200, rooms.crillon));
    assert.equal(other.status, 'unparseable'); assert.equal(other.rows.length, 0);
    const gone = structuredClone(rooms.crillon); for (const r of gone.rooms) r.availability.available = false;
    assert.equal((await rosewood.fetchRates({ code: 'hotel-de-crillon' }, stay, answer(200, gone))).status, 'no_availability');
    assert.equal((await rosewood.fetchRates({ code: 'london' }, stay, answer(422, { errorCode: 'MINIMUM_STAY_NOT_MET' }))).status, 'min_stay');
    assert.equal((await rosewood.fetchRates({ code: 'dubai' }, stay, answer(404, {}))).status, 'not_on_sale');
    assert.equal((await rosewood.fetchRates({ code: 'london' }, stay, answer(200, null))).status, 'unparseable');
    assert.equal((await rosewood.fetchRates({ code: 'london' }, { ...stay, childrenAges: [5] }, answer(200, rooms.crillon))).status, 'children_not_supported');
});

test('aman: total of the whole stay with service charge and taxes', async () => {
    const [row] = aman.parseRates(rates.amanpuri, { ...stay, checkOut: '2027-03-13' });
    assert.equal(row.priceTotalInclTax, 7656.15); assert.equal(row.priceBeforeTax, 6450); assert.equal(row.currency, 'USD'); assert.equal(row.refundable, true);
    const tokyo = aman.parseRates(rates.janu, stay);
    assert.deepEqual([tokyo[0].priceTotalInclTax, tokyo[0].currency, tokyo[0].mealPlan, tokyo[0].refundable], [481500, 'JPY', 'breakfast', true]);
    assert.equal(tokyo[2].refundable, false);
    const net = { http: { request: async (url) => ({ status: 200, data: /rates\?/.test(url) ? rates.newyork : /rooms\?/.test(url) ? { rooms: [{ code: 'ADSK', name: 'Deluxe Suite 56th Street' }] } : { name: 'Aman New York' } }) } };
    const r = await aman.fetchRates({ code: 'aman-new-york' }, stay, net);
    assert.deepEqual([r.status, r.hotelName, r.rows[0].roomName, r.rows[0].priceTotalInclTax], ['ok', 'Aman New York', 'Deluxe Suite 56th Street', 6102.76]);
    assert.equal((await aman.fetchRates({ code: 'amangiri' }, stay, answer(200, []))).status, 'no_availability'); assert.match(answer.url, /from=03%2F10%2F2027&to=03%2F12%2F2027&adults=2/);
});

const usd = (n, x) => ({ amount: { withDecimal: String(n) }, currency: 'USD', usdAmount: n, ...x });
const fsPage = (over = {}, offer = {}) => ({ hotelOptions: [{ propertyName: 'London at Park Lane', allInPricing: true, searchResults: [{ roomCategories: [{ roomCustTypes: [{ name: 'Superior Room', bedCustTypes: [{ description: 'One king bed', offers: [
    { title: 'Room Rate', cancellationBy: '2027-03-09T15:00:00+00:00', totalPriceIncludingTaxesFees: usd(3600), priceExcludingTaxesFees: { amount: { withDecimal: '1000' }, currency: 'GBP', usdAmount: 1250 }, ...offer }] }] }] }] }], ...over }] });
const chrome = (answers, status = 200) => ({ browser: { read: async (url) => { chrome.urls.push(url); return { status, answers: typeof answers === 'function' ? answers(url) : answers }; } }, currency: 'USD' });
chrome.urls = [];

test('four seasons: hotel currency, tax words of the site, and the dates the page asked for', async () => {
    const asked = { sent: '{"checkInDate":"2027-03-10","checkOutDate":"2027-03-12"}' };
    const r = await fourseasons.fetchRates({ code: 'london' }, stay, chrome({ asked, offers: { data: fsPage() } }));
    assert.deepEqual([r.status, r.hotelName, r.currency, r.rows[0].priceTotalInclTax, r.rows[0].priceBeforeTax, r.rows[0].refundable], ['ok', 'Four Seasons London at Park Lane', 'GBP', 2880, null, true]);
    const net = fourseasons.parseOffers(fsPage({ allInPricing: false }, { priceExcludingTaxesFees: usd(1700) }), stay)[0];
    assert.deepEqual([net.priceTotalInclTax, net.priceBeforeTax, net.currency], [null, 3600, 'USD']); // tax comes at checkout: never shown as a total with tax
    assert.equal(fourseasons.parseOffers(fsPage({}, { title: 'Residents Rate' }), stay)[0].priceCondition, 'condition_unknown');
    const other = { sent: '{"checkInDate":"2027-03-11","checkOutDate":"2027-03-13"}' };
    assert.equal((await fourseasons.fetchRates({ code: 'london' }, stay, chrome({ asked: other, offers: { data: fsPage() } }))).status, 'unparseable');
    assert.equal((await fourseasons.fetchRates({ code: 'london' }, stay, chrome({}))).status, 'unparseable');
    assert.equal((await fourseasons.fetchRates({ code: 'london' }, stay, chrome({ asked, offers: { data: fsPage({ searchResults: [] }) } }))).status, 'no_availability');
    assert.equal(fourseasons.parseTarget('https://www.fourseasons.com/find_a_hotel_or_resort/'), null);
    assert.equal(fourseasons.parseTarget('https://www.fourseasons.com/dubaijb/accommodations/').code, 'dubaijb');
});

const quote = (amount, net, gross, x = {}) => ({ roomRateId: '7', available: 3, errors: [], price: { amount, tax: gross - net }, summary: { price: { amount, net, gross } }, ...x });
const smPage = (from, quotes) => (url) => {
    const u = new URL(url); const v = { currencyFrom: from, currencyTo: u.searchParams.get('currency'), checkInDate: u.searchParams.get('checkInDate'), checkOutDate: u.searchParams.get('checkOutDate'), adults: 2 };
    return { settings: { data: { data: { settings: { name: 'Modern Hotel' } } } }, roomTypes: { data: { data: { roomTypes: [{ uuid: '1', name: 'King ', rates: [{ uuid: '7', name: 'Flexible', breakfastIncluded: true }] }] } } },
        quotes: { url: `https://direct-book.com/api/graphql?operationName=quoteSets&variables=${encodeURIComponent(JSON.stringify(v))}`, data: { data: { quoteSets: [{ roomTypeId: '1', quotes }] } } } };
};

test('siteminder: asks again in the hotel\'s own currency and skips rates that are gone', async () => {
    chrome.urls = [];
    const r = await siteminder.fetchRates({ code: 'aed-hotel', url: 'https://direct-book.com/properties/aed-hotel' }, stay, chrome(smPage('AED', [quote(382, 311.84, 382), quote(200, 160, 200, { available: 0 })])));
    assert.deepEqual([r.status, r.currency, r.rows.length, chrome.urls.length], ['ok', 'AED', 1, 2]); assert.match(chrome.urls[1], /currency=AED/);
    assert.deepEqual([r.rows[0].roomName, r.rows[0].ratePlan, r.rows[0].priceTotalInclTax, r.rows[0].taxesAndFees, r.rows[0].mealPlan], ['King', 'Flexible', 382, 70.16, 'breakfast']);
    const onTop = await siteminder.fetchRates({ code: 'usd-hotel', url: 'https://direct-book.com/properties/usd-hotel' }, stay, chrome(smPage('USD', [quote(100, 100, 112)])));
    assert.deepEqual([onTop.rows[0].priceBeforeTax, onTop.rows[0].priceTotalInclTax], [100, 112]);
    const gone = await siteminder.fetchRates({ code: 'usd-hotel', url: 'https://direct-book.com/properties/usd-hotel' }, stay, chrome(smPage('USD', [quote(100, 100, 112, { available: 0 })])));
    assert.equal(gone.status, 'no_availability');
    assert.equal((await siteminder.fetchRates({ code: 'x', url: 'https://direct-book.com/properties/x' }, stay, chrome({}))).status, 'unparseable');
});

test('chrome: one page at a time, a refusal ends the visit, a page without prices ends after the time limit', async () => {
    let now = 0; let most = 0; let closed = 0; let opened = 0; let contexts = 0;
    const launch = (main, calls) => async () => ({ close: async () => { closed++; }, newContext: async () => { contexts++; return { newPage: async () => {
        now++; opened++; most = Math.max(most, now); let on;
        return { on: (_, f) => { on = f; }, close: async () => { now--; }, url: () => 'https://hotel.example/', title: async () => 'Hotel', goto: async () => {
            for (const [url, status, data] of calls) await on({ status: () => status, json: async () => data, request: () => ({ url: () => url, method: () => 'GET', resourceType: () => 'fetch', postData: () => null }) });
            return { status: () => main };
        } };
    } }; } });
    const wants = { wants: { prices: (u) => u.endsWith('/prices') }, timeoutMs: 40 };
    const good = createBrowser({ minDelayMs: 0, launch: launch(200, [['https://hotel.example/prices', 200, { a: 1 }]]) });
    const all = await Promise.all([1, 2, 3].map(() => good.read('https://hotel.example/', wants)));
    assert.deepEqual([all[2].answers.prices.data.a, most, now, good.visits, contexts], [1, 1, 0, 3, 1]); await good.close(); assert.equal(closed, 1);
    opened = 0;
    for (const b of [createBrowser({ minDelayMs: 0, launch: launch(403, []) }), createBrowser({ minDelayMs: 0, launch: launch(200, [['https://hotel.example/prices', 429, null]]) })]) await assert.rejects(b.read('https://hotel.example/', wants), (e) => e instanceof BlockedError);
    assert.equal(opened, 2); assert.equal(now, 0); // each refusal was one visit, no second try
    // Visits already waiting in line when the site refuses are called off; another site is still read
    opened = 0; const line = createBrowser({ minDelayMs: 0, launch: launch(403, []) });
    const waiting = await Promise.allSettled([1, 2, 3, 4].map((i) => line.read(`https://${i === 4 ? 'other.example' : `h${i}.hotel.example`}/`, wants)));
    assert.ok(waiting.every((x) => x.reason instanceof BlockedError)); assert.equal(opened, 2);
    const empty = await createBrowser({ minDelayMs: 0, launch: launch(200, []) }).read('https://hotel.example/', wants); assert.deepEqual(empty.answers, {});
});

test('free cancellation is read from the words of the hotel', () => {
    const at = (text, checkIn = '2027-03-10') => freeCancel(text, checkIn, today);
    assert.equal(at('Reservations are Non-cancelable and deposit is Non-refundable'), false);
    assert.equal(at('Cancellation within 30 days prior to arrival will incur 50% penalty'), true);
    assert.equal(at('Cancellation within 30 days prior to arrival will incur 50% penalty', '2027-01-10'), false);
    assert.equal(at('Cancel before 18:00EST two days prior to arrival to avoid one night penalty', '2027-01-10'), true);
    assert.equal(at('Cancellation between 15 days and the day before arrival will incur 50% charge', '2027-01-05'), false);
    assert.equal(at('Reservations must be cancelled by 12am local hotel time 15day prior to arrival', '2027-01-05'), false);
    assert.equal(at('Ask the hotel'), null); assert.equal(at(null), null);
});

test('without prices from Google the reason tells what the hotel\'s own website did', () => {
    assert.match(noPriceReason({ googleStatus: 'not_used', directStatus: 'blocked' }), /refuses automatic reading/);
    assert.equal(stayStatus({ googleStatus: 'not_used', directStatus: 'engine_unsupported' }), 'not_read');
    assert.equal(stayStatus({ googleStatus: 'not_used', directStatus: 'min_stay' }), 'no_price');
    assert.equal(noPriceReason({ googleStatus: 'not_used', directStatus: 'ok', lowestDirect: 5 }), null);
});

test('travelodge: the stay in the page must be the stay asked, prices are read from the page itself', async () => {
    const page = (x = {}) => `<script>rebaseObj.cardRates = ${JSON.stringify({ hotel: { arrivalDate: '2027-03-10', departureDate: '2027-03-12', currency: 'GBP', hotelInfo: { title: 'London {City} "Road"' },
        rooms: [{ roomGuests: '2 adults', roomType: [{ roomFullName: 'Double Room', rates: [{ name: 'Lowest Rate', intro: 'Non refundable. No changes', availability: 4, price: { value: '190.98' } }, { name: 'Flexible Rate', intro: 'Fully refundable and amendable, up until noon', availability: 9, price: { value: '213.98' } }, { name: 'Semi-Flex Rate', availability: 0, price: { value: '200.98' } }] }] }], ...x } })}; var b = {};</script>`;
    const http = (html, status = 200) => ({ http: { request: async (url) => { http.url = url; return { status, text: html }; } } }); const t = travelodge.parseTarget('https://www.travelodge.co.uk/hotels/340/London-City-Road-hotel');
    const r = await travelodge.fetchRates(t, stay, http(page()));
    assert.match(http.url, /hotels\/340\/London-City-Road-hotel\?checkIn=10\/03\/2027&checkOut=12\/03\/2027&rooms\[0\]\[adults\]=2/);
    assert.deepEqual([r.status, r.currency, r.hotelName, r.rows.map((x) => [x.priceTotalInclTax, x.refundable, x.roomsLeft])], ['ok', 'GBP', 'London {City} "Road"', [[190.98, false, 4], [213.98, true, 9]]]);
    assert.equal((await travelodge.fetchRates(t, stay, http(page({ arrivalDate: '2027-03-11' })))).status, 'unparseable');
    assert.equal((await travelodge.fetchRates(t, stay, http(page({ rooms: [] })))).status, 'no_availability');
    assert.equal((await travelodge.fetchRates(t, stay, http('<html></html>'))).status, 'unparseable');
    assert.equal((await travelodge.fetchRates(t, stay, http('', 404))).status, 'engine_not_found');
    assert.equal(travelodge.parseTarget('https://www.travelodge.co.uk/search/results'), null);
});

test('ihotelier: FIVE and Rove pages lead to their booking numbers, prices come in the hotel\'s own currency', async () => {
    const codeOf = (u) => ihotelier.parseTarget(u)?.code;
    assert.deepEqual(['https://palmjumeirah.fivehotelsandresorts.com/', 'https://www.rovehotels.com/en/hotels/rove-city-walk/', 'https://reservations.travelclick.com/98765?x=1', 'https://www.rovehotels.com/en/hotels/constructor/', 'https://www.rovehotels.com/en/offers', 'https://careers.fivehotelsandresorts.com/'].map(codeOf), ['103185', '114050', '98765', undefined, undefined, undefined]);
    const product = (total, x = {}) => ({ productId: 'P', isAvailable: true, type: 'RACK', quantityRemaining: 3, nightlyRates: [{ date: '2027-03-10' }, { date: '2027-03-11' }], total: { amountBeforeTaxRoom: total - 20, taxAmountTotal: 20, amountAfterTaxRoom: total }, ...x });
    const sent = []; const site = (code, products) => ({ httpDirect: { request: async (url, o) => { sent.push([url, JSON.parse(o.body)]);
        return { status: 200, data: { hotelCode: Number(code), roomStays: [{ roomtypes: [{ roomName: 'Rover Room ', products }], rateplans: [{ rateplanId: 'P', ratePlanName: 'Flexible with Breakfast', cancellationPolicy: { cancellationDeadlines: [{ deadLineDate: '2027-03-09' }] } }] }] } }; } }, currency: 'USD' });
    const ask = (code, products, s = {}, answered = code) => ihotelier.fetchRates({ code, host: 'reservations.travelclick.com' }, { ...stay, nights: 2, ...s }, site(answered, products));
    const r = await ask('106961', [product(120), product(90, { isAvailable: false })]);
    assert.deepEqual([r.status, r.currency, r.hotelName, r.rows.length], ['ok', 'AED', 'Rove Downtown Dubai', 1]); assert.match(r.bookingUrl, /106961\?datein=03\/10\/2027&dateout=03\/12\/2027.*currency=AED/);
    assert.deepEqual([sent[0][1].currencyCode, sent[0][1].roomStay.startDate, sent[0][1].roomStay.guestCount.adults], ['AED', '2027-03-10', 2]);
    assert.deepEqual([r.rows[0].roomName, r.rows[0].priceTotalInclTax, r.rows[0].priceBeforeTax, r.rows[0].taxesAndFees, r.rows[0].refundable, r.rows[0].mealPlan], ['Rover Room', 120, 100, 20, true, 'breakfast']);
    assert.equal((await ask('114979', [product(120)])).currency, 'CHF');
    assert.equal((await ask('106961', [product(120, { nightlyRates: [{ date: '2027-03-11' }] })])).status, 'unparseable'); // another stay
    assert.equal((await ask('106961', [product(120)], {}, '103185')).status, 'unparseable'); // another hotel
    assert.equal((await ask('106961', [])).status, 'no_availability');
    assert.equal((await ask('106961', [], { childrenAges: [5] })).status, 'children_not_supported');
    assert.equal((await ask('98765', [product(120)])).status, 'engine_unsupported'); // its currency is not known
});

test('mandarin, langham, h world: hotel pages lead to the hotel numbers, other pages to nothing', () => {
    const is = (u) => { const t = targetFromUrl(u); return t && `${t.engine} ${t.code}`; };
    assert.equal(is('https://www.mandarinoriental.com/en/riyadh/olaya?utm=1'), 'mandarin 30797');
    assert.equal(is('https://www.mandarinoriental.com/en/reservation#/booking?hotelCode=508&adultGuestCount=2'), 'mandarin 508');
    assert.equal(is('http://www.langhamhotels.com/en/the-langham/new-york/?htl=1'), 'langham 58742');
    assert.equal(is('https://www.cordishotels.com/en/hong-kong/'), 'langham 27421');
    assert.equal(is('https://hrewards.com/en/steigenberger-hotel-doha'), 'hworld 9010438');
    assert.equal(is('https://www.steigenberger.com/hotels/alle-hotels/katar/doha/steigenberger-hotel-doha'), 'hworld 9010438');
    for (const u of ['https://www.mandarinoriental.com/en/exceptional-homes/villa-o', 'https://www.langhamhotels.com/en/offers', 'https://hrewards.com/en/offers', 'https://hrewards.com/constructor', 'https://www.cordishotels.com/en/constructor/']) assert.equal(targetFromUrl(u), null, u);
});

const plain = (...answers) => { const sent = []; return { sent, httpDirect: { request: async (url, o) => { sent.push([url, JSON.parse(o.body)]); return { status: 200, data: answers[Math.min(sent.length, answers.length) - 1] }; } } }; };

test('mandarin: total of the stay with taxes; another stay or hotel is not a price', async () => {
    const night = (date) => ({ date, price: 100, taxes: 20, total: 120 });
    const data = (x = {}, r = {}) => ({ currencyCode: 'SAR', roomStays: [{ propertyID: '30797', title: 'King', rates: [{ title: 'Best Available Rate', itemName: 'Best Available Rate - 26BAR1', total: 240, restrictionPolicy: 'Cancellation must be made one day prior to arrival', nightlyRates: [night('3/10/2027'), night('3/11/2027')], ...r }], ...x }] });
    const ask = (d, s = {}) => mandarin.fetchRates({ code: '30797' }, { ...stay, nights: 2, ...s }, plain(d));
    const r = await ask(data()); const row = r.rows[0];
    assert.deepEqual([r.status, r.currency, r.hotelName], ['ok', 'SAR', 'Mandarin Oriental Al Faisaliah, Riyadh']);
    assert.deepEqual([row.ratePlan, row.priceTotalInclTax, row.priceBeforeTax, row.taxesAndFees, row.refundable, row.memberRate], ['Best Available Rate', 240, 200, 40, true, false]);
    assert.equal((await ask(data({}, { nightlyRates: [night('3/11/2027'), night('3/12/2027')] }))).status, 'unparseable');
    assert.equal((await ask(data({ propertyID: '508' }))).status, 'unparseable');
    assert.equal((await ask({ currencyCode: 'SAR', roomStays: [] })).status, 'no_availability');
    assert.equal((await ask({ countStays: 0, roomStays: null })).status, 'no_availability');
    assert.equal((await ask({ error: 'x' })).status, 'unparseable');
    assert.equal((await ask(data(), { childrenAges: [4] })).status, 'children_not_supported');
});

test('langham: point prices are skipped and member rates are marked', async () => {
    const rate = (code, total, date = '2027-03-10') => ({ code, amounts: { afterTaxTotal: total, beforeTaxTotal: total / 1.2, taxAndFeeTotal: total - total / 1.2 }, dailyCharges: [{ date }, { date: '2027-03-11' }], cancelPolicies: [{ description: 'Non-refundable' }] });
    const data = (...rates) => ({ data: { availability: { currency: 'GBP', rates: [{ code: 'A', name: 'It has to be Brilliant: Flexible Rate Offer' }, { code: 'M', name: 'Brilliant Member Rate - Flexible Rate' }, { code: 'P', name: 'Points' }], roomRates: rates.length ? [{ room: { name: 'Classic Twin', remainingCount: 2 }, rates }] : [] } } });
    const ask = (d) => langham.fetchRates({ code: '27406' }, { ...stay, nights: 2 }, plain(d));
    const r = await ask(data(rate('A', 1200), rate('M', 1100), rate('P', 0)));
    assert.deepEqual([r.status, r.currency, r.hotelName], ['ok', 'GBP', 'The Langham, London']);
    assert.deepEqual(r.rows.map((x) => [x.priceTotalInclTax, x.memberRate, x.refundable, x.roomsLeft]), [[1200, false, false, 2], [1100, true, false, 2]]);
    assert.equal((await ask(data(rate('A', 1200, '2027-03-11')))).status, 'unparseable');
    assert.equal((await ask(data())).status, 'no_availability');
});

test('h world: nightly averages become the stay total, and the room list counts as member price only', async () => {
    const rooms = [{ typeCode: 'JS', typeSaleName: 'Junior Suite', available: true, min_amnt_with_tax: 300, currencyCode: 'EUR' }, { typeCode: 'SUD', typeSaleName: 'Superior', available: true, min_amnt_with_tax: 174.84, currencyCode: 'EUR' }, { typeCode: 'X', available: false, min_amnt_with_tax: 10, currencyCode: 'EUR' }];
    const rates = [{ name: 'Non-Flex', avg_amnt_with_tax: 184.04, currencyCode: 'EUR', mealPlan: '', isMemberRate: false, cancellationPolicy: { cancellationPolicyCode: 'CNOP90PCT' } }, { name: 'H Rewards Flex', avg_amnt_with_tax: 207.05, currencyCode: 'EUR', mealPlan: 'BF', isMemberRate: true, cancellationPolicy: { cancellationPolicyCode: 'C06PMP1N' } }];
    const site = plain(rooms, rates); const r = await hworld.fetchRates({ code: '9005771' }, { ...stay, nights: 2 }, site);
    assert.equal(site.sent[1][1].roomTypeCode, 'SUD');
    assert.deepEqual([r.status, r.currency], ['ok', 'EUR']);
    assert.deepEqual(r.rows.map((x) => [x.roomName, x.priceTotalInclTax, x.memberRate, x.refundable, x.mealPlan]), [['Superior', 368.08, false, false, null], ['Superior', 414.1, true, true, 'breakfast'], ['Junior Suite', 600, true, null, null]]);
    assert.equal((await hworld.fetchRates({ code: '9005771' }, { ...stay, nights: 2 }, plain([]))).status, 'no_availability');
    assert.equal((await hworld.fetchRates({ code: '9005771' }, { ...stay, nights: 2 }, plain(rooms, []))).status, 'unparseable');
});

test('best western: the price comes in the hotel\'s own currency and says when tax is not in it', async () => {
    assert.equal(targetFromUrl('https://www.bestwestern.com/en_US/book/hotel-rooms.76941.html?iata=1').code, '76941');
    assert.equal(targetFromUrl('https://www.bestwestern.com/en_US/book/hotels-in-london/best-western-victoria-palace/propertyCode.83873.html').code, '83873');
    assert.equal(targetFromUrl('https://www.bestwestern.com/en-us/book/hotel/riyadh/best-western-premier-riyadh/76941').code, '76941');
    assert.equal(targetFromUrl('https://www.bestwestern.com/en_US/offers.html'), null);
    const answerFor = (resortId, own, taxIncluded, rooms) => { const sent = []; return { sent, httpDirect: { request: async (url, o) => {
        const { targetCurrency } = JSON.parse(o.body).variables.input; sent.push(targetCurrency); const k = targetCurrency === own ? 1 : 0.5;
        return { status: 200, data: { data: { getRoomsWithRatePlans: { resortId, exchangeRate: k === 1 ? null : { sourceCurrency: own, targetCurrency }, rooms: rooms || [{ additionalDescription: 'Standard Room ', roomDescrQualifier: { beddingCategory: '1 King Bed' }, ratePlans: [
            { rateCode: 'RACK', longName: 'Flexible Rate', taxIncluded, isMemberRate: false, dailyPriceMap: { '2027-03-10': 100 * k, '2027-03-11': 100 * k }, totalCostOfStay: 200 * k, totalCostOfStayWithTaxes: null, guarantee: { isFullyRefundable: true }, feeDisplayInfo: { hasFees: resortId === '10366', feeAmount: 30, feeName: 'RESORT FEE', includedInRate: false } }] }] } } } }; } } }; };
    const ask = (code, s) => bestwestern.fetchRates({ code }, { ...stay, nights: 2 }, s);
    const uk = answerFor('83873', 'GBP', true); let r = await ask('83873', uk);
    assert.deepEqual([r.status, r.currency, r.rows[0].priceTotalInclTax, r.rows[0].priceBeforeTax, r.rows[0].roomName, uk.sent], ['ok', 'GBP', 200, null, 'Standard Room, 1 King Bed', ['USD', 'GBP']]);
    await ask('83873', uk); assert.deepEqual(uk.sent, ['USD', 'GBP', 'GBP']); // the currency is remembered
    const us = answerFor('33102', 'USD', false); r = await ask('33102', us);
    assert.deepEqual([r.currency, r.rows[0].priceTotalInclTax, r.rows[0].priceBeforeTax, us.sent], ['USD', null, 200, ['USD']]);
    assert.equal((await ask('10366', answerFor('10366', 'USD', false))).rows[0].ratePlan, 'Flexible Rate (resort fee 30 USD not included)'); assert.equal(r.rows[0].ratePlan, 'Flexible Rate');
    assert.equal((await ask('29084', answerFor('33102', 'USD', false))).status, 'unparseable'); // another hotel
    assert.equal((await ask('29084', answerFor('29084', 'USD', false, []))).status, 'no_availability');
});
