// Helpers that keep a run alive: retries for network trouble, a time budget, and a guard around the paid chain API.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Network trouble and server errors are worth another try. A block (BlockedError) never is.
export const isTransient = (e) => e?.name !== 'BlockedError'
    && /timeout|timed out|aborted|terminated|fetch failed|socket|ECONN|EPIPE|ENOTFOUND|EAI_AGAIN|UND_ERR|HTTP 5\d\d/i.test(`${e?.name} ${e?.message} ${e?.cause?.code || ''} ${e?.cause?.message || ''}`);

const DELAYS = process.env.RETRY_DELAY_MS ? [1, 1].map(() => Number(process.env.RETRY_DELAY_MS)) : [2000, 6000]; // the variable is for tests
export async function withRetry(fn, { delays = DELAYS, retryIf = isTransient, onRetry } = {}) {
    for (let i = 0; ; i++) {
        try { return await fn(i); } catch (e) {
            if (i >= delays.length || !retryIf(e)) throw e;
            onRetry?.(e, i + 1); await sleep(delays[i]);
        }
    }
}

// Asks once, and once more when no answer has come after `afterMs`: the first good answer wins and the other call is ended.
// An error that `stop` accepts ends both; any other error waits for the second call. `start(signal, begun)` makes one call
// and says when it really begins: the wait for a free slot is not the page's fault, and more calls would make that wait longer.
export function askTwice(start, { afterMs, stop = () => false }) {
    return new Promise((resolve, reject) => {
        const calls = []; let over = false; let timer = null;
        const end = (fn, value, winner) => { if (over) return; over = true; clearTimeout(timer); for (const c of calls) if (c !== winner) c.abort(); fn(value); };
        const go = () => {
            const c = new AbortController(); calls.push(c); c.open = true;
            const begun = () => { if (!over && timer == null && afterMs != null) timer = setTimeout(() => { if (!over) go(); }, afterMs); };
            start(c.signal, begun).then((r) => end(resolve, r, c), (e) => {
                c.open = false;
                if (stop(e) || !calls.some((x) => x.open)) end(reject, e, c); // the caller tries again after a failure
            });
        };
        go();
    });
}

// One request at a time per host gets the next free slot, so parallel workers do not fire together.
export function createPacer(startDelayMs) {
    let minDelayMs = startDelayMs;
    const next = new Map(); let factor = 1; let sharers = 1;
    return {
        slower(maxFactor = 8) { factor = Math.min(maxFactor, factor * 2); },
        faster() { factor = Math.max(1, factor / 2); },
        atLeast(ms) { minDelayMs = Math.max(minDelayMs, ms); },
        share(n) { sharers = Math.max(1, n); }, // runs that use the same addresses at the same time
        get delayMs() { return minDelayMs * factor * sharers; },
        async wait(host) {
            const now = Date.now(); const at = Math.max(now, next.get(host) || 0);
            next.set(host, at + minDelayMs * factor * sharers);
            if (at > now) await sleep(at - now);
        },
    };
}

// Time budget of the run. `closing`: start nothing new. `hardStopInMs`: last moment to save and leave before the platform kills the run.
export function createDeadline(timeoutAt, now = Date.now()) {
    const end = timeoutAt ? new Date(timeoutAt).getTime() : NaN;
    if (!Number.isFinite(end)) return { closing: () => false, leftMs: () => Infinity, hardStopInMs: null };
    const total = end - now;
    const reserve = Math.min(100_000, total * 0.3);
    return { closing: (t = Date.now()) => end - t < reserve, leftMs: (t = Date.now()) => end - t, hardStopInMs: Math.max(1000, total - Math.min(12_000, total * 0.1)) };
}

// Stops asking a service that is down: after `maxFailures` failures in a row or `budgetMs` spent without a quick good answer, it is left alone for the rest
// of the run. `counts` tells which errors are the service's trouble: "this hotel is not sold" is an answer.
export function createGuard({ maxFailures = 8, budgetMs = 240_000, quickMs = 20_000, counts = () => true } = {}) {
    let failures = 0; let spent = 0; let dead = null;
    return {
        get dead() { return dead; },
        kill(why) { dead = dead || why; },
        async run(fn) {
            if (dead) throw Object.assign(new Error(`not asked: ${dead}`), { skipped: true });
            const t = Date.now(); let good = false;
            try { const answer = await fn(); good = true; failures = 0; return answer; } catch (e) {
                if (counts(e)) failures++;
                if ([401, 402, 403].includes(e.status) || e.quota) dead = e.message;
                throw e;
            } finally {
                spent = good && Date.now() - t < quickMs ? 0 : spent + Date.now() - t;
                if (!dead && failures >= maxFailures) dead = `${failures} failed calls in a row`;
                if (!dead && spent >= budgetMs) dead = 'too slow';
            }
        },
    };
}

// What to do when Google blocks: wait longer each time and ask more slowly. When blocks are widespread, take a long break;
// stop only when they are still widespread after two breaks.
// A few blocks in a long run are normal; stopping for them would throw away a whole city.
export function createBlockWatch({ pausesMs = [10_000, 20_000, 30_000, 60_000], window = 40, wideAt = 8, breakMs = 300_000, breaks = 2, calmAfter = 40 } = {}) {
    const last = []; let taken = 0; let calm = 0; let tripped = false;
    const add = (blocked) => { last.push(blocked); if (last.length > window) last.shift(); };
    return {
        get tripped() { return tripped; },
        // returns how long everything waits
        // `known`: the address had answered before, so the block is about our speed; otherwise it was blocked before we came
        blocked(known = true) { add(true); calm = 0; const n = last.filter(Boolean).length; if (n >= wideAt) { last.length = 0; if (++taken > breaks) tripped = true; return breakMs; } return known ? pausesMs[Math.min(n, pausesMs.length) - 1] : pausesMs[0]; },
        // returns true when it has been calm long enough to go faster again
        ok() { add(false); calm++; if (calm < calmAfter) return false; calm = 0; return true; },
    };
}

// A small fixed set of proxy addresses for Google, used in turn. An address that Google blocks rests for some minutes,
// longer each time, and is not replaced by a new one. When all rest, the run waits for the first to come back.
// About a third of the addresses are slow at all times (15 to 40 s a page against 3 s). Such a one is swapped for another, but never one that Google blocked.
export function createAddressPool(size = 20, { tag = Math.random().toString(36).slice(2, 8), restMs = 240_000, maxRestMs = 960_000, slowMs = 5000, swaps = size > 5 ? size : 0 } = {}) {
    const all = Array.from({ length: size }, (_, i) => ({ id: `g${tag}x${i}`, good: 0, blocks: 0, until: 0 })); let i = 0; const times = []; let swapped = 0;
    const awake = (now) => all.filter((a) => a.until <= now);
    return {
        left: (now = Date.now()) => awake(now).length,
        next(now = Date.now()) {
            for (let k = 0; k < all.length; k++) { const a = all[i++ % all.length]; if (a.until <= now) { a.used = now; return a; } }
            return all.reduce((x, y) => (x.until <= y.until ? x : y)); // all rest: the first to come back
        },
        // For a page that is late already: the address that answered well and has rested longest
        proven(now = Date.now()) { const known = awake(now).filter((a) => a.good && !a.blocks); if (!known.length) return this.next(now); const a = known.reduce((x, y) => ((x.used || 0) <= (y.used || 0) ? x : y)); a.used = now; return a; },
        waitMs: (now = Date.now()) => (awake(now).length ? 0 : Math.min(...all.map((a) => a.until)) - now),
        ok(a) { if (a) a.good++; },
        // When a page counts as late. Measured against the other pages too: when all are slow (a small machine), no address is to blame.
        get lateMs() { return times.length < 5 ? 8000 : Math.max(slowMs, [...times].sort((x, y) => x - y)[times.length >> 1] * 2.5); },
        // `ms`: time of one page, Infinity when it never came
        took(a, ms) {
            const late = this.lateMs; if (Number.isFinite(ms)) times.push(ms); if (times.length > 60) times.shift();
            const at = all.indexOf(a); if (at < 0 || a.blocks || swapped >= swaps || ms < late) return false;
            all[at] = { id: `g${tag}y${swapped++}`, good: 0, blocks: 0, until: 0 }; return true;
        },
        get swapped() { return swapped; },
        canSwap: swaps > 0,
        rest(a, now = Date.now()) { if (a) { a.until = now + Math.min(maxRestMs, restMs * 2 ** a.blocks); a.blocks++; } },
    };
}

// The same client, asking `stopped()` again right before each request goes out: stays already waiting in line when a site refuses must not reach it any more.
export function gated(client, stopped) {
    return { ...client, request: (url, opts = {}) => client.request(url, { ...opts, onStart: () => { const e = stopped(); if (e) throw e; opts.onStart?.(); } }) };
}
