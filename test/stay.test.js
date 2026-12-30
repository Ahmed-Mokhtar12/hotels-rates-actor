import test from 'node:test';
import assert from 'node:assert/strict';
import { googleStay, pageProblem, setGap, setLowestDirect } from '../src/stay.js';

const offer = (provider, total, more = {}) => ({ provider, official: false, nightlyBase: total / 2 - 10, nightlyInclTax: total / 2, stayTotalInclTax: total, currencySymbol: '$', ...more });
const page = (offers, more = {}) => ({ status: 'ok', dates: ['2030-01-10', '2030-01-12'], entityName: 'X', offers, website: 'https://x.example.com', ...more });
const stay = (p, more = {}) => { const sum = {}; const rows = googleStay(p, { base: { hotelKey: 'x', checkIn: '2030-01-10', checkOut: '2030-01-12', nights: 2 }, sum, url: 'u', currency: 'USD', nights: 2, includeAllOffers: false, ...more }); setGap(sum); return { sum, rows }; };
const own = (total, more = {}) => offer('X', total, { official: true, condition: 'public', ...more });

test('a page without dates or for other dates gives no price', () => {
    const q = { checkIn: '2030-01-10', checkOut: '2030-01-12', currency: 'USD' };
    assert.equal(pageProblem(page([own(200)]), q), 'ok'); assert.equal(pageProblem(page([own(200)], { dates: null }), q), 'date_unproven');
    assert.equal(pageProblem(page([own(200)], { dates: ['2030-01-11', '2030-01-13'] }), q), 'date_mismatch');
    assert.equal(stay(page([own(200)], { dates: null })).rows.length, 0);
});
test('a price in another currency is never used', () => {
    assert.equal(stay(page([own(200)]), { currency: 'AED' }).sum.googleStatus, 'currency_mismatch');
    const { sum } = stay(page([own(200), offer('A', 90, { currencySymbol: 'AED' }), offer('B', 180)])); assert.equal(sum.otaMin, 180); assert.equal(sum.parityDiff, 20);
});
test('member price is its own row and never the public one', () => {
    const { sum, rows } = stay(page([own(200, { member: { nightlyBase: 80, nightlyInclTax: 90, stayTotalInclTax: 180 } }), offer('B', 190)]));
    assert.equal(sum.googleOfficial, 200); assert.equal(sum.memberPrice, 180); assert.equal(sum.parityDiff, 10);
    assert.deepEqual(rows.map((r) => [r.memberRate, r.priceTotalInclTax]), [[false, 200], [true, 180]]);
});
test('no gap when the hotel price may have a condition', () => {
    const { sum } = stay(page([own(150, { condition: 'condition_unknown' }), offer('B', 190)]));
    assert.equal(sum.googleOfficial, 150); assert.equal(sum.officialCondition, 'condition_unknown'); assert.equal(sum.parityDiff, undefined); assert.match(sum.parityNote, /condition/);
});
test('the gap uses the hotel price in the currency asked for', () => {
    const sum = { otaMin: 118 }; setLowestDirect(sum, [{ priceTotalInclTax: 367, currencyReturned: 'AED', priceTotalConverted: 100 }, { priceTotalInclTax: 300, memberRate: true, currencyReturned: 'AED', priceTotalConverted: 82 }], 'USD'); setGap(sum);
    assert.equal(sum.lowestDirect, 367); assert.equal(sum.lowestMember, 300); assert.equal(sum.parityDiff, -18);
});

test('the gap uses the hotel\'s own price, then the chain\'s, then the one on Google', () => {
    const gap = (x) => { const f = { otaMin: 100, googleOfficial: 110, officialCondition: 'public', ...x }; setGap(f); return f; };
    assert.equal(gap({}).parityDiff, 10); assert.equal(gap({ chainApiOfficial: 120, chainInCurrency: 120 }).parityDiff, 20);
    assert.equal(gap({ chainApiOfficial: 120, chainInCurrency: 120, directInCurrency: 90, lowestDirect: 90 }).parityDiff, -10);
    assert.equal(gap({ chainApiOfficial: 440, chainInCurrency: 120 }).parityNote, 'hotel price converted with the daily reference rate');
    assert.equal(gap({ chainApiOfficial: 100, chainInCurrency: null }).parityDiff, 10); // before tax only: not comparable
    const f = gap({ chainInCurrency: 120, chainApiOfficial: 120 }); f.chainInCurrency = null; f.googleOfficial = null; setGap(f); assert.equal(f.parityDiff, undefined);
});
