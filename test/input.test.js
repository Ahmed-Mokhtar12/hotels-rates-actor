import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkFields, readAges } from '../src/input.js';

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
test('children ages in any usual form', () => {
    assert.deepEqual(readAges([8, '4', { age: 2 }, null, 'x', 30]), [8, 4, 2]); assert.deepEqual(readAges(null), []);
});
