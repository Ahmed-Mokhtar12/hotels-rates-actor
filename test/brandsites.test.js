// Readers of the brands' own websites, on answers saved from the sites on 29 Dec 2026.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
