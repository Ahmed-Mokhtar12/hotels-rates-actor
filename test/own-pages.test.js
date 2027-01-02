// Booking systems read in a normal Chrome since 2 Jan 2027. The data is cut from real answers of 10-12 March 2027.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as pegasus from '../src/engines/pegasus.js';
import * as hotelrunner from '../src/engines/hotelrunner.js';
import * as easyreservations from '../src/engines/easyreservations.js';
import * as istbooking from '../src/engines/istbooking.js';
import * as ihotelier from '../src/engines/ihotelier.js';
import { detect, targetFromUrl, scanHtml } from '../src/detect.js';
import { createBrowser } from '../src/browser.js';

const stay = { checkIn: '2027-03-10', checkOut: '2027-03-12', nights: 2, adults: 2, childrenAges: [], today: '2027-01-02' };
const page = (answers, html = '') => ({ browser: { read: async (url, o) => ({ status: 200, url, answers, shown: o.shown ? o.shown(html, answers) : null }) } });

test('each system knows its own addresses, and only those', () => {
    const at = (u) => { const t = targetFromUrl(u); return t && `${t.engine}:${t.code}`; };
    assert.equal(at('https://casablancahotel.book.pegsbe.com/?Lang=1'), 'pegasus:casablancahotel'); assert.equal(at('https://hotel-ibrahim-pasha.hotelrunner.com/bv3/search'), 'hotelrunner:hotel-ibrahim-pasha');
    assert.equal(at('https://www.hoteleasyreservations.it/herx?form=load&hotel=45&hlang=it'), 'easyreservations:45'); assert.equal(at('https://hotelamira.istbooking.com/?sr=1'), 'istbooking:hotelamira');
    assert.equal(at('https://reservations.royallancaster.com/17237?adults=2'), 'ihotelier:17237');
    for (const u of ['https://www.hotelrunner.com/', 'https://bv5.hotelrunner.com/main.js', 'https://images.istbooking.com/1/a.jpg', 'https://www.hoteleasyreservations.it/', 'https://reservations.hotel.com/rooms', 'https://www.pegsbe.com/']) assert.equal(at(u), null, u);
    assert.match(scanHtml('<a href="https://a-hotel.istbooking.com/">1</a><a href="https://b-hotel.istbooking.com/">2</a>').unsupported, /several hotels/);
});

test('pegasus: the whole stay with tax and fees, in the currency the answer itself proves', async () => {
    const room = (x = {}) => ({ name: 'Queen', defaultBedType: 'QU', priceByDefaultCurrency: 409.47, bedTypes: [{ bedTypeCode: 'QU', availableRooms: 17, isLoyaltyRate: false }], discountedAveragePriceByCurrency: { USD: { totalPriceAfterTax: 409.47 } },
        totalDiscountedPriceByCurrency: { USD: { totalPriceBeforeTax: 664, totalTaxDisplay: 154.95, totalPriceAfterTax: 818.95 } }, nightlyRates: [{ effectiveDate: '2027-03-10' }, { effectiveDate: '2027-03-11' }], lowestPricedRate: { policyDetails: { policies: [{ policyName: 'Prepay & Save', cancellationPolicyInfoList: [{ isCancellationAllowed: false }] }] } }, ...x });
    const ask = (rooms, q = {}) => pegasus.fetchRates({ code: 'hotelgiraffe' }, stay, page({ rooms: { url: `https://x/availableRooms?${new URLSearchParams({ arrivalDate: '2027-03-10', departureDate: '2027-03-12', numberOfAdults: '2', ...q })}`, data: { data: { availableRooms: rooms } } } }));
    const r = await ask([room()]); assert.equal(r.status, 'ok'); assert.equal(r.currency, 'USD'); assert.equal(r.rows[0].priceTotalInclTax, 818.95); assert.equal(r.rows[0].priceBeforeTax, 664); assert.equal(r.rows[0].refundable, false);
    assert.equal((await ask([])).status, 'no_availability'); assert.equal((await ask([room()], { arrivalDate: '2027-01-02' })).status, 'unparseable', 'the page asked for another stay');
    assert.equal((await ask([room({ priceByDefaultCurrency: 380 })])).status, 'unparseable', 'a converted amount is not the hotel\'s price'); assert.equal((await ask([room({ nightlyRates: [{ effectiveDate: '2027-03-10' }] })])).status, 'unparseable');
});

test('hotelrunner: the nights must add up, tax is in the price only when the hotel says so', async () => {
    const rooms = [{ id: 1, name: 'Double', availability: 7, available_rate_ids: [1, 2], rate_details: { 2: { name: 'Double', meal_plan: 'Bed and breakfast', refundable: true, non_refundable: false } } }]; const night = (amount) => ({ amount, variant_id: 2, presentation: 'Direct Booking Rate' });
    const ask = ({ price = 257.4, list = rooms, taxes = [{ included_in_price: true }], cur = 'EUR' } = {}) => hotelrunner.fetchRates({ code: 'h' }, stay, page({ store: { data: { name: 'Hotel Ibrahim Pasha', taxes_fees: taxes } },
        rooms: { url: 'https://x/a.json?checkin_date=2027-03-10&checkout_date=2027-03-12&total_adult=2', data: { available_room_types: list } }, ...(list.length ? { prices: { url: `https://x/p.json?currency=${cur}`, data: { sales_currency: 'EUR', prices: { 0: { a: { price, daily_prices: { '2027-03-10': night(128.7), '2027-03-11': night(128.7) } } } } } } } : {}) }));
    const r = await ask(); assert.equal(r.status, 'ok'); assert.equal(r.hotelName, 'Hotel Ibrahim Pasha'); assert.equal(r.rows[0].priceTotalInclTax, 257.4); assert.equal(r.rows[0].mealPlan, 'breakfast');
    assert.equal((await ask({ taxes: [{ included_in_price: true }, { included_in_price: false }] })).rows[0].priceBeforeTax, 257.4); assert.equal((await ask({ taxes: [] })).rows[0].priceTaxNotStated, 257.4);
    assert.equal((await ask({ price: 386.1 })).status, 'unparseable'); assert.equal((await ask({ cur: 'USD' })).status, 'unparseable'); assert.equal((await ask({ list: [] })).status, 'no_availability');
});

test('hotel easy reservations: only offers of the dates asked', async () => {
    const html = (from, to, x = {}) => `<script type="application/ld+json">${JSON.stringify({ '@graph': [{ '@type': 'Hotel', name: 'The Inn', containsPlace: [{ '@type': 'HotelRoom', name: 'Superior', offers: { url: 'https://www.hoteleasyreservations.it/herx/client/index.html?hotel=614&numpersone=2', description: 'Total prices for the stay. Tourist tax excluded', availabilityStarts: from, availabilityEnds: to, lowPrice: 468, priceCurrency: 'EUR', ...x } }] }] })}</script>`;
    const ask = (h) => easyreservations.fetchRates({ code: '614' }, stay, page({}, h));
    const r = await ask(html('2027-03-10', '2027-03-12')); assert.equal(r.status, 'ok'); assert.equal(r.hotelName, 'The Inn'); assert.equal(r.rows[0].priceTotalInclTax, 468); assert.equal(r.currency, 'EUR'); assert.match(r.bookingUrl, /dtfrom=20270310&numnotti=2/);
    assert.equal((await ask(html('2027-01-02', '2027-01-03'))).status, 'unparseable'); assert.equal((await ask(html('2027-03-10', '2027-03-12', { url: 'https://x/?hotel=7&numpersone=2' }))).status, 'unparseable');
});

const block = (total, nights, who = '1 Room</span><span class="od-adet" title="Total">2 Adult(s)') => `<div class="row od-fiyat"><h4> Non Refundable Rate </h4><h5> Breakfast Included </h5><tbody>${nights.map(([d, a]) => `<tr> <td class="c"> ${d} </td> <td class="c"> <span> ${a} €</span> <del>283.50 €</del></td></tr>`).join('')}</tbody><span class="od-tutar" title="Total">${total} €</span><span class="od-adet">${who}</span></div>`;
test('istbooking: the table of nights proves the dates and the total', async () => {
    const two = [['Wednesday, 10 March 2027', '127.58'], ['Thursday, 11 March 2027', '127.58']]; const html = (...b) => `<h1>Levni Hotel &amp; Spa</h1><script>var _AramaDovizId=3; var _SirketDovizId=3;</script><div class="od-oda"><h4 class="od-ad" onclick="x">Standard</h4>${b.join('')}</div>`;
    const ask = (h, answers = {}) => istbooking.fetchRates({ code: 'levnihotel' }, stay, page(answers, h));
    const r = await ask(html(block('255.15', two))); assert.equal(r.status, 'ok'); assert.equal(r.hotelName, 'Levni Hotel & Spa'); assert.equal(r.currency, 'EUR'); assert.equal(r.rows[0].priceTaxNotStated, 255.15); assert.equal(r.rows[0].priceTotalInclTax, null); assert.match(r.bookingUrl, /ng=2&ro=1&ad=2&c1=0&c2=0&ci=10\.3\.2027/);
    assert.equal((await ask(html(block('1,255.16', [['10 March 2027', '627.58'], ['11 March 2027', '627.58']])))).rows[0].priceTaxNotStated, 1255.16);
    assert.equal((await ask(html(block('255.15', [['Thursday, 11 March 2027', '127.58'], two[1]])))).status, 'unparseable'); assert.equal((await ask(html(block('300.00', two)))).status, 'unparseable');
    assert.equal((await ask(html('<div class="row od-fiyat"><h4>Rate</h4>No rooms available.</div>'))).status, 'no_availability'); assert.equal((await ask('<h1>x</h1>', { search: { data: { Html: '<p>No room</p>' } } })).status, 'no_availability'); assert.equal((await ask('<h1>x</h1>')).status, 'unparseable');
});

test('ihotelier: the hotel\'s own booking page names its currency when nothing else does', async () => {
    const data = { hotelCode: 17237, roomStays: [{ rateplans: [], roomtypes: [{ roomtypeId: 1, roomName: 'Classic', products: [{ productId: 1, total: { amountAfterTaxRoom: 736.2, amountBeforeTaxRoom: 736.2 }, nightlyRates: [{ date: '2027-03-10' }, { date: '2027-03-11' }] }] }] }] };
    const ask = (code, currencies) => ihotelier.fetchRates({ code, host: 'reservations.royallancaster.com' }, stay, { httpDirect: { request: async () => ({ data: { ...data, hotelCode: Number(code) } }) }, ...page({ money: { data: { currencies } } }) });
    const r = await ask('17237', [{ currencyCode: 'GBP', isDefaultCurrency: true }, { currencyCode: 'USD', isDefaultCurrency: false }]); assert.equal(r.currency, 'GBP'); assert.equal(r.rows[0].priceTaxNotStated, 736.2, 'the page names no tax'); assert.equal(r.rows[0].priceTotalInclTax, null);
    assert.equal((await ask('17238', [{ currencyCode: 'GBP' }])).status, 'currency_unknown');
});

test('a booking link that only a script writes is found in Chrome, a front door shows its system', async () => {
    const http = { request: async (url) => ({ text: '<title>Royal Lancaster London</title><a href="#">Book now</a>', url }) }; const visits = [];
    const chrome = (html, calls = {}) => ({ read: async (url, o) => { visits.push(url); return { status: 200, url, answers: o.shown ? {} : calls, shown: o.shown ? o.shown(html, {}) : null }; } });
    const camp = await detect('https://www.campo.example/', { http, browser: chrome('<a href="https://www.hoteleasyreservations.it/herx?form=load&hotel=45">x</a>') }); assert.equal(camp.target.code, '45'); assert.equal(visits.length, 1);
    const door = await detect('https://www.royallancaster.com/', { http, browser: chrome('<a href="https://reservations.royallancaster.com/">x</a>', { ihotelier: { url: 'https://api.amd.galaxy.tf/be5-entity/v2/hotels/17237/content?x=1' } }) });
    assert.deepEqual([door.target.engine, door.target.code, door.target.host], ['ihotelier', '17237', 'reservations.royallancaster.com']); assert.deepEqual(door.pages, ['https://reservations.royallancaster.com/']);
    assert.equal((await detect('https://www.none.example/', { http, browser: chrome('<p>no link</p>') })).target, undefined);
    const broken = await detect('https://www.none.example/', { http, browser: { read: async () => { throw new Error('Chrome did not start'); } } }); assert.equal(broken.name, 'Royal Lancaster London');
});

test('browser: the page itself can be read until what is wanted is shown', async () => {
    let asked = 0; const fake = { newContext: async () => ({ newPage: async () => ({ on() {}, goto: async () => ({ status: () => 200 }), content: async () => (++asked < 2 ? '<p>loading</p>' : '<b>414</b>'), url: () => 'https://h.example/', title: async () => '', close: async () => {} }) }), close: async () => {} };
    const b = createBrowser({ launch: async () => fake, minDelayMs: 0 }); const r = await b.read('https://h.example/', { shown: (h) => h.match(/<b>(\d+)/)?.[1] || null, timeoutMs: 5000 }); assert.equal(r.shown, '414'); assert.equal(asked, 2);
    const late = await b.read('https://h.example/', { shown: () => null, timeoutMs: 900 }); assert.equal(late.shown, null); await b.close();
});
