import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CHAIN_IDS } from '../src/chains.js';
import { checkFields, readAges, readDate } from '../src/input.js';

test('a near miss names the right field, an unknown field only warns', () => {
    const use = (o) => checkFields(o).wrong.map((x) => x.use);
    assert.deepEqual(use({ checkin: 'x' }), ['"checkIn"']); assert.deepEqual(use({ check_in: 'x' }), ['"checkIn"']);
    assert.deepEqual(use({ checkOut: 'x' }), ['"nights"']); assert.deepEqual(use({ childrenAge: [1] }), ['"childrenAges"']);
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
    for (const f of ['checkIn', 'dateFrom', 'dateTo']) {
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
