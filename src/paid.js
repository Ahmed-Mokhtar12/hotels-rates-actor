// What a price from the chain price service (directrate) costs the customer, and how much of the service one run may use.
// Pure rules, so they can be tested without the platform.
export const STAY = 'hotel-stay'; // a price this Actor read itself
export const CHAIN_STAY = 'chain-stay'; // a price that came through the service, instead of `hotel-stay`
export const CHAIN_GROUP = 'chain-group-stay'; // the same, cheaper: the customer asked for GROUP_FROM or more hotels of the chain for the same date
export const GROUP_FROM = 4; // the service takes a full credit for 1 to 4 hotels, so from here on a hotel costs us a quarter of it
export const BOOKING_STAY = 'independent-stay'; // a price the booking service read on the hotel's own booking page, instead of `hotel-stay`
export const PUBLIC_RATE = 'chain-public-rate'; // Marriott's public rate, on top of `chain-stay`

const DEV_CAP = 25; const PAYING_CAP = 250; const FREE_CAP = 3; // service credits per run (0.25 for a hotel in a group, 1 at least per call)
export const FREE_RESERVE = 500; // the last credits of a month are kept for customers who pay

// One stay is one event: which one depends on where its hotel price came from
export const stayEvent = (rows, group = false) => (rows.some((r) => r.rowType === 'rate' && r.source === 'independent_api') ? BOOKING_STAY : !rows.some((r) => r.rowType === 'rate' && r.source === 'chain_api') ? STAY : group ? CHAIN_GROUP : CHAIN_STAY);

// Chains that get the group price for one date. codes: chain -> the hotel codes asked for. perHotel: chains asked hotel by hotel, where a group saves nothing.
export const groupChains = (codes, { priced, perHotel = [] }) => new Set(!priced ? [] : [...codes].filter(([c, set]) => set.size >= GROUP_FROM && !perHotel.includes(c)).map(([c]) => c));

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

// The booking service for independent hotels: the same rules. A call takes 4 credits or more.
// Off on the published Actor until its event has a price, and never below MIN_BOOKING_PRICE. Our own version uses it only when told to.
export const MIN_BOOKING_PRICE = 0.01;
export const BOOKING_FREE_RESERVE = 2000; // the last credits are kept for customers who pay
export function bookingPolicy({ hasKey, owner, prices, paying, wanted, credits }) {
    const off = { on: false, cap: 0 };
    if (!hasKey || wanted === false) return off;
    const asked = Number(credits); const limit = (cap) => (credits == null || !Number.isFinite(asked) ? cap : Math.max(0, Math.min(asked, cap)));
    if (owner) return wanted ? { on: true, cap: credits == null ? 20 : limit(2000) } : off;
    if (!(prices?.[BOOKING_STAY] >= MIN_BOOKING_PRICE)) return off;
    return { on: true, cap: limit(paying ? 2000 : 12), reserve: paying ? 0 : BOOKING_FREE_RESERVE, trial: !paying };
}
