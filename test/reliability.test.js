import test from 'node:test';
import assert from 'node:assert/strict';
import { isTransient, withRetry, createPacer, createDeadline, createGuard, createBlockWatch, createAddressPool, askTwice, gated } from '../src/reliability.js';
import { BlockedError } from '../src/http.js';

test('network trouble is retried, a block never', async () => {
    assert.ok(isTransient(new TypeError('fetch failed'))); assert.ok(isTransient(new Error('www.google.com HTTP 502')));
    assert.ok(!isTransient(new BlockedError('www.google.com returned 429 socket', 429))); assert.ok(!isTransient(new Error('HTTP 404')));
    let n = 0; assert.equal(await withRetry(async () => { if (++n < 3) throw new Error('terminated'); return 'ok'; }, { delays: [1, 1] }), 'ok'); assert.equal(n, 3);
    n = 0; await assert.rejects(withRetry(async () => { n++; throw new BlockedError('x', 429); }, { delays: [1, 1] })); assert.equal(n, 1);
});
test('parallel workers are spaced, and slower after a block', async () => {
    const p = createPacer(40); const t0 = Date.now(); const at = [];
    await Promise.all([1, 2, 3, 4].map(async () => { await p.wait('h'); at.push(Date.now() - t0); }));
    assert.ok(at[3] >= 115, `${at}`); p.slower(); assert.equal(p.delayMs, 80); for (let i = 0; i < 9; i++) p.slower(); assert.equal(p.delayMs, 320);
});
test('time budget closes before the limit', () => {
    const d = createDeadline(new Date(3600_000), 0); assert.equal(d.closing(3_400_000), false); assert.equal(d.closing(3_510_000), true); assert.ok(d.hardStopInMs < 3600_000 && d.hardStopInMs > 3_510_000);
    assert.equal(createDeadline(null).closing(), false);
});
test('a dead service is left alone', async () => {
    const g = createGuard({ maxFailures: 3 }); let calls = 0; const bad = () => g.run(async () => { calls++; throw new Error('down'); });
    for (let i = 0; i < 10; i++) await assert.rejects(bad()); assert.equal(calls, 3);
    const q = createGuard(); await assert.rejects(q.run(async () => { throw Object.assign(new Error('x'), { quota: true }); })); assert.ok(q.dead);
    // "not sold" is an answer, and a good answer starts the count again
    const n = createGuard({ maxFailures: 3, counts: (e) => e.message !== 'not sold' }); const fail = (m) => assert.rejects(n.run(async () => { throw new Error(m); }));
    for (let i = 0; i < 9; i++) await fail('not sold'); assert.ok(!n.dead);
    for (let i = 0; i < 4; i++) { await fail('down'); await fail('down'); await n.run(async () => 1); } assert.ok(!n.dead);
    for (let i = 0; i < 3; i++) await fail('down'); assert.match(n.dead, /3 failed calls in a row/);
});
test('blocks: longer waits, stop only when widespread', () => {
    const w = createBlockWatch(); assert.deepEqual([w.blocked(), w.blocked(), w.blocked(), w.blocked(), w.blocked()], [10000, 20000, 30000, 60000, 60000]); assert.equal(w.tripped, false);
    w.blocked(); w.blocked(); assert.equal(w.blocked(), 300000); assert.equal(w.tripped, false); for (let i = 0; i < 16; i++) w.blocked(); assert.equal(w.tripped, true);
    const few = createBlockWatch(); for (let i = 1; i <= 1000; i++) { if (i % 20 === 0) few.blocked(); else few.ok(); } assert.equal(few.tripped, false); // 5%
    const calm = createBlockWatch(); assert.equal(Array.from({ length: 80 }, () => calm.ok()).filter(Boolean).length, 2);
});
test('a blocked address rests, longer each time, and is not replaced', () => {
    const p = createAddressPool(3, { restMs: 100 }); const a = p.next(0); p.rest(a, 0); assert.equal(p.left(50), 2);
    for (let i = 0; i < 6; i++) assert.notEqual(p.next(50).id, a.id);
    assert.equal(p.left(100), 3); p.rest(a, 100); assert.equal(p.left(250), 2); assert.equal(p.left(300), 3);
    const q = createAddressPool(1, { restMs: 100 }); q.rest(q.next(0), 0); assert.equal(q.left(40), 0); assert.equal(q.waitMs(40), 60);
});
test('a slow address is swapped, a blocked one never, and nothing is swapped when every page is slow', () => {
    const p = createAddressPool(20, { tag: 't' }); const ids = () => new Set(Array.from({ length: 20 }, () => p.next(0).id));
    for (let i = 0; i < 6; i++) p.took(p.next(0), 2000);
    const slow = p.next(0); assert.equal(p.took(slow, 25000), true); assert.ok(!ids().has(slow.id)); assert.equal(ids().size, 20);
    assert.equal(p.took(p.next(0), 4900), false, 'under 5 s is normal');
    const blocked = p.next(0); p.rest(blocked, 0); assert.equal(p.took(blocked, 25000), false); assert.equal(p.left(1), 19);
    const q = createAddressPool(20); assert.ok(q.proven(0)); const g1 = q.next(1); q.ok(g1); const g2 = q.next(2); q.ok(g2); assert.equal(q.proven(3), g1); assert.equal(q.proven(4), g2); q.rest(g1, 5); assert.equal(q.proven(6), g2);
    const all = createAddressPool(20); for (let i = 0; i < 6; i++) all.took(all.next(0), 7900); assert.equal(all.took(all.next(0), 15000), false);
    const free = createAddressPool(5); for (let i = 0; i < 6; i++) free.took(free.next(0), 2000); assert.equal(free.took(free.next(0), 25000), false, 'the free plan has no other addresses');
});
test('a slow page is asked a second time: the first good answer wins, the other call is ended', async () => {
    const calls = []; const wait = (ms, value, slot = 0) => (signal, begun) => setTimeout(begun, slot) && new Promise((ok, no) => { const t = setTimeout(() => (value instanceof Error ? no(value) : ok(value)), ms); calls.push(signal); signal.addEventListener('abort', () => { clearTimeout(t); no(new Error('ended')); }); });
    const plan = (...list) => { calls.length = 0; let i = 0; return (...a) => list[i++](...a); };
    assert.equal(await askTwice(plan(wait(5, 'a')), { afterMs: 30 }), 'a'); assert.equal(calls.length, 1);
    assert.equal(await askTwice(plan(wait(500, 'a'), wait(5, 'b')), { afterMs: 10 }), 'b'); assert.equal(calls[0].aborted, true); assert.equal(calls[1].aborted, false);
    assert.equal(await askTwice(plan(wait(30, 'a'), wait(5, new Error('fetch failed'))), { afterMs: 10 }), 'a');
    const block = new Error('blocked'); await assert.rejects(askTwice(plan(wait(500, 'a'), wait(5, block)), { afterMs: 10, stop: (e) => e === block }), /blocked/); assert.equal(calls[0].aborted, true);
    await assert.rejects(askTwice(plan(wait(5, new Error('fetch failed'))), { afterMs: 50 }), /fetch failed/); assert.equal(calls.length, 1);
    assert.equal(await askTwice(plan(wait(20, 'a')), { afterMs: null }), 'a');
    assert.equal(await askTwice(plan(wait(60, 'a', 50)), { afterMs: 30 }), 'a'); assert.equal(calls.length, 1, 'waiting for a free slot is not lateness');
});

test('requests waiting in line when a site refuses are called off, not sent', async () => {
    const pacer = createPacer(20); let off = null; const sent = []; const refusal = new Error('refused');
    const client = { hasProxy: false, request: async (url, { onStart }) => { await pacer.wait('one.example'); onStart?.(); sent.push(url); off = refusal; throw refusal; } };
    const g = gated(client, () => off); assert.equal(g.hasProxy, false);
    const all = await Promise.allSettled(['a', 'b', 'c', 'd', 'e'].map((u) => g.request(u)));
    assert.deepEqual(sent, ['a']); assert.ok(all.every((x) => x.reason === refusal));
    off = null; let started = 0; await assert.rejects(g.request('f', { onStart: () => { started++; } })); assert.equal(started, 1); // the caller's own onStart still runs
});
