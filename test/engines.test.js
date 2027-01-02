import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as cloudbeds from '../src/engines/cloudbeds.js';
import * as siteminder from '../src/engines/siteminder.js';
import { targetFromUrl, scanHtml, hotelNameFromHtml, cleanTitle, nameFromUrl } from '../src/detect.js';
const fx = (f) => JSON.parse(readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8'));

test('cloudbeds rooms → rows with per-stay base price', () => {
    const { rows } = cloudbeds.parseRooms(fx('cloudbeds_rooms.json'), { nights: 1 });
    assert.ok(rows.length > 5);
    assert.equal(rows[0].roomName, 'Room B102 - Top Bed'); assert.equal(rows[0].priceBeforeTax, 60); assert.equal(rows[0].priceTotalInclTax, null);
});
test('cloudbeds page → property id', () => {
    assert.equal(cloudbeds.parsePage('x "https://h-img2.cloudbeds.com/uploads/308704/a.jpg"').pid, '308704');
});
test('siteminder quotes → net + tax = gross', () => {
    const rows = siteminder.parseQuotes(fx('siteminder_quotesets.json'));
    assert.ok(rows.length > 3);
    for (const r of rows) assert.ok(Math.abs(r.priceBeforeTax + r.taxesAndFees - r.priceTotalInclTax) < 0.02);
});
test('detector targets', () => {
    assert.equal(targetFromUrl('https://hotels.cloudbeds.com/en/reservation/02znt9?x=1').code, '02znt9');
    assert.equal(targetFromUrl('https://direct-book.com/properties/modernhoteldirect?locale=en').code, 'modernhoteldirect');
    assert.deepEqual(targetFromUrl('https://book-directonline.com/properties/ChillaxResortDIRECT'), { engine: 'siteminder', code: 'ChillaxResortDIRECT', url: 'https://book-directonline.com/properties/ChillaxResortDIRECT' });
    assert.equal(scanHtml('<a href="https://be.synxis.com/?hotel=1">Book</a>').unsupported, 'synxis');
    assert.equal(scanHtml('<iframe src="https://direct-book.com/properties/abc"></iframe>').target.engine, 'siteminder');
    assert.equal(hotelNameFromHtml('<title>XVA Art Hotel | Dubai</title>'), 'XVA Art Hotel');
});
test('hotel names in page titles and addresses', () => {
    assert.equal(cleanTitle('Claridge&#x27;s: Luxury Hotel In The Heart of Mayfair, London'), "Claridge's");
    assert.equal(cleanTitle('Hotel in DUBAI - Sofitel Dubai The Palm Resort &amp; Spa - ALL'), 'Sofitel Dubai The Palm Resort & Spa');
    assert.equal(cleanTitle('Hotel Artemide | Rome'), 'Hotel Artemide');
    assert.equal(nameFromUrl('https://www.fourseasons.com/dubaijb/'), 'four seasons dubaijb');
    assert.equal(nameFromUrl('https://www.premierinn.com/gb/en/hotels/england/greater-manchester/manchester/manchester-old-trafford.html'), 'premier inn manchester old trafford');
});
