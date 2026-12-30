import test from 'node:test';
import assert from 'node:assert/strict';
import { chainCodeFromUrl, perNightRate, drUnprovenAnswer } from '../src/directrate.js';

test('hotel code comes from the chain page address', () => {
    const cases = [
        ['marriott', 'https://www.marriott.com/en-us/hotels/lasst-las-vegas-marriott/overview/?scid=1', 'LASST'],
        ['marriott', 'https://www.ritzcarlton.com/en/hotels/miazl-the-ritz-carlton-bal-harbour-miami/overview/', 'MIAZL'],
        ['hilton', 'https://www.hilton.com/en/hotels/ruhamdi-doubletree-riyadh/?SEO_id=GMB-EMEA-DI-RUHAMDI', 'RUHAMDI'],
        ['hilton', 'https://www.waldorfastorianewyork.com/?SEO_id=GMB-AMER-WA-NYCWAWA', 'NYCWAWA'],
        ['hyatt', 'https://www.hyatt.com/hyatt-place/en-US/lhrzc-hyatt-place-london-city-east?src=x_lhrzc', 'LHRZC'],
        ['ihg', 'https://www.ihg.com/holidayinn/hotels/gb/en/paris/parau/hoteldetail?cm_mmc=x', 'PARAU'],
        ['choice', 'https://www.choicehotels.com/new-york/new-york/ascend-hotels/ny842?mc=x', 'NY842'],
        ['bestwestern', 'https://www.bestwestern.com/en_US/book/hotel-rooms.29084.html?iata=00171880', '29084'],
        ['bestwestern', 'https://www.bestwestern.co.uk/hotels/best-western-northfields-ealing-hotel-84354', '84354'],
        ['wyndham', 'https://www.wyndhamhotels.com/days-inn/bronx-new-york/days-inn-bronx-nyc?CID=LC:iqv0j1dklijly45:50496&iata=00093796', '50496'],
        ['radisson', 'https://www.radissonhotels.com/en-us/hotels/radisson-blu-doha?cid=a:se+b:gmb+c:emea+i:local+e:rdb+d:mea+h:QADOH1', 'QADOH1'],
        ['radisson', 'https://www.radissonhotels.com/en-us/hotels/radisson-blu-london-bond-street', null],
        ['premierinn', 'https://www.premierinn.com/gb/en/hotels/england/greater-manchester/manchester/manchester-city-piccadilly.html?cid=GLBC_MANDAL', 'MANDAL'],
        ['premierinn', 'https://www.premierinn.com/gb/en/hotels/england/greater-manchester/manchester/manchester-city-piccadilly.html', null],
        ['melia', 'https://www.melia.com/en/hotels/spain/madrid/melia-madrid-serrano?utm_campaign=google&utm_content=2802&utm_medium=organic', '2802'],
        ['melia', 'https://www.melia.com/en/hotels/spain/madrid/melia-madrid-serrano?utm_campaign=spring&utm_content=2802', null],
        ['melia', 'https://www.example.com/x?utm_campaign=google&utm_content=2802', null],
        ['marriott', 'http://riyadhmarriott.com/', null],
        ['ihg', 'https://www.thehari.com/', null],
        ['hyatt', 'https://www.booking.com/lhrzc-hotel', null],
        ['choice', null, null],
    ];
    for (const [chain, url, want] of cases) assert.equal(chainCodeFromUrl(chain, url), want, url);
});

test('tax meaning of chain figures', () => {
    assert.deepEqual(perNightRate('hilton', { bar: 100, bar_after_tax: 113 }, 'USD'), { member: false, base: 100, total: 113 });
    assert.deepEqual(perNightRate('hilton', { bar: 311.95 }, 'SAR'), { member: false, base: 311.95, total: null });
    assert.deepEqual(perNightRate('hyatt', { bar: 200, bar_after_tax: 200 }, 'GBP'), { member: false, base: null, total: 200 });
    assert.deepEqual(perNightRate('radisson', { bar: 105.07, bar_after_tax: 105.08 }, 'USD'), { member: false, base: 105.07, total: null });
    assert.deepEqual(perNightRate('bestwestern', { bar: 75.5 }, 'GBP'), { member: false, base: null, total: 75.5 });
    assert.deepEqual(perNightRate('bestwestern', { bar: 168 }, 'USD'), { member: false, base: 168, total: null });
    assert.deepEqual(perNightRate('wyndham', { member: 62.89, member_after_tax: 71.07 }, 'USD'), { member: true, base: 62.89, total: 71.07 });
});

test('Melia gives the whole stay, the others one night', () => {
    const lo = { bar: 641, member: 490, bar_after_tax: 641, member_after_tax: 490 };
    assert.equal(perNightRate('melia', lo, 'USD', 3).total * 3, 641); assert.equal(perNightRate('melia', { member: 490, member_after_tax: 490 }, 'USD', 3).total * 3, 490); assert.equal(perNightRate('melia', lo, 'USD', 1).total, 641);
    assert.equal(perNightRate('hilton', lo, 'USD', 3).total, 641);
});

test('Melia quotes hotels outside Europe in dollars: those prices failed the check and are not given', () => {
    assert.ok(drUnprovenAnswer('melia', 'USD')); assert.ok(!drUnprovenAnswer('melia', 'EUR')); assert.ok(!drUnprovenAnswer('melia', 'GBP')); assert.ok(!drUnprovenAnswer('hilton', 'USD')); assert.ok(!drUnprovenAnswer('melia', null));
});
