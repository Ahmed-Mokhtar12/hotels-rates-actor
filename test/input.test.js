import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CHAIN_IDS } from '../src/chains.js';
import { checkFields, readAges, readDate, planStays } from '../src/input.js';

test('a near miss names the right field, an unknown field only warns', () => {
    const use = (o) => checkFields(o).wrong.map((x) => x.use);
    assert.deepEqual(use({ checkin: 'x' }), ['"checkIn"']); assert.deepEqual(use({ check_in: 'x' }), ['"checkIn"']);
    assert.deepEqual(use({ checkOut: 'x' }), []); assert.deepEqual(use({ checkout: 'x' }), ['"checkOut"']); assert.deepEqual(use({ departure: 'x' }), ['"checkOut"']); assert.deepEqual(use({ childrenAge: [1] }), ['"childrenAges"']);
    assert.equal(use({ rooms: 2 }).length, 1); assert.equal(use({ rooms: 1 }).length, 0);
    assert.deepEqual(checkFields({ webhookNote: 'x', hotels: [] }), { wrong: [], ignored: ['webhookNote'] });
});
test('every field of the input form is known', () => {
    const form = JSON.parse(readFileSync(new URL('../.actor/input_schema.json', import.meta.url))).properties;
    assert.deepEqual(checkFields(form), { wrong: [], ignored: [] });
});
test('dates that move with the day of the run', () => {
    const d = (x, today = '2026-12-28') => readDate(x, today);
    for (const x of ['+30d', '+30', '30 days', '30d', '+ 30 days', ' +30D ']) assert.equal(d(x), '2027-01-27', x);
    assert.equal(d('today'), '2026-12-28'); assert.equal(d('Tomorrow'), '2026-12-29'); assert.equal(d('+0d'), '2026-12-28'); assert.equal(d('+2w'), '2027-01-11');
    assert.equal(d('+2 months'), '2027-02-28'); assert.equal(d('+1m', '2027-01-31'), '2027-02-28'); assert.equal(d('1 month', '2028-01-31'), '2028-02-29');
    for (const x of ['2027-02-10', '30', '-5d', 'next week', '10/02/2027', '']) assert.equal(d(x), x); assert.equal(d(null), '');
});
test('the form takes the same dates as the code', () => {
    const form = JSON.parse(readFileSync(new URL('../.actor/input_schema.json', import.meta.url))).properties;
    for (const f of ['checkIn', 'checkOut', 'dateFrom', 'dateTo']) {
        const re = new RegExp(form[f].pattern);
        for (const x of ['', '2027-02-10', '+30d', '+30', '30 days', 'today', 'Tomorrow', '+2w', '+1 month']) assert.match(x, re, `${f} ${x}`);
        for (const x of ['30', 'next week', '10/02/2027', '-5d']) assert.doesNotMatch(x, re, `${f} ${x}`);
    }
});
test('the form lists every chain the code knows, in the same order', () => {
    const { items } = JSON.parse(readFileSync(new URL('../.actor/input_schema.json', import.meta.url))).properties.chains;
    assert.deepEqual(items.enum, ['all', ...CHAIN_IDS]); assert.equal(items.enumTitles.length, items.enum.length); assert.equal(new Set(items.enum).size, items.enum.length);
});
test('children ages in any usual form', () => {
    assert.deepEqual(readAges([8, '4', { age: 2 }, null, 'x', 30]), [8, 4, 2]); assert.deepEqual(readAges(null), []);
});
test('the input page starts with the hotel URLs, check-in, check-out and nights, the rest is in optional sections', () => {
    const form = JSON.parse(readFileSync(new URL('../.actor/input_schema.json', import.meta.url))).properties; const keys = Object.keys(form);
    assert.deepEqual(keys.slice(0, 5), ['hotels', 'checkIn', 'checkOut', 'nights', 'stayMode']); assert.ok(form[keys[5]].sectionCaption); assert.ok(keys.slice(0, 5).every((k) => !form[k].sectionCaption));
    // Saved inputs and API calls without the new field keep their meaning: one price for the whole stay
    assert.equal(form.stayMode.default, 'whole_stay'); assert.equal(form.nights.default, 1);
    assert.ok(form.hotels.prefill.every((x) => x.startsWith('https://')));
    assert.equal(form.checkIn.prefill, undefined); // it would add a paid date to every list of dates
    // What the calendar sends, and what saved inputs hold
    for (const v of ['2027-02-10', '30 days', '1 day', '3 weeks', '2 months', '+30d', '+2w', 'today', 'tomorrow', '']) for (const k of ['checkIn', 'checkOut', 'dateFrom', 'dateTo']) assert.match(v, new RegExp(form[k].pattern), `${k} ${v}`);
    assert.equal(readDate('3 weeks', '2026-12-30'), '2027-01-20');
});
test('the next nights: each night alone or the whole stay', (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-30T10:00:00Z') }); // the past is judged by the clock
    const plan = (o) => planStays(o, '2026-12-30'); const week = ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05'];
    assert.deepEqual(plan({ nights: 7, stayMode: 'each_night' }), { starts: week, nights: 1 });
    assert.deepEqual(plan({ checkOut: '2027-01-06', nights: 3, stayMode: 'each_night' }), { starts: week, nights: 1 }); // check-out counts, not nights
    assert.deepEqual(plan({ checkIn: '2027-02-10', checkOut: '2027-02-13', nights: 1 }), { starts: ['2027-02-10'], nights: 3 });
    assert.deepEqual(plan({ checkIn: 'today', checkOut: '7 days' }), { starts: ['2026-12-30'], nights: 7 });
    assert.deepEqual(plan({ checkInDates: ['+7d', '+30d'], nights: 2, stayMode: 'each_night' }).starts, ['2027-01-06', '2027-01-07', '2027-01-29', '2027-01-30']);
    assert.deepEqual(plan({ nights: 3, stayMode: 'each_night', hasRange: true }), { starts: [], nights: 1 }); // the range alone says which nights
    // inputs without the new fields mean what they always meant
    assert.deepEqual(plan({ nights: 2 }), { starts: [], nights: 2 }); assert.deepEqual(plan({ checkIn: '+30d', checkInDates: ['+60d'], nights: 2 }), { starts: ['2027-01-29', '2027-02-28'], nights: 2 });
});
test('a stay that cannot be is refused with the reason', (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-30T10:00:00Z') });
    const problem = (o) => planStays(o, '2026-12-30').problem;
    assert.match(problem({ checkIn: '2027-02-10', checkOut: '2027-02-10' }), /must be after/); assert.match(problem({ checkIn: '2027-02-10', checkOut: '2027-02-31' }), /not a real calendar date/);
    assert.match(problem({ checkIn: '2027-02-10', checkOut: '2027-04-10' }), /at most 30 nights/); assert.equal(planStays({ checkIn: '2027-02-10', checkOut: '2027-04-10', stayMode: 'each_night' }, '2026-12-30').starts.length, 59);
    assert.match(problem({ checkInDates: ['+7d'], checkOut: '+9d' }), /needs a check-in date/); assert.match(problem({ stayMode: 'nightly' }), /not known/);
    assert.deepEqual(planStays({ checkIn: 'soon', nights: 3, stayMode: 'each_night' }, '2026-12-30').starts, ['soon']); // the date check of the run names it once
});
