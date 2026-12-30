// What a price from the chain price service (directrate) costs the customer, and how much of the service one run may use.
// Pure rules, so they can be tested without the platform.
export const STAY = 'hotel-stay'; // a price this Actor read itself
export const CHAIN_STAY = 'chain-stay'; // a price that came through the service, instead of `hotel-stay`
export const PUBLIC_RATE = 'chain-public-rate'; // Marriott's public rate, on top of `chain-stay`

const DEV_CAP = 25; const PAYING_CAP = 250; const FREE_CAP = 2; // service credits per run (0.25 for a hotel in a group, 1 at least per call)
export const FREE_RESERVE = 300; // the last credits of a month are kept for customers who pay

// One stay is one event: which one depends on where its hotel price came from
export const stayEvent = (rows) => (rows.some((r) => r.rowType === 'rate' && r.source === 'chain_api') ? CHAIN_STAY : STAY);

// owner: our private version. prices: the Actor's event prices, null when it is not pay-per-event.
// The service costs us money per hotel, so without a price for it the Actor never asks it at our own cost.
export function servicePolicy({ hasKey, owner, prices, paying, wanted, credits }) {
    const off = { on: false, cap: 0 };
    if (!hasKey || wanted === false) return off;
    const asked = Number(credits); const limit = (cap) => (credits == null || !Number.isFinite(asked) ? cap : Math.max(0, Math.min(asked, cap)));
    if (owner) return wanted ? { on: true, cap: credits == null ? 10 : limit(DEV_CAP), reserve: 0 } : off;
    if (!(prices?.[CHAIN_STAY] > 0)) return off;
    return { on: true, cap: limit(paying ? PAYING_CAP : FREE_CAP), reserve: paying ? 0 : FREE_RESERVE, trial: !paying };
}
