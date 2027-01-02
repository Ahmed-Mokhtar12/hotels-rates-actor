// Whole runs against a fake network: a run must end well and deliver every hotel once, whatever breaks around it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const BASE = { useGooglePrices: true, useChainApi: false, checkIn: '2030-01-10', useProxy: false, chains: ['hilton'], locations: ['Test City'], minGoogleDelayMs: 5 };
function setup(input) {
    const dir = mkdtempSync(path.join(tmpdir(), 'run-')); const kv = path.join(dir, 'key_value_stores/default');
    mkdirSync(kv, { recursive: true }); writeFileSync(path.join(kv, 'INPUT.json'), JSON.stringify({ ...BASE, ...input }));
    return dir;
}
function run(dir, fake = {}, env = {}) {
    return new Promise((resolve) => {
        const p = spawn('node', ['--import', './test/fake/network.mjs', 'src/main.js'], { cwd: ROOT, env: { ...process.env, CRAWLEE_STORAGE_DIR: dir, APIFY_LOCAL_STORAGE_DIR: dir, CRAWLEE_PURGE_ON_START: '0', APIFY_PURGE_ON_START: '0', FAKE: JSON.stringify(fake), FAKE_LOG: path.join(dir, 'requests.log'), DIRECTRATE_API_KEY: 'dr-secret-key', SCRAPERCOMPANY_API_KEY: 'sk-secret-key', RETRY_DELAY_MS: '20', ...env } });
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
        t.test('killed before or after the rows of a hotel were saved: each hotel still comes once', async () => {
            for (const arrived of [true, false]) {
                const dir = setup({}); const a = await run(dir, { migrateAfter: 6 }); assert.ok(a.sums.length > 0 && a.sums.length < 20);
                const file = path.join(dir, 'key_value_stores/default/STATE.json'); const state = JSON.parse(readFileSync(file, 'utf8'));
                const stay = Object.keys(state.done).find((k) => state.done[k]); assert.ok(stay);
                // the last thing the run wrote was "this hotel is being saved"; its rows came through, or they did not
                state.saving[stay] = state.done[stay]; delete state.done[stay]; writeFileSync(file, JSON.stringify(state));
                const ds = path.join(dir, 'datasets/default');
                if (!arrived) {
                    const rows = readdirSync(ds).filter((f) => /^\d+\.json$/.test(f)).sort().map((f) => JSON.parse(readFileSync(path.join(ds, f), 'utf8'))); rmSync(ds, { recursive: true }); mkdirSync(ds);
                    rows.filter((x) => `${x.hotelKey}|${x.checkIn}` !== stay).forEach((x, i) => writeFileSync(path.join(ds, `${String(i + 1).padStart(9, '0')}.json`), JSON.stringify(x)));
                }
                const b = await run(dir, {}); assert.equal(b.sums.length, 20, b.log); assert.equal(uniq(b), 20); assert.equal(b.rates.length, 20); assert.match(b.log, /20 of 20 hotel-stays priced/);
            }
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
        t.test('Google blocks 1 request in 25: the run goes on, a blocked page is asked once more at the end', async () => {
            const r = await run(setup({ hotels: Array.from({ length: 150 }, (_, i) => `google:ChTestHotel${String(i).padStart(4, '0')}`), chains: [], locations: [] }), { blockEvery: 25, hotels: 150 }, { TEST_PAUSE_SCALE: '0.001' });
            assert.equal(r.code, 0, r.log); assert.equal(uniq(r), 150); assert.equal(r.rates.length, 150); assert.equal(r.req.length, 156);
        }),
        t.test('chain price service beside Google prices: the chain\'s own price for every hotel, and the gap uses it', async () => {
            const r = await run(setup({ useChainApi: true }), { apiHotels: 5 });
            assert.equal(r.code, 0, r.log); assert.equal(uniq(r), 20); assert.equal(r.rates.filter((x) => x.source === 'chain_api').length, 20); assert.equal(r.sums.filter((x) => x.googleOfficial != null).length, 15);
            assert.ok(r.sums.every((x) => x.chainApiOfficial === 120 && x.charged && x.priceFor === 'everyone'));
            assert.ok(r.sums.every((x) => x.otaMin == null || x.parityDiff === 120 - x.otaMin), JSON.stringify(r.sums[0]));
        }),
        t.test('chain price service: killed in the middle, then restarted, no hotel twice', async () => {
            const dir = setup({ useChainApi: true, checkInDates: ['2030-01-11'] }); const a = await run(dir, { crashAfter: 30 }); assert.equal(a.signal, 'SIGKILL');
            const b = await run(dir, {}); assert.equal(b.code, 0, b.log); assert.equal(b.sums.length, 40); assert.equal(uniq(b), 40); assert.match(b.log, /40 of 40 hotel-stays priced/);
        }),
        t.test('chain API down or out of credits: Google prices still come, few calls are made', async () => {
            for (const api of ['down', 'quota']) {
                const r = await run(setup({ useChainApi: true }), { apiHotels: 5, api });
                assert.equal(r.code, 0, r.log); assert.equal(uniq(r), 20); assert.equal(r.rates.length, 15);
                assert.ok(r.req.filter((x) => /compset|shop/.test(x.api || '')).length <= 8);
            }
        }),
        t.test('one hotel written in three ways is charged once', async () => {
            const r = await run(setup({ hotels: ['Hilton Test City 3', 'hilton  test city 3', 'Hilton Test City 3 Hotel', 'google:ChTestHotel0003'], chains: [], locations: [] }), {});
            assert.equal(r.code, 0, r.log); assert.equal(r.sums.length, 3); assert.equal(r.rates.length, 1);
            assert.equal(r.sums.filter((s) => s.charged).length, 1); assert.equal(r.sums.filter((s) => s.duplicateOf && s.status === 'duplicate').length, 2);
        }),
        t.test('many dates are read side by side, each row with its own date', async () => {
            const dates = Array.from({ length: 12 }, (_, n) => `2030-01-${11 + n}`);
            const r = await run(setup({ useChainApi: false, hotels: ['Hilton Test City 3', 'google:ChTestHotel0005', 'Hilton Test City 7'], checkIn: dates[0], checkInDates: dates, chains: [], locations: [], includeAllOffers: true }), { slowMs: 300, days: 'any' });
            assert.equal(r.code, 0, r.log); assert.equal(r.sums.length, 36); assert.equal(uniq(r), 36); assert.equal(r.sums.filter((s) => s.charged).length, 36);
            for (const d of dates) assert.equal(r.sums.filter((s) => s.checkIn === d && s.googleOfficial > 0).length, 3, d);
            assert.ok(r.rates.length >= 36 && r.rates.every((x) => r.sums.some((s) => s.hotelKey === x.hotelKey && s.checkIn === x.checkIn && s.googleEntityKey === x.googleEntityKey)));
            const at = r.req.filter((x) => x.google != null).map((x) => x.t); assert.ok(at.at(-1) - at[0] < 36 * 300 * 0.5, 'not one after the other');
        }),
        t.test('a date on which nobody sells does not stop the other dates', async () => {
            const r = await run(setup({ useChainApi: false, hotels: Array.from({ length: 110 }, (_, n) => `google:ChTestHotel${String(n).padStart(4, '0')}`), checkInDates: ['2030-01-11', '2030-01-12'], chains: [], locations: [], maxConcurrency: 10 }), { days: 'any', soldOut: '2030-01-11' });
            assert.equal(r.sums.filter((s) => s.checkIn === '2030-01-12' && s.status === 'priced').length, 110, r.log);
            const none = r.errors.filter((e) => e.code === 'no_prices_for_date'); assert.ok(none.length >= 1 && none.every((e) => e.checkIn === '2030-01-11'));
            assert.equal(r.sums.filter((s) => s.checkIn === '2030-01-11').length + none.length, 110);
        }),
        t.test('the hotel is looked up once for all dates', async () => {
            const r = await run(setup({ useChainApi: false, hotels: ['Hilton Test City 3'], checkInDates: ['2030-01-11', '2030-01-12'], chains: [], locations: [] }), {});
            assert.equal(r.req.filter((x) => typeof x.google === 'string').length, 1); assert.equal(new Set(r.sums.map((s) => s.googleEntityKey)).size, 1); assert.equal(r.sums.length, 3);
            assert.equal(r.sums.filter((s) => s.charged).length, 1, 'the page is for 10 January only'); assert.equal(r.sums.filter((s) => s.googleStatus === 'date_mismatch' && s.message).length, 2);
        }),
        t.test('a misspelled field stops the run, free, with the right name', async () => {
            const r = await run(setup({ checkin: '2030-01-10' }), {});
            assert.equal(r.code, 0, r.log); assert.equal(r.req.length, 0); assert.equal(r.rows.length, 1); assert.equal(r.rows[0].code, 'unknown_field'); assert.match(r.rows[0].message, /"checkIn"/);
        }),
        t.test('more than 5 locations is refused before any request', async () => {
            const r = await run(setup({ locations: ['A', 'B', 'C', 'D', 'E', 'F'] }), {});
            assert.notEqual(r.code, 0); assert.equal(r.req.length, 0); assert.match(r.log, /at most 5/);
        }),
        t.test('nobody sells rooms on the date: the rest is not read, every hotel has a row', async () => {
            const r = await run(setup({ hotels: Array.from({ length: 160 }, (_, i) => `google:ChTestHotel${String(i).padStart(4, '0')}`), chains: [], locations: [] }), { hotels: 160, prices: 'none' });
            assert.equal(r.code, 0, r.log); const hotelPages = new Set(r.req.map((x) => x.google)).size; assert.ok(hotelPages >= 100 && hotelPages <= 110, `${hotelPages}`);
            assert.equal(new Set(r.rows.map((x) => x.hotelKey)).size, 160); assert.equal(r.rates.length, 0);
        }),
        t.test('Google changes its page for everybody: the run fails and says so', async () => {
            const r = await run(setup({ hotels: Array.from({ length: 60 }, (_, i) => `google:ChTestHotel${String(i).padStart(4, '0')}`), chains: [], locations: [] }), { hotels: 60, prices: 'unknown' });
            assert.notEqual(r.code, 0); assert.match(r.log, /changed its hotel page/); assert.equal(r.rates.length, 0); assert.ok(r.req.length < 40, `${r.req.length}`);
        }),
        t.test('a moving date is read for the right day, a day in the past does not stop the others', async () => {
            const day = (n) => new Date(Date.parse(new Date().toISOString().slice(0, 10)) + n * 864e5).toISOString().slice(0, 10);
            const r = await run(setup({ hotels: ['google:ChTestHotel0003'], chains: [], locations: [], checkIn: '+30d', checkInDates: ['2020-01-01'] }), { days: `${day(30)},${day(31)}` });
            assert.equal(r.code, 0, r.log); assert.deepEqual(r.sums.map((s) => s.checkIn), [day(30)]); assert.equal(r.rates.length, 1); assert.deepEqual(r.errors.map((e) => e.code), ['past_date']);
        }),
        t.test('five proxy addresses: a normal start, then one page at a time with a pause', async () => {
            const r = await run(setup({ hotels: Array.from({ length: 40 }, (_, i) => `google:ChTestHotel${String(i).padStart(4, '0')}`), chains: [], locations: [] }), { hotels: 40 }, { TEST_ADDRESSES: '5', TEST_FEW_DELAY_MS: '120' });
            assert.equal(r.code, 0, r.log); assert.equal(uniq(r), 40); assert.match(r.log, /5 proxy addresses/);
            const t = r.req.map((x) => x.t).sort((x, y) => x - y); assert.ok(t.at(-1) - t[30] >= 9 * 100, `${t.at(-1) - t[30]}`);
        }),
        t.test('time limit during the search: the cut list is not kept, a run started again finds every hotel', async () => {
            const dir = setup({ chains: ['hilton', 'marriott', 'ihg'] });
            // counted from the start of the program itself: on a busy computer the start alone can take most of the 9 seconds
            const a = await run(dir, { slowMs: 900 }, { TEST_TIMEOUT_MS: '9000' });
            assert.ok(a.errors.some((e) => e.code === 'time_limit'), a.log); assert.ok(a.sums.length < 20);
            const b = await run(dir, {}); assert.equal(b.code, 0, b.log); assert.equal(uniq(b), 20); assert.equal(b.sums.length, 20);
        }),
        t.test('all chains: one row names those that are not in the place', async () => {
            const r = await run(setup({ chains: ['all'] }), {});
            assert.equal(r.code, 0, r.log); assert.equal(uniq(r), 20); assert.equal(r.errors.length, 1, JSON.stringify(r.errors)); assert.match(r.errors[0].message, /Marriott International.*Toyoko INN/); assert.doesNotMatch(r.errors[0].message, /: Hilton|, Hilton/);
        }),
        t.test('no prices from Google: only what the hotels\' own websites sell, the rest says why', async () => {
            const own = { useGooglePrices: false, useChainApi: false, chains: ['hilton', 'rosewood'] }; const fast = { TEST_DIRECT_DELAY_MS: '5' };
            const r = await run(setup(own), { ownSite: 'sells' }, fast);
            assert.equal(r.code, 0, r.log); assert.equal(uniq(r), 20); assert.equal(r.rates.length, 10, r.log);
            for (const x of r.rates) assert.deepEqual([x.source, x.provider, x.priceTotalInclTax, x.priceBeforeTax], ['direct', 'rosewoodhotels.com', 77, 62]);
            for (const s of r.sums) { assert.equal(s.googleOfficial, null); assert.equal(s.otaMin, null); assert.equal(s.charged, s.lowestDirect === 77); }
            const [sold, not] = [r.sums.filter((s) => s.status === 'priced'), r.sums.filter((s) => s.status === 'not_read')];
            assert.equal(sold.length, 10); assert.equal(sold[0].priceSite, 'rosewoodhotels.com'); assert.equal(not.length, 10); assert.match(not[0].message, /own website/);
            // a refusal: the site is left alone, nothing is charged and no Google price takes its place
            const b = await run(setup({ ...own, maxConcurrency: 1 }), { ownSite: 'refuses' }, fast);
            assert.equal(b.code, 0, b.log); assert.equal(b.rates.length, 0); assert.equal(b.req.filter((x) => x.own).length, 1); assert.equal(b.req.filter((x) => x.hilton).length, 0);
            assert.ok(b.sums.every((s) => !s.charged && s.status === 'not_read'));
            // a typed hotel name: Google finds the hotel, its own website gives the price
            const c = await run(setup({ ...own, hotels: ['Hilton Test City 4', 'Hilton Test City 5'], chains: [], locations: [] }), { ownSite: 'sells', days: 'any' }, fast);
            assert.equal(c.code, 0, c.log); assert.deepEqual(c.sums.map((s) => s.status).sort(), ['not_read', 'priced']); assert.deepEqual(c.rates.map((x) => x.provider), ['rosewoodhotels.com']);
            // an address of the brand: no request to Google at all
            const d = await run(setup({ ...own, hotels: ['https://www.rosewoodhotels.com/en/doha'], chains: [], locations: [] }), { ownSite: 'sells' }, fast);
            assert.equal(d.rates.length, 1, d.log); assert.equal(d.req.filter((x) => 'google' in x).length, 0);
        }),
        t.test('chains in the open hotel list: no request to Google, prices from their own site, also over two dates', async () => {
            const own = { useGooglePrices: false, useChainApi: false, chains: ['travelodge'], locations: ['London'], maxHotelsPerChainLocation: 4, currency: 'GBP', dateFrom: '2030-01-10', dateTo: '2030-01-11' }; const fast = { TEST_DIRECT_DELAY_MS: '5' };
            const r = await run(setup(own), {}, fast);
            assert.equal(r.code, 0, r.log); assert.equal(r.req.filter((x) => 'google' in x).length, 0); assert.equal(r.errors.length, 0, JSON.stringify(r.errors));
            assert.equal(r.sums.length, 8, r.log); assert.equal(uniq(r), 8); assert.equal(r.rates.length, 8);
            for (const s of r.sums) { assert.equal(s.lowestDirect, 55); assert.equal(s.status, 'priced'); assert.equal(s.charged, true); assert.equal(s.chainVerifiedBy, 'hotel_list'); assert.equal(s.googleEntityKey, null); assert.match(s.hotelKey, /^https:\/\/www\.travelodge\.co\.uk\/hotels\/\d+\//); assert.match(s.hotelName, /^Travelodge London/); assert.ok(s.distanceKm < 10); }
            // killed in the middle: goes on, no hotel twice, still without Google
            const dir = setup({ ...own, dateFrom: null, dateTo: null, maxHotelsPerChainLocation: 12, maxConcurrency: 2 }); const a = await run(dir, { crashAfter: 5 }, fast); assert.equal(a.signal, 'SIGKILL');
            const b = await run(dir, {}, fast); assert.equal(b.code, 0, b.log); assert.equal(b.sums.length, 12); assert.equal(uniq(b), 12); assert.equal(b.req.filter((x) => 'google' in x).length, 0);
        }),
        t.test('the open hotel list and Google side by side: each chain from its own source', async () => {
            const own = { useGooglePrices: false, chains: ['marriott', 'hilton'], locations: ['Riyadh'], maxHotelsPerChainLocation: 5, maxDistanceKm: 2000 };
            const r = await run(setup(own), { days: 'any' }, { DIRECTRATE_API_KEY: 'dr-secret-key' });
            assert.equal(r.code, 0, r.log); assert.ok(r.req.some((x) => typeof x.google === 'string')); assert.ok(!r.req.some((x) => /marriott/i.test(x.google)));
            const by = (c) => r.sums.filter((s) => s.chain === c); assert.equal(by('marriott').length, 5, r.log); assert.equal(by('hilton').length, 5);
            assert.ok(by('marriott').every((s) => s.website.startsWith('https://www.marriott.com/') && s.googleStatus === 'not_used'));
            // switched off, or with Google's prices on, every chain is searched on Google
            const off = await run(setup({ ...own, useHotelList: false }), { days: 'any' }); assert.ok(off.req.some((x) => /marriott/i.test(x.google)), off.log);
            const g = await run(setup({ ...own, useGooglePrices: true }), { days: 'any' }); assert.ok(g.req.some((x) => /marriott/i.test(x.google)), g.log);
        }),
        t.test('two addresses of one chain hotel are paid once', async () => {
            const two = ['', 'rooms/'].map((x) => `https://www.hilton.com/en/hotels/lonhitw-london-hilton-on-park-lane/${x}`);
            const r = await run(setup({ useGooglePrices: false, useChainApi: true, chains: [], locations: [], hotels: two }), { days: 'any' }, { DIRECTRATE_API_KEY: 'dr-secret-key', ACTOR_TEST_PAY_PER_EVENT: 'true' });
            assert.equal(r.code, 0, r.log); assert.equal(r.sums.filter((s) => s.charged).length, 1, JSON.stringify(r.sums.map((s) => [s.hotelKey, s.status, s.charged, s.chainApiStatus, s.googleEntityKey])));
        }),
        t.test('a long list of typed names does not fill the memory', async () => {
            // The memory limit of the Dockerfile, and pages as long as the real ones
            const limits = readFileSync(path.join(ROOT, 'Dockerfile'), 'utf8').match(/--max-[a-z-]+=\d+/g).join(' ');
            const r = await run(setup({ useChainApi: false, hotels: Array.from({ length: 120 }, (_, i) => `Hilton Test City ${i + 1}`), chains: [], locations: [], minGoogleDelayMs: 1 }), { pageChars: 3e6, hotels: 130 }, { NODE_OPTIONS: limits });
            assert.equal(r.code, 0, r.log.slice(-1500)); assert.equal(uniq(r), 120); assert.equal(r.rates.length, 120);
        }),
        t.test('chain price service, without Google prices: public rate, member rate, sold out, and out of credits', async () => {
            const own = { useChainApi: true, useGooglePrices: false, useHotelList: false, chainApiMaxCredits: 25 }; const at = { days: 'any' }; const calls = (r, x) => r.req.filter((q) => (q.api || '').endsWith(x)).length;
            const secret = (r) => { assert.ok(!r.log.includes('dr-secret-key'), 'key in the log'); assert.ok(!JSON.stringify(r.rows).includes('dr-secret-key'), 'key in the rows'); };
            const mar = { ...own, chains: ['marriott'] }; const m = { ...at, api: 'member', marriott: true };
            const [pub, member, both, tight, sold, quota, late, budget, bare, full] = await Promise.all([run(setup(own), at), run(setup(mar), m), run(setup({ ...mar, chainPublicRate: true }), m),
                run(setup({ ...mar, chainPublicRate: true, chainApiMaxCredits: 9 }), m), run(setup(own), { ...at, api: 'soldOut' }), run(setup(own), { ...at, api: 'quota' }), run(setup({ ...mar, chainPublicRate: true, chainApiMaxCredits: 12 }), { ...m, quotaAfter: 4 }),
                run(setup({ ...mar, chainPublicRate: true }), m, { ACTOR_TEST_PAY_PER_EVENT: 'true', ACTOR_MAX_TOTAL_CHARGE_USD: '6' }),
                run(setup({ ...mar, chainPublicRate: true }), { ...m, noCurrency: true }), run(setup({ ...mar, chainPublicRate: true }), { ...m, api: 'soldOut' })]);
            assert.ok(both.rates.every((x) => x.currencyReturned === 'USD')); // a price always says its currency
            assert.equal(bare.rates.length, 0, bare.log); assert.ok(bare.sums.every((s) => !s.charged && !s.publicRateCharged && s.chainApiStatus === 'error'));
            assert.ok(full.sums.every((s) => s.chainApiStatus === 'sold_out' && !s.charged && s.status === 'no_price'), JSON.stringify(full.sums[0])); assert.equal(calls(full, '/compset'), 0);
            for (const r of [pub, member, both, tight, sold, quota, late]) { assert.equal(r.code, 0, r.log); assert.equal(uniq(r), 20, r.log); secret(r); }
            assert.ok(pub.sums.every((s) => s.chainApiOfficial === 120 && s.lowestMember == null && s.status === 'priced' && s.priceFor === 'everyone' && !s.publicRateCharged && s.message == null), JSON.stringify(pub.sums[0])); assert.equal(calls(pub, '/shop'), 0);
            // the member rate alone is never the hotel's public price, and the row says whose price it is
            assert.ok(member.sums.every((s) => s.chainApiOfficial == null && s.lowestMember === 108 && s.status === 'priced' && s.priceFor === 'members' && /members/.test(s.message) && s.charged && !s.publicRateCharged), JSON.stringify(member.sums[0]));
            assert.ok(member.rates.every((x) => x.memberRate === true && x.priceCondition === 'member')); assert.equal(calls(member, '/shop'), 0); assert.equal(calls(member, '/compset'), 1);
            // the public rate was asked for: one call per hotel gives both, without the group call
            assert.ok(both.sums.every((s) => s.chainApiOfficial === 120 && s.lowestMember === 108 && s.priceFor === 'everyone' && s.publicRateCharged), JSON.stringify([both.sums[0], both.log.slice(-900)])); assert.equal(both.rates.length, 40);
            assert.equal(calls(both, '/shop'), 20); assert.equal(calls(both, '/compset'), 0);
            // a small limit: every hotel has its member rate first, the rest of the credits buys public rates (5 for the group, 4 more)
            assert.equal(tight.sums.filter((s) => s.lowestMember === 108).length, 20); assert.equal(tight.sums.filter((s) => s.chainApiOfficial === 120).length, 4); assert.equal(tight.sums.filter((s) => s.publicRateCharged).length, 4);
            // the user's budget ends: no public rate is delivered that was not paid for
            assert.equal(budget.code, 0, budget.log); assert.equal(budget.sums.length, 20); // every hotel has a row, also those the budget does not cover
            assert.equal(budget.sums.filter((s) => s.publicRateCharged).length, 3); assert.equal(budget.sums.filter((s) => s.charged).length, 3); // never one event over the budget
            assert.equal(budget.sums.filter((s) => s.chainApiStatus === 'over_budget' && !s.charged && /maximum cost/.test(s.message)).length, budget.sums.length - 3); assert.equal(calls(budget, '/shop'), 3); // not asked for what cannot be paid
            assert.ok(budget.sums.every((s) => (s.chainApiOfficial != null) === s.publicRateCharged)); assert.equal(budget.rates.filter((r) => !r.memberRate).length, budget.sums.filter((s) => s.publicRateCharged).length);
            assert.ok(sold.sums.every((s) => s.status === 'no_price' && !s.charged && /sold out/.test(s.noPriceReason)), sold.sums[0].noPriceReason);
            // credits used up: no price, no charge, one refused call; prices already received stay
            assert.ok(quota.sums.every((s) => s.status !== 'priced' && !s.charged && s.chainApiStatus === 'skipped')); assert.equal(quota.rates.length, 0); assert.equal(calls(quota, '/compset'), 1);
            assert.equal(late.sums.filter((s) => s.lowestMember === 108).length, 20); assert.equal(late.sums.filter((s) => s.chainApiOfficial === 120).length, 3);
        }),
        t.test('chain price service: the group price from four hotels of a chain, the normal one below and where every hotel is asked by itself', async () => {
            const own = { useChainApi: true, useGooglePrices: false, useHotelList: false, chainApiMaxCredits: 25 }; const pay = { ACTOR_TEST_PAY_PER_EVENT: 'true' }; const events = (r) => [...new Set(r.sums.map((s) => s.chargedEvent))];
            const [group, three, pub] = await Promise.all([run(setup({ ...own, maxHotelsPerChainLocation: 4 }), { days: 'any' }, pay), run(setup({ ...own, maxHotelsPerChainLocation: 3 }), { days: 'any' }, pay),
                run(setup({ ...own, chains: ['marriott'], chainPublicRate: true, maxHotelsPerChainLocation: 5 }), { days: 'any', api: 'member', marriott: true }, pay)]);
            for (const [r, n, event] of [[group, 4, 'chain-group-stay'], [three, 3, 'chain-stay'], [pub, 5, 'chain-stay']]) { assert.equal(r.code, 0, r.log); assert.equal(r.sums.filter((s) => s.charged).length, n, r.log); assert.deepEqual(events(r), [event]); }
        }),
        t.test('chain price service: a chain whose prices failed the check is not asked and costs nothing', async () => {
            const r = await run(setup({ useChainApi: true, useGooglePrices: false, chains: ['wyndham'], locations: ['Dubai'] }), { days: 'any' });
            assert.equal(r.code, 0, r.log); assert.ok(r.sums.length > 5); assert.ok(r.sums.every((s) => s.chainApiStatus === 'unproven' && s.status === 'not_read' && !s.charged && /did not pass our check/.test(s.noPriceReason)), JSON.stringify(r.sums[0]));
            assert.equal(r.req.filter((q) => /compset|shop/.test(q.api || '')).length, 0);
        }),
        t.test('chain price service: a hotel without an answer is asked once more', async () => {
            const r = await run(setup({ useChainApi: true, useGooglePrices: false, useHotelList: false }), { days: 'any', api: 'stumbles' });
            assert.equal(r.code, 0, r.log); assert.equal(r.sums.filter((s) => s.chainApiOfficial === 120).length, 20); assert.equal(r.req.filter((q) => /compset/.test(q.api || '')).length, 2);
            const site = await run(setup({ useChainApi: true, useGooglePrices: false, chains: [], locations: [], hotels: ['https://www.hilton.com/en/hotels/dxb1003-hilton-test-city-3/'] }), { days: 'any' });
            assert.equal(site.sums[0].status, 'priced', site.log); assert.equal(site.errors.length, 0, JSON.stringify(site.errors)); // the chain's website refused, but there is a price
            const one = await run(setup({ useChainApi: true, useGooglePrices: false, chains: [], locations: [], hotels: ['google:ChTestHotel0003'] }), { days: 'any', api: 'notSold' });
            assert.equal(one.sums[0].status, 'no_price', one.log); assert.equal(one.sums[0].chainApiStatus, 'closed'); assert.equal(one.sums[0].charged, false);
        }),
        t.test('chain price service: an address with the code of one hotel and the name of another is never priced', async () => {
            const r = await run(setup({ useChainApi: true, useGooglePrices: false, chains: [], locations: [], hotels: ['https://www.hilton.com/en/hotels/dxb1003-hilton-riverside-palace-dubai/'] }), { days: 'any', names: { 5: 'Hilton Riverside Palace Dubai' } });
            assert.equal(r.code, 0, r.log); assert.equal(r.sums[0].googleStatus, 'address_conflict', JSON.stringify(r.sums[0])); assert.equal(r.rates.length, 0); assert.equal(r.sums[0].charged, false); assert.equal(r.req.filter((q) => /compset|shop/.test(q.api || '')).length, 0);
        }),
        t.test('each night from check-in to check-out: one price and one row a night, none for the check-out day', async () => {
            const input = { useChainApi: false, hotels: ['google:ChTestHotel0005'], chains: [], locations: [], checkIn: '2030-01-10', checkOut: '2030-01-17', nights: 3 };
            const [r, whole] = await Promise.all([run(setup({ ...input, stayMode: 'each_night' }), { days: 'any' }), run(setup(input), { days: 'any' })]);
            assert.equal(r.code, 0, r.log); assert.deepEqual(r.sums.map((x) => x.checkIn).sort(), [10, 11, 12, 13, 14, 15, 16].map((d) => `2030-01-${d}`)); assert.ok(r.sums.every((x) => x.nights === 1 && x.charged));
            assert.equal(whole.code, 0, whole.log); assert.deepEqual(whole.sums.map((x) => [x.checkIn, x.checkOut, x.nights]), [['2030-01-10', '2030-01-17', 7]]);
        }),
        t.test('a booking site address is refused, free', async () => {
            const r = await run(setup({ hotels: ['https://www.booking.com/hotel/ae/x.html'], chains: [], locations: [] }), {});
            assert.equal(r.code, 0, r.log); assert.equal(r.req.length, 0); assert.equal(r.sums[0].status, 'check_name'); assert.equal(r.sums[0].charged, false);
        }),
    ]);
});

test('independent hotels: the booking service is asked last, once a hotel, within its limit', async () => {
    const hotels = [0, 1, 2].map((i) => `google:ChTestHotel000${i}`); const fake = { names: ['Casa Barcelona', 'Casa Test Two', 'Casa Test Three'], website: 'https://www.casa.example/', bookingApi: 'sells' }; const ask = { chains: [], locations: [], hotels, useGooglePrices: false };
    const on = await run(setup({ ...ask, useIndependentApi: true }), fake); const asked = (r) => r.req.filter((x) => x.booking);
    assert.equal(on.code, 0, on.log); assert.equal(asked(on).length, 3); assert.ok(asked(on).every((x) => /\?hotel=\d$/.test(x.booking))); assert.equal(on.sums.length, 3);
    for (const s of on.sums) { assert.equal(s.status, 'priced'); assert.equal(s.lowestDirect, 112); assert.equal(s.lowestMember, 100.8); assert.equal(s.independentApiStatus, 'ok'); assert.equal(s.chargedEvent, 'independent-stay'); }
    assert.ok(on.rates.every((x) => x.source === 'independent_api')); assert.match(on.log, /12 credits used/); assert.doesNotMatch(JSON.stringify(on.rows) + on.log, /scrapercompany|sk-secret/i);
    const off = await run(setup({ ...ask, useIndependentApi: false }), fake); assert.equal(asked(off).length, 0); assert.equal(off.rates.length, 0);
    const few = await run(setup({ ...ask, useIndependentApi: true, bookingApiMaxCredits: 4 }), fake); assert.equal(asked(few).length, 1); assert.equal(few.sums.filter((s) => s.independentApiStatus === 'skipped').length, 2);
    const no = await run(setup({ ...ask, useIndependentApi: true }), { ...fake, bookingApi: 'refuses' }); assert.equal(asked(no).length, 3); assert.equal(no.rates.length, 0); assert.ok(no.sums.every((s) => s.independentApiStatus === 'refused' && !s.charged && s.message)); assert.doesNotMatch(JSON.stringify(no.rows) + no.log, /sk-secret/);
    const link = 'https://book.casa.example/?hotel=1'; const second = await run(setup({ ...ask, hotels: hotels.slice(0, 1), useIndependentApi: true }), { ...fake, bookingLink: link }); assert.deepEqual(asked(second).map((x) => x.booking), ['https://www.casa.example/?hotel=0', link]); assert.equal(second.sums[0].status, 'priced');
    const own = 'https://casa-hotel.istbooking.com/?sr=1'; const site = await run(setup({ ...ask, hotels: hotels.slice(0, 1), useIndependentApi: true }), { ...fake, siteLink: own, bookingLink: link }); assert.deepEqual(asked(site).map((x) => x.booking), ['https://www.casa.example/?hotel=0', own], 'the link on the hotel\'s own website comes before the one on Google'); assert.equal(site.sums[0].status, 'priced');
    const chain = await run(setup({ useIndependentApi: true, useGooglePrices: false }), { bookingApi: 'sells' }); assert.equal(asked(chain).length, 0, 'never for a chain');
});

test('independent hotels: a service without a free worker is asked again at the end, and an unfinished page does not lose the hotel', async () => {
    const ask = { chains: [], locations: [], hotels: ['google:ChTestHotel0000'], useGooglePrices: false, useIndependentApi: true }; const fake = { names: ['Casa Barcelona'], website: 'https://www.casa.example/' }; const asked = (r) => r.req.filter((x) => x.booking).length;
    const [lost, busy, always] = await Promise.all([run(setup({ ...ask, hotels: ['Casa Barcelona'] }), { ...fake, bookingApi: 'sells', lostPage: true }), run(setup(ask), { ...fake, bookingApi: 'busy', busyTimes: 4 }), run(setup(ask), { ...fake, bookingApi: 'busy', busyTimes: 99 })]);
    assert.equal(lost.code, 0, lost.log); assert.equal(lost.sums[0].googleEntityName, 'Casa Barcelona', lost.log); assert.equal(lost.sums[0].website, 'https://www.casa.example/?hotel=0&utm_source=google'); assert.equal(lost.sums[0].status, 'priced', lost.log);
    assert.equal(busy.code, 0, busy.log); assert.equal(busy.sums.length, 1); assert.equal(busy.sums[0].status, 'priced', busy.log); assert.equal(asked(busy), 5); assert.match(busy.log, /4 credits used/);
    assert.equal(always.code, 0, always.log); assert.equal(always.sums.length, 1); assert.equal(always.sums[0].status, 'not_read'); assert.equal(always.sums[0].charged, false); assert.equal(asked(always), 8);
});
