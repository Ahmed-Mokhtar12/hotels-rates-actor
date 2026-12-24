import test from 'node:test';
import assert from 'node:assert/strict';
import { createShare, storeName } from '../src/share.js';
import { createPacer } from '../src/reliability.js';

const log = { info() {}, debug() {} };
const memory = () => { const m = new Map(); return { m, setValue: async (k, v) => { if (v === null) m.delete(k); else m.set(k, v); }, getValue: async (k) => m.get(k) ?? null, forEachKey: async (f) => { for (const k of [...m.keys()]) f(k); } }; };
test('runs in one account share the speed, and get it back', async () => {
    const st = memory(); const seen = {}; const mk = (id) => createShare({ openStore: async () => st, runId: id, onCount: (n) => { seen[id] = n; }, log, everyMs: 20 });
    const [a, b, c] = ['a', 'b', 'c'].map(mk); await a.start(); assert.equal(seen.a, 1); await b.start(); await c.start(); await new Promise((r) => setTimeout(r, 60)); assert.deepEqual(seen, { a: 3, b: 3, c: 3 });
    await b.stop(); await c.stop(); await new Promise((r) => setTimeout(r, 60)); assert.equal(seen.a, 1); await a.stop(); assert.equal(st.m.size, 0);
    st.m.set('RUN-dead', { at: Date.now() - 300_000 }); await a.start(); assert.equal(seen.a, 1); await a.stop();
});
test('no storage: the run goes on alone', async () => {
    let n = null; const s = createShare({ openStore: async () => { throw new Error('forbidden'); }, runId: 'x', onCount: (k) => { n = k; }, log, everyMs: 5 }); await s.start(); await new Promise((r) => setTimeout(r, 40)); await s.stop(); assert.equal(n, 1);
    const p = createPacer(400); p.share(3); assert.equal(p.delayMs, 1200);
});
test('each Actor has its own storage: with limited permissions it cannot open one made by another Actor', () => {
    assert.equal(storeName('9Ffh7ZOX'), 'hotels-direct-rates-speed-9ffh7zox'); assert.notEqual(storeName('A1'), storeName('B2')); assert.equal(storeName(undefined), 'hotels-direct-rates-speed');
});
