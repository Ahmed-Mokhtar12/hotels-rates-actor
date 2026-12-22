import test from 'node:test';
import assert from 'node:assert/strict';
import { applyFx } from '../src/fx.js';
import { makeRate } from '../src/schema.js';
test('fx applied to direct row; google rows marked live', () => {
    const r = applyFx(makeRate({ source: 'direct', priceTotalInclTax: 1000, pricePerNightInclTax: 500, currencyReturned: 'AED' }), { rate: 0.2723, date: '2026-12-16', source: 'x' }, 'USD');
    assert.equal(r.priceTotalConverted, 272.3); assert.equal(r.currencyConverted, 'USD'); assert.equal(r.fxDate, '2026-12-16');
    assert.match(makeRate({ source: 'google_official' }).fxSource, /google/);
});
