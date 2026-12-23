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

// One request at a time per host gets the next free slot, so parallel workers do not fire together.
export function createPacer(minDelayMs) {
    const next = new Map(); let factor = 1;
    return {
        slower(maxFactor = 8) { factor = Math.min(maxFactor, factor * 2); },
        faster() { factor = Math.max(1, factor / 2); },
        get delayMs() { return minDelayMs * factor; },
        async wait(host) {
            const now = Date.now(); const at = Math.max(now, next.get(host) || 0);
            next.set(host, at + minDelayMs * factor);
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

// Stops asking a service that is down: after `maxFailures` failures or `budgetMs` spent on it, it is left alone for the rest of the run.
export function createGuard({ maxFailures = 8, budgetMs = 240_000 } = {}) {
    let failures = 0; let spent = 0; let dead = null;
    return {
        get dead() { return dead; },
        kill(why) { dead = dead || why; },
        async run(fn) {
            if (dead) throw Object.assign(new Error(`not asked: ${dead}`), { skipped: true });
            const t = Date.now();
            try { return await fn(); } catch (e) {
                failures++;
                if ([401, 402, 403].includes(e.status) || e.quota) dead = e.message;
                throw e;
            } finally {
                spent += Date.now() - t;
                if (!dead && failures >= maxFailures) dead = `${failures} failed calls`;
                if (!dead && spent >= budgetMs) dead = 'too slow';
            }
        },
    };
}

// What to do when Google blocks: wait longer each time, ask more slowly, and stop only when blocks are widespread.
// A few blocks in a long run are normal; stopping for them would throw away a whole city.
export function createBlockWatch({ pausesMs = [10_000, 30_000, 60_000, 120_000], window = 40, stopAt = 8, calmAfter = 40 } = {}) {
    const last = []; let calm = 0; let tripped = false;
    const add = (blocked) => { last.push(blocked); if (last.length > window) last.shift(); };
    return {
        get tripped() { return tripped; },
        // returns how long everything waits
        // `known`: the address had answered before, so the block is about our speed; otherwise it was blocked before we came
        blocked(known = true) { add(true); calm = 0; const n = last.filter(Boolean).length; if (n >= stopAt) tripped = true; return known ? pausesMs[Math.min(n, pausesMs.length) - 1] : pausesMs[0]; },
        // returns true when it has been calm long enough to go faster again
        ok() { add(false); calm++; if (calm < calmAfter) return false; calm = 0; return true; },
    };
}

// A small fixed set of proxy addresses for Google, used in turn. An address that Google blocks is not used again and not replaced.
export function createAddressPool(size = 20, tag = Math.random().toString(36).slice(2, 8)) {
    const alive = Array.from({ length: size }, (_, i) => ({ id: `g${tag}x${i}`, good: 0 })); let i = 0;
    return {
        get left() { return alive.length; },
        next() { return alive.length ? alive[i++ % alive.length] : null; },
        ok(a) { if (a) a.good++; },
        drop(a) { const k = alive.indexOf(a); if (k >= 0) alive.splice(k, 1); },
    };
}
