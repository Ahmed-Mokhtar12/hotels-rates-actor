import test from 'node:test';
import assert from 'node:assert/strict';
import { countryCode } from '../src/match.js';
import { proveCurrency } from '../src/currency.js';
import * as ihotelier from '../src/engines/ihotelier.js';

// Units per US dollar and the amounts of five hotels, as read on 29 Dec 2026 for 10-12 March 2027
const RATES = { AED: 3.6725, EUR: 0.936437, GBP: 0.782833, TRY: 51.656222, THB: 34.049895, SAR: 3.75, USD: 1 };
const fxRate = async (from, to) => { if (!RATES[to]) throw new Error('no rate'); return { rate: RATES[to] / RATES[from] }; };
const prove = (own, [total, base], address, currency = 'USD') => proveCurrency({ after: own[0], before: own[1] }, { total, base, currency, country: countryCode(address) }, fxRate);

test('currency proof: the same room and rate in a known currency names the hotel\'s own', async () => {
    assert.deepEqual(await prove([735.6, 576], [200, 172], 'Al Barsha, Dubai, United Arab Emirates'), { currency: 'AED', inclTax: true });
    assert.deepEqual(await prove([2320.75, 1870], [632, 596], 'Dubai, United Arab Emirates'), { currency: 'AED', inclTax: true });
    assert.deepEqual(await prove([452.2, 452.2], [482, 430], 'Beyoğlu, İstanbul, Türkiye'), { currency: 'EUR', inclTax: true });
    assert.deepEqual(await prove([7383.85, 6273.45], [217, 184], 'Bangkok 10120, Thailand'), { currency: 'THB', inclTax: true });
    assert.deepEqual(await prove([521.25, 521.25], [593, 560], 'Lisboa, Portugal'), { currency: 'EUR', inclTax: false }); // Google adds a tax
    assert.deepEqual(await prove([735.6, 576], [735, 632], 'Dubai, United Arab Emirates', 'AED'), { currency: 'AED', inclTax: true });
});
test('currency proof: anything that does not fit exactly one currency is no proof', async () => {
    assert.equal(await prove([735.6, 576], [260, 230], 'Dubai, United Arab Emirates'), null); // another price
    assert.equal(await prove([735.6, 576], [200, 172], 'Riyadh, Saudi Arabia'), null); // SAR is 2% away: not close enough
    assert.equal(await prove([undefined, undefined], [200, 172], 'Dubai, United Arab Emirates'), null);
    assert.equal(await proveCurrency({ after: 100, before: 100 }, { total: 100, base: 90, currency: 'JPY', country: null }, async () => { throw new Error('down'); }), null);
});
test('ihotelier: a hotel that is not known gets a price only with the proof, also for its other dates', async () => {
    let asked = 0; const answer = (nights) => ({ hotelCode: 9878046, roomStays: [{ roomtypes: [{ roomtypeId: 543756, roomName: 'Classic Room King', products: [
        { productId: 9110639, isAvailable: true, nightlyRates: nights.map((date) => ({ date })), total: { amountBeforeTaxRoom: 576, amountAfterTaxRoom: 735.6 } }, { productId: 9110634, isAvailable: true, nightlyRates: nights.map((date) => ({ date })), total: { amountBeforeTaxRoom: 640, amountAfterTaxRoom: 814 } }] }], rateplans: [] }] });
    const ask = (code, clue, checkIn = '2027-03-10', checkOut = '2027-03-12', nights = ['2027-03-10', '2027-03-11']) => ihotelier.fetchRates({ code, host: 'reservations.travelclick.com' }, { checkIn, checkOut, nights: 2, adults: 2, today: '2026-12-29' }, { http: { request: async () => { asked++; return { data: { ...answer(nights), hotelCode: Number(code) } }; } }, clue, fxRate });
    const clue = (x = {}, link = 'https://reservations.travelclick.com/9878046?datein=03/10/2027&nights=2&rateplanID=9110639&roomtypeID=543756&currency=USD') => ({ link, total: 200, base: 172, currency: 'USD', country: 'ae', ...x });
    assert.equal((await ask('9878046', null)).status, 'currency_unknown'); assert.equal(asked, 0); // nothing asked when no proof is possible
    for (const c of [clue({ total: 300, base: 280 }), clue({}, 'https://reservations.travelclick.com/9878046?datein=03/11/2027&rateplanID=9110639&roomtypeID=543756'), clue({}, 'https://reservations.travelclick.com/9878046?datein=03/10/2027&rateplanID=1&roomtypeID=543756'), clue({}, 'https://reservations.travelclick.com/55555?datein=03/10/2027&rateplanID=9110639&roomtypeID=543756')]) {
        const r = await ask('9878046', c); assert.deepEqual([r.status, r.rows.length], ['currency_unknown', 0]);
    }
    const r = await ask('9878046', clue()); assert.deepEqual([r.status, r.currency, r.rows.map((x) => x.priceTotalInclTax)], ['ok', 'AED', [735.6, 814]]); assert.match(r.bookingUrl, /9878046\?datein=03\/10\/2027/);
    assert.equal((await ask('9878046', null, '2027-04-10', '2027-04-12', ['2027-04-10', '2027-04-11'])).currency, 'AED');
});
