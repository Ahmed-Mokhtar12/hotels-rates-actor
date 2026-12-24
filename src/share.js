// One Google speed for all runs of this Actor in the same Apify account: they share the proxy addresses, so they share the speed too.
// Each run leaves a sign of life in a named storage; every run divides the speed by the number of runs alive.
// It cannot reach across accounts: a run only sees its own account's storage. Any trouble here means "alone", never a failed run.
const FRESH_MS = 150_000;

// One storage per Actor: with limited permissions an Actor can only open a named storage that it created itself
export function storeName(actorId) { return ['hotels-direct-rates-speed', actorId?.toLowerCase()].filter(Boolean).join('-'); }

export function countAlive(records, now = Date.now()) { return Math.max(1, records.filter((r) => r && now - r.at < FRESH_MS).length); }

export function createShare({ openStore, runId, onCount, log, everyMs = 45_000 }) {
    let store = null; let timer = null; let n = 1; let failures = 0;
    const me = `RUN-${runId}`;
    async function beat() {
        try {
            store ||= await openStore();
            await store.setValue(me, { at: Date.now() });
            const keys = []; await store.forEachKey((k) => { if (k.startsWith('RUN-')) keys.push(k); });
            const records = await Promise.all(keys.map(async (k) => ({ k, ...(await store.getValue(k)) })));
            const alive = countAlive(records);
            // signs of runs that ended without cleaning up
            await Promise.all(records.filter((r) => Date.now() - (r.at || 0) > 3600_000).map((r) => store.setValue(r.k, null)));
            if (alive !== n) log.info(`${alive} run${alive > 1 ? 's' : ''} of this Actor in this account: Google speed is ${alive > 1 ? 'shared' : 'back to normal'}`);
            n = alive; onCount(n); failures = 0;
        } catch (e) {
            if (++failures === 1) log.info(`Google speed is not shared with other runs: ${e.message}`);
            if (failures >= 3) { n = 1; onCount(1); clearInterval(timer); }
        }
    }
    return {
        async start() { await Promise.race([beat(), new Promise((r) => setTimeout(r, 10_000).unref())]); timer = setInterval(beat, everyMs); timer.unref(); },
        async stop() { clearInterval(timer); try { await store?.setValue(me, null); } catch { /* it gets old by itself */ } },
    };
}
