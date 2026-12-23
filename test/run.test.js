// Whole runs against a fake network: a run must end well and deliver every hotel once, whatever breaks around it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const BASE = { checkIn: '2030-01-10', useProxy: false, chains: ['hilton'], locations: ['Test City'], minGoogleDelayMs: 5 };
function setup(input) {
    const dir = mkdtempSync(path.join(tmpdir(), 'run-')); const kv = path.join(dir, 'key_value_stores/default');
    mkdirSync(kv, { recursive: true }); writeFileSync(path.join(kv, 'INPUT.json'), JSON.stringify({ ...BASE, ...input }));
    return dir;
}
function run(dir, fake = {}, env = {}) {
    return new Promise((resolve) => {
        const p = spawn('node', ['--import', './test/fake/network.mjs', 'src/main.js'], { cwd: ROOT, env: { ...process.env, CRAWLEE_STORAGE_DIR: dir, APIFY_LOCAL_STORAGE_DIR: dir, CRAWLEE_PURGE_ON_START: '0', APIFY_PURGE_ON_START: '0', FAKE: JSON.stringify(fake), FAKE_LOG: path.join(dir, 'requests.log'), DIRECTRATE_API_KEY: 'test', RETRY_DELAY_MS: '20', ...env } });
        let log = ''; p.stdout.on('data', (d) => { log += d; }); p.stderr.on('data', (d) => { log += d; });
        const t0 = Date.now();
        p.on('close', (code, signal) => {
            const ds = path.join(dir, 'datasets/default');
            // the local storage writes plain files: a kill can leave a half-written one, which the platform's storage never has
            for (const d of signal ? [ds, path.join(dir, 'key_value_stores/default')] : []) for (const f of existsSync(d) ? readdirSync(d) : []) { try { if (f.endsWith('.json')) JSON.parse(readFileSync(path.join(d, f), 'utf8')); } catch { rmSync(path.join(d, f)); } }
            const rows = existsSync(ds) ? readdirSync(ds).filter((f) => /^\d+\.json$/.test(f)).map((f) => JSON.parse(readFileSync(path.join(ds, f), 'utf8'))) : [];
            const req = existsSync(path.join(dir, 'requests.log')) ? readFileSync(path.join(dir, 'requests.log'), 'utf8').trim().split('\n').map((x) => JSON.parse(x)) : [];
            resolve({ code, signal, log, rows, req, ms: Date.now() - t0, sums: rows.filter((r) => r.rowType === 'hotelSummary'), rates: rows.filter((r) => r.rowType === 'rate'), errors: rows.filter((r) => r.rowType === 'error') });
        });
    });
}
const uniq = (r) => new Set(r.sums.map((s) => `${s.hotelKey}|${s.checkIn}`)).size;
const T = { concurrency: true };

test('whole runs', T, async (t) => {
    await Promise.all([
        t.test('normal run: every hotel once, with a price', async () => {
            const r = await run(setup({}), {});
            assert.equal(r.code, 0, r.log); assert.equal(r.sums.length, 20); assert.equal(uniq(r), 20); assert.equal(r.rates.length, 20);
        }),
        t.test('network trouble on every 4th request loses nothing', async () => {
            const r = await run(setup({}), { netFailEvery: 4 });
            assert.equal(r.code, 0, r.log); assert.equal(uniq(r), 20); assert.equal(r.rates.length, 20); assert.equal(r.errors.length, 0);
        }),
        t.test('pages that come empty are read once more', async () => {
            const r = await run(setup({}), { emptyFirst: true });
            assert.equal(r.code, 0, r.log); assert.equal(r.sums.length, 20); assert.equal(r.rates.length, 20);
        }),
        t.test('killed in the middle, then restarted: goes on, no hotel twice', async () => {
            const dir = setup({});
            const a = await run(dir, { crashAfter: 12 }); assert.equal(a.signal, 'SIGKILL'); assert.ok(a.sums.length > 0 && a.sums.length < 20, `${a.sums.length}`);
            const b = await run(dir, {});
            assert.equal(b.code, 0, b.log); assert.equal(b.sums.length, 20); assert.equal(uniq(b), 20); assert.match(b.log, /continues after a restart/); assert.match(b.log, /20 of 20 hotel-stays priced/);
            assert.equal(b.req.filter((x) => typeof x.google === 'string').length, a.req.filter((x) => typeof x.google === 'string').length, 'the hotel list is not searched again');
        }),
        t.test('moved to another server: starts nothing new, the restart finishes the job', async () => {
            const dir = setup({});
            const a = await run(dir, { migrateAfter: 6 }); assert.ok(a.sums.length < 20, `${a.sums.length}`);
            const b = await run(dir, {});
            assert.equal(b.sums.length, 20, b.log); assert.equal(uniq(b), 20); assert.equal(b.rates.length, 20);
        }),
        t.test('time limit too short: ends well before it, the rest is reported', async () => {
            const r = await run(setup({ hotels: Array.from({ length: 200 }, (_, i) => `google:ChTestHotel${String(i).padStart(4, '0')}`), chains: [], locations: [] }), { slowMs: 700, hotels: 200 }, { TEST_TIMEOUT_AT: new Date(Date.now() + 15000).toISOString() });
            assert.equal(r.code, 0, r.log); assert.ok(r.ms < 15000, `${r.ms}`); assert.ok(r.sums.length > 20);
            assert.equal(r.sums.length + r.errors.filter((e) => e.code === 'time_limit').length, 200); assert.match(r.log, /not read because of the run time limit/);
        }),
        t.test('Google blocks everything: ends well, no block is retried, every hotel has a reason', async () => {
            const r = await run(setup({ hotels: Array.from({ length: 80 }, (_, i) => `google:ChTestHotel${String(i).padStart(4, '0')}`), chains: [], locations: [] }), { blockAll: true, hotels: 80 }, { TEST_PAUSE_SCALE: '0.001' });
            assert.equal(r.code, 0, r.log); assert.equal(uniq(r), 80); assert.equal(r.rates.length, 0);
            assert.ok(r.req.length <= 60, `${r.req.length} requests`); assert.equal(new Set(r.req.map((x) => x.google)).size, r.req.length, 'asked twice');
            assert.ok(r.sums.every((s) => s.googleStatus === 'blocked' && s.noPriceReason));
        }),
        t.test('Google blocks 1 request in 25: the run goes on, only the blocked hotels are missing', async () => {
            const r = await run(setup({ hotels: Array.from({ length: 150 }, (_, i) => `google:ChTestHotel${String(i).padStart(4, '0')}`), chains: [], locations: [] }), { blockEvery: 25, hotels: 150 }, { TEST_PAUSE_SCALE: '0.001' });
            assert.equal(r.code, 0, r.log); assert.equal(uniq(r), 150); assert.equal(r.rates.length, 144); assert.equal(r.sums.filter((s) => s.googleStatus === 'blocked').length, 6);
        }),
        t.test('chain API fills hotels without an official price', async () => {
            const r = await run(setup({}), { apiHotels: 5 });
            assert.equal(r.code, 0, r.log); assert.equal(r.rates.filter((x) => x.source === 'chain_api').length, 5); assert.equal(uniq(r), 20);
        }),
        t.test('chain API down or out of credits: Google prices still come, few calls are made', async () => {
            for (const api of ['down', 'quota']) {
                const r = await run(setup({}), { apiHotels: 5, api });
                assert.equal(r.code, 0, r.log); assert.equal(uniq(r), 20); assert.equal(r.rates.length, 15);
                assert.ok(r.req.filter((x) => /compset|shop/.test(x.api || '')).length <= 8);
            }
        }),
    ]);
});
