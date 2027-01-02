import test from 'node:test';
import { accorPage } from '../src/resolve.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { bookingPolicy, stayEvent } from '../src/paid.js';

const read = (n) => JSON.parse(readFileSync(new URL(`./fixtures/booking-api/${n}.json`, import.meta.url), 'utf8'));
const stay = { checkIn: '2027-03-10', checkOut: '2027-03-12', nights: 2, adults: 2 };
let calls = []; let reply = () => ({ status: 200, body: {} });
const server = createServer((req, res) => { let b = ''; req.on('data', (d) => { b += d; }).on('end', () => { calls.push({ path: req.url, key: req.headers['x-api-key'], body: b ? JSON.parse(b) : null }); const r = reply(calls.length); res.writeHead(r.status, { 'content-type': 'application/json', ...r.headers }); res.end(JSON.stringify(r.body)); }); });
await new Promise((r) => server.listen(0, '127.0.0.1', r)); server.unref();
process.env.TEST_BOOKING_API = `http://127.0.0.1:${server.address().port}`;
const { readAnswer, priceMeaning, createBookingApi, enoughLeft, askedCurrency } = await import('../src/booking-api.js');
const low = (a) => Math.min(...a.rows.filter((r) => r.priceCondition === 'public').map((r) => r.priceTotalInclTax ?? r.priceBeforeTax));

test('prices of the stay, with the tax meaning the hotel gives', async () => {
    const taxed = await readAnswer(read('taxed'), stay); assert.equal(taxed.status, 'ok'); assert.equal(taxed.currency, 'GBP'); assert.equal(low(taxed), 1415); assert.equal(taxed.rows[0].priceBeforeTax, null);
    const before = await readAnswer(read('before-tax'), stay); assert.equal(low(before), 1779.68); assert.ok(Math.abs(before.rows[0].priceBeforeTax - 1463.4) < 0.01); assert.ok(Math.abs(before.rows[0].taxesAndFees - 316.28) < 0.01);
    assert.equal(low(await readAnswer(read('city-tax'), stay)), 543.8);
});
test('member prices and prices for residents only are never the price for everyone', async () => {
    const m = await readAnswer(read('members'), stay); assert.ok(m.rows.some((r) => r.memberRate && r.priceTotalInclTax < low(m)));
    const r = await readAnswer(read('residents'), stay); const closed = r.rows.filter((x) => x.priceCondition === 'condition_unknown');
    assert.ok(closed.length && closed.every((x) => /resident|egyptian/i.test(x.ratePlan))); assert.ok(low(r) > Math.min(...closed.map((x) => x.priceTotalInclTax))); assert.equal(r.currency, 'USD');
    const only = read('residents'); for (const room of only.rooms) room.rates = room.rates.filter((x) => /resident|egyptian/i.test(x.rate_plan));
    assert.equal((await readAnswer(only, stay)).status, 'no_usable_rate');
});
test('a price with an unclear meaning is given only when the hotel\'s own price elsewhere proves it', async () => {
    assert.equal((await readAnswer(read('flat'), stay)).status, 'unproven');
    const a = await readAnswer(read('flat'), stay, { official: { total: 585, currency: 'EUR' } }); assert.equal(low(a), 532.5); assert.equal(a.rows[0].priceTotalInclTax, null); assert.equal(a.rows[0].priceBeforeTax > 0, true); // the city tax is not in it
    const unknown = read('taxed'); for (const room of unknown.rooms) for (const r of room.rates) { r.tax_inclusive = null; r.price_total = null; r.tax = null; }
    assert.equal((await readAnswer(unknown, stay)).status, 'unproven'); const same = await readAnswer(unknown, stay, { official: { total: 1411, currency: 'GBP' } }); assert.equal(low(same), 1415); assert.ok(same.rows.every((r) => r.priceTotalInclTax > 0));
    const less = await readAnswer(unknown, stay, { official: { total: 1650, currency: 'GBP' } }); assert.equal(low(less), 1415); assert.ok(less.rows.every((r) => r.priceTotalInclTax === null));
    for (const drop of [false, true]) { // since the evening of 31 Dec the service no longer names the booking page
        const whole = read('wrong'); if (drop) delete whole.booking_url; const w = await readAnswer(whole, stay, { official: { total: 2950, currency: 'AED' } }); assert.equal(low(w), 2295.96); // the figure is for the whole stay
        assert.equal((await readAnswer(whole, stay)).status, 'unproven');
    }
    for (const official of [null, { total: 882, currency: 'AED' }]) assert.equal((await readAnswer(read('wrong'), stay, { official })).status, 'unproven');
    assert.equal((await readAnswer(read('taxed'), stay, { official: { total: 400, currency: 'GBP' } })).status, 'unproven');
    assert.equal((await readAnswer(read('taxed'), stay, { official: { total: 1800, currency: 'USD' }, rate: async () => ({ rate: 1.27 }) })).status, 'ok');
});
test('answers for another stay, without rooms or with senseless figures give no price', async () => {
    const g = read('taxed'); const change = async (f) => { const x = structuredClone(g); f(x); return (await readAnswer(x, stay)).status; };
    assert.equal(await change((x) => { x.check_in = '2027-03-11'; }), 'other_stay'); assert.equal(await change((x) => { x.nights = 1; }), 'other_stay'); assert.equal(await change((x) => { x.search_parameters.adults = 1; }), 'other_stay');
    assert.equal(await change((x) => { x.rooms = []; }), 'no_answer'); assert.equal(await change((x) => { x.sold_out = true; }), 'sold_out'); assert.equal((await readAnswer({ detail: 'x' }, stay)).status, 'unreadable');
    const each = (f) => change((x) => { for (const room of x.rooms) { for (const r of room.rates) f(r, room); } });
    for (const f of [(r) => { r.price = 0; }, (r) => { r.access_type = 'points_and_cash'; }, (r) => { r.rate_plan = 'Day use 9-17'; }, (r, room) => { room.max_occupancy = 1; }, (r) => { r.price_total = r.price * 9; }, (r) => { r.currency = ''; }]) assert.equal(await each(f), 'no_usable_rate');
});
test('the client counts credits, hides its key, does not repeat a refusal and stops when the account is empty', async () => {
    const seen = []; const api = (o) => createBookingApi('sk-secret', { retryMs: 5, onCredits: (n) => seen.push(n), ...o }); const ask = { url: 'https://hotel.example/', checkIn: '2027-03-10', nights: 2, adults: 2, childrenAges: [8], currency: 'KWD' };
    calls = []; reply = (n) => (n === 1 ? { status: 429, body: { detail: 'rate limit' } } : { status: 200, headers: { 'x-credits-charged': '4', 'x-credits-remaining': '96' }, body: { ok: 1 } });
    const a = api({ spent: 8 }); await a.rates(ask); assert.equal(calls.length, 2); assert.equal(a.credits, 12); assert.equal(a.left, 96); assert.deepEqual(seen, [12]); assert.equal(calls[1].body.currency, 'USD'); assert.deepEqual(calls[1].body.children_ages, [8]); assert.equal(a.reserved, 0);
    calls = []; reply = (n) => (n < 3 ? { status: 503, body: { detail: 'no render worker available, retry shortly' } } : { status: 200, body: { ok: 1 } });
    assert.deepEqual(await a.rates(ask), { ok: 1 }); assert.equal(calls.length, 3); // all its workers in use: a wait, not a refusal
    calls = []; reply = () => ({ status: 503, body: { detail: 'key sk-secret: the hotel website could not complete this quote' } });
    await assert.rejects(a.rates(ask), (e) => e.status === 503 && !e.message.includes('sk-secret')); assert.equal(calls.length, 1); assert.equal(a.dead, null);
    reply = () => ({ status: 402, body: { detail: 'insufficient credits' } }); await assert.rejects(a.rates(ask)); assert.match(a.dead, /insufficient/); calls = []; await assert.rejects(a.rates(ask), (e) => e.skipped); assert.equal(calls.length, 0);
    let now = 0; let most = 0; const slow = api({ atOnce: 2, guard: { run: async (f) => { most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, 5)); now--; return f; } } }); await Promise.all(Array.from({ length: 6 }, () => slow.rates(ask))); assert.equal(most, 2); assert.equal(slow.reserved, 0);
    assert.equal(askedCurrency('aed'), 'AED'); assert.equal(askedCurrency('BHD'), 'USD');
});
test('the published Actor uses the service only with a key and a sufficient price for it, our own only when told to', () => {
    const p = (x) => bookingPolicy({ hasKey: true, owner: false, prices: { 'independent-stay': 0.012 }, paying: true, ...x });
    assert.equal(p({}).on, true); assert.equal(p({ hasKey: false }).on, false); assert.equal(p({ prices: { 'hotel-stay': 0.004 } }).on, false); assert.equal(p({ prices: { 'independent-stay': 0.004 } }).on, false); assert.equal(p({ prices: null }).on, false); assert.equal(p({ wanted: false }).on, false); assert.equal(p({ paying: false }).cap, 12); assert.equal(p({ credits: 8 }).cap, 8);
    assert.equal(p({}).reserve, 0); assert.equal(p({ paying: false }).reserve, 2000); assert.equal(p({ paying: false }).trial, true);
    const own = (x) => bookingPolicy({ hasKey: true, owner: true, prices: null, ...x }); assert.equal(own({}).on, false); assert.equal(own({ wanted: true }).cap, 20); assert.equal(own({ wanted: true, credits: 900 }).cap, 900);
    assert.equal(stayEvent([{ rowType: 'rate', source: 'independent_api' }]), 'independent-stay');
});

test("Accor hotels: Google's address becomes the hotel's page on Accor's website", () => {
    const page = 'https://all.accor.com/hotel/B197/index.en.shtml';
    for (const u of ['http://sofitel.accor.com/hotels/B197?merchantid=seo-maps', 'https://all.accor.com/hotel/b197/index.ar.shtml', 'https://all.accor.com/lien_externe.svlt?goto=fiche_hotel&code_hotel=B197&merchantid=x', 'https://www.novotel.com/gb/hotel-B197/index.shtml'.replace('hotel-B197', 'hotel/B197')]) assert.equal(accorPage(u), page);
    assert.equal(accorPage('https://www.raffles.com/doha/?goto=fiche_hotel&code_hotel=B662&merchantid=seo'), 'https://all.accor.com/hotel/B662/index.en.shtml'); assert.equal(accorPage('https://www.adagio-city.com/b0i5?utm_source=x'), 'https://all.accor.com/hotel/B0I5/index.en.shtml');
    assert.equal(accorPage('https://movenpick.accor.com/en/middle-east/qatar/doha/hotel-doha.html?merchantid=seo-maps-QA-B4N3&sourceid=aw-cen'), 'https://all.accor.com/hotel/B4N3/index.en.shtml');
    for (const u of ['https://www.fairmont.com/en/hotels/doha/fairmont-doha.html', 'https://all.accor.com/', 'https://thehoxton.com/london/shoreditch/', 'https://example.com/hotel/B197/', null]) assert.equal(accorPage(u), null);
});

test('free accounts are served only while more credits are left than the reserve', async () => {
    const has = (available) => ({ account: async () => ({ available }) }); const asked = () => { throw new Error('must not be asked'); };
    assert.equal(await enoughLeft(has(5000), 2000), true); assert.equal(await enoughLeft(has(2000), 2000), false); assert.equal(await enoughLeft(has(undefined), 2000), false);
    assert.equal(await enoughLeft({ account: async () => { throw new Error('down'); } }, 2000), false); assert.equal(await enoughLeft({ account: asked }, 0), true);
});

test('the same hotel asked for one night says what an unclear figure means, and unstated tax is said', async () => {
    const two = read('taxed'); for (const room of two.rooms) for (const r of room.rates) { r.tax_inclusive = null; r.price_total = null; r.tax = null; }
    const one = (by) => { const j = structuredClone(two); j.nights = 1; for (const room of j.rooms) for (const r of room.rates) r.price *= by; return j; };
    assert.equal(priceMeaning(two, one(1.05), 2), 'night'); assert.equal(priceMeaning(two, one(0.52), 2), 'stay'); assert.equal(priceMeaning(two, one(0.7), 2), null); assert.equal(priceMeaning(two, { ...one(1), rooms: [] }, 2), null); assert.equal(priceMeaning(two, two, 2), null);
    const min = (rows) => Math.min(...rows.filter((r) => r.priceCondition === 'public').map((r) => r.priceTaxNotStated)); const lowest = Math.min(...two.rooms.flatMap((x) => x.rates).filter((r) => r.access_type === 'public').map((r) => r.price));
    const night = await readAnswer(two, stay, { meaning: 'night' }); assert.equal(night.status, 'ok'); assert.ok(Math.abs(min(night.rows) - lowest * 2) < 0.01); assert.ok(night.rows.every((r) => r.priceTotalInclTax === null && r.priceBeforeTax === null));
    const whole = await readAnswer(two, stay, { meaning: 'stay' }); assert.ok(Math.abs(min(whole.rows) - lowest) < 0.01);
    assert.equal((await readAnswer(two, stay, { meaning: 'night', official: { total: lowest * 2 / 3.5, currency: 'GBP' } })).status, 'unproven', 'far from the hotel\'s own price elsewhere');
    for (const room of two.rooms) for (const r of room.rates) r.tax_inclusive = false; const before = await readAnswer(two, stay, { meaning: 'night' }); assert.ok(before.rows.every((r) => r.priceBeforeTax > 0 && r.priceTaxNotStated === undefined));
    for (const room of two.rooms) for (const r of room.rates) r.tax_inclusive = true; const all = await readAnswer(two, stay, { meaning: 'night' }); assert.ok(all.rows.every((r) => r.priceTotalInclTax > 0));
});

// Real figures of 2 Jan 2027
const answerOf = (rates, asked = 'USD') => ({ check_in: stay.checkIn, check_out: stay.checkOut, nights: 2, search_parameters: { adults: 2, currency: asked }, sold_out: false, rooms: rates.map((r, i) => ({ name: `Room ${i}`, rates: [{ rate_plan: 'Room Only', access_type: 'public', currency: asked, ...r }] })) });
const lowest = (a) => Math.min(...a.rows.map((r) => r.priceTotalInclTax ?? r.priceBeforeTax ?? r.priceTaxNotStated));
const perDollar = { USD: 1, THB: 33, AED: 3.6725, EUR: 0.9 }; const fx = async (from, to) => ({ rate: perDollar[to] / perDollar[from] });

test('a price that carries the name of the currency asked for, but is in the hotel\'s own', async () => {
    assert.equal(stay.nights, 2); const baht = answerOf([{ price: 2405, price_total: 4810, tax: 0, tax_inclusive: false }, { price: 2990, price_total: 5980, tax: 0, tax_inclusive: false }]); const market = { total: 118, currency: 'USD' };
    const a = await readAnswer(baht, stay, { market, local: 'THB', rate: fx }); assert.equal(a.status, 'ok'); assert.equal(a.currency, 'THB'); assert.equal(lowest(a), 4810);
    assert.equal((await readAnswer(baht, stay, { market, local: null, rate: fx })).status, 'unproven', 'not one dollar price of 4,810 for a room others sell at 118');
    assert.equal((await readAnswer(baht, stay, { market, local: 'THB', rate: async () => { throw new Error('no rate'); } })).currency, null, 'no rate for a dollar price is needed, so the far price is refused');
    const dirham = await readAnswer(answerOf([{ price: 623.15, tax_inclusive: false }, { price: 467.36, tax_inclusive: false }]), stay, { official: { total: 172, currency: 'USD' }, local: 'AED', rate: fx }); assert.equal(dirham.currency, 'AED'); assert.equal(lowest(dirham), 467.36);
    const right = answerOf([{ price: 177.04, price_total: 354.08, tax: 0, tax_inclusive: false }]); assert.equal((await readAnswer(right, stay, { official: { total: 396, currency: 'USD' }, local: 'THB', rate: fx })).currency, 'USD');
});

test('"tax included" is not repeated when the hotel\'s own full price is clearly higher', async () => {
    const said = answerOf([{ price: 141.21, price_total: 282.42, tax_inclusive: true }]); const official = { total: 364, currency: 'USD' };
    const a = await readAnswer(said, stay, { official, rate: fx }); assert.equal(a.rows[0].priceTaxNotStated, 282.42); assert.equal(a.rows[0].priceTotalInclTax, null);
    const same = await readAnswer(said, stay, { official: { total: 284, currency: 'USD' }, rate: fx }); assert.equal(same.rows[0].priceTotalInclTax, 282.42);
});
