// Exchange rates for direct booking-engine prices returned in the hotel's own currency.
// Google prices are already in the requested currency (converted by Google at scrape time).
// Source: open.er-api.com (free daily reference rates, no key). One request per base currency per run.
const cache = new Map();
export async function fxRate(from, to) {
    from = String(from || '').toUpperCase(); to = String(to || '').toUpperCase();
    if (!from || !to || from === to) return { rate: 1, date: new Date().toISOString().slice(0, 10), source: 'none' };
    if (!cache.has(from)) {
        cache.set(from, (async () => {
            const res = await fetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(from)}`, { signal: AbortSignal.timeout(15000) });
            const j = await res.json();
            if (j.result !== 'success') throw new Error(`fx ${from}: ${j['error-type'] || res.status}`);
            return { rates: j.rates, date: new Date(j.time_last_update_unix * 1000).toISOString().slice(0, 10) };
        })().catch((e) => { cache.delete(from); throw e; }));
    }
    const { rates, date } = await cache.get(from);
    if (!rates[to]) throw new Error(`fx ${from}->${to}: no rate`);
    return { rate: rates[to], date, source: 'open.er-api.com (daily reference rate)' };
}
export function applyFx(row, fx, to) {
    const r = (v) => (v == null ? null : Math.round(v * fx.rate * 1000) / 1000);
    return { ...row, currencyConverted: to, priceTotalConverted: r(row.priceTotalInclTax ?? row.priceBeforeTax ?? row.priceTaxNotStated), pricePerNightConverted: r(row.pricePerNightInclTax), fxRate: fx.rate, fxDate: fx.date, fxSource: fx.source };
}
