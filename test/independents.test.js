import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { targetFromUrl, scanHtml } from '../src/detect.js';
import * as webhotelier from '../src/engines/webhotelier.js';

const file = (n) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8');
const stay = { checkIn: '2027-03-10', checkOut: '2027-03-12', nights: 2, adults: 2, today: '2026-12-29' };

test('a page with the booking links of several hotels gives no price instead of a guess', () => {
    const link = (c) => `<a href="https://www.reserve-online.net/?lang=en&#038;property=${c}">Book</a>`;
    assert.equal(scanHtml(link('AGATE') + link('AGATE')).target.code, 'AGATE');
    const group = scanHtml(link('AGATE') + link('ELECTRAP')); assert.equal(group.target, undefined); assert.match(group.unsupported, /webhotelier, several hotels/);
});
test('WebHotelier: only rates that can be booked for the dates asked', async () => {
    assert.equal(targetFromUrl('https://www.reserve-online.net/?property=ATHENSWAS&checkin=2027-03-10').code, 'ATHENSWAS');
    assert.equal(targetFromUrl('https://santamariarome.reserve-online.net/').sub, 'santamariarome'); assert.equal(targetFromUrl('https://www.reserve-online.net/'), null);
    const data = JSON.parse(file('webhotelier.json')); const list = webhotelier.parseList(data, stay);
    assert.equal(list.open, 2); assert.equal(list.currency, 'EUR'); assert.equal(list.name, 'Santa Maria Hotel Rome');
    assert.deepEqual(list.rows.map((r) => [r.roomName, r.priceTotalInclTax, r.mealPlan]), [['Superior Double Room', 432, 'breakfast'], ['Triple Room', 474, 'breakfast']]);
    assert.equal(list.rows[0].ratePlan, 'Family & Suites Winter Deal | Up to 25% Off');
    const sent = 'checkin=2027-03-10&checkout=2027-03-12&adults=2';
    const ask = (d, q = sent, s = stay) => webhotelier.fetchRates({ code: 'A' }, s, { browser: { read: async () => ({ status: 200, answers: { list: { sent: q, data: d } } }) } });
    const ok = await ask(data); assert.equal(ok.status, 'ok'); assert.match(ok.bookingUrl, /property=A&checkin=2027-03-10/);
    assert.equal((await ask(data, sent.replace('10&', '11&'))).status, 'unparseable'); // other dates
    assert.equal((await ask({ ...data, jsonld: data.jsonld.replaceAll('2027-03-12T', '2027-03-13T') })).status, 'unparseable'); // offers for another stay
    assert.equal((await ask({ html: data.html })).status, 'unparseable'); // only the converted amounts
    assert.equal((await ask({ ...data, html: data.html.replace(/data-status="AVL"/g, 'data-status="MIN"') })).status, 'min_stay');
    assert.equal((await ask({ ...data, html: data.html.replace(/data-status="(AVL|MIN)"/g, 'data-status="NA"') })).status, 'no_availability');
    assert.equal((await ask({ html: '<p>something else</p>' })).status, 'unparseable');
    const net = webhotelier.parseList({ ...data, jsonld: data.jsonld.replaceAll('"valueAddedTaxIncluded": true', '"valueAddedTaxIncluded": false') }, stay).rows[0]; assert.equal(net.priceTotalInclTax, null); assert.equal(net.priceBeforeTax, 432);
});
test('SiteMinder: the older booking address names the same hotel', () => {
    assert.deepEqual(targetFromUrl('https://app.thebookingbutton.com/api/properties/GeorgesHotelGalataDirect/gha?locale=en'), { engine: 'siteminder', code: 'GeorgesHotelGalataDirect', url: 'https://direct-book.com/properties/GeorgesHotelGalataDirect' });
});
