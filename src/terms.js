// What is compared with what: the big booking sites, the hotel's own room list, and prices with the same terms.
const total = (o) => o.stayTotalInclTax;
const lowest = (xs) => xs.reduce((a, b) => (a && total(a) <= total(b) ? a : b), null);

const MAJOR = /^(Booking|Expedia|Hotels|Agoda|Trip|Priceline)(\.[a-z.]+)?$/i;
export const isMajor = (provider) => MAJOR.test(provider || '');
const isSite = (o, name) => new RegExp(`^${name}(\\.[a-z.]+)?$`, 'i').test(o.provider || '');

export function setSites(sum, sites) {
    sum.sellersFound = new Set(sites.map((o) => o.provider)).size;
    const booking = lowest(sites.filter((o) => isSite(o, 'Booking'))); const expedia = lowest(sites.filter((o) => isSite(o, 'Expedia')));
    if (booking) sum.bookingPrice = total(booking);
    if (expedia) sum.expediaPrice = total(expedia);
    const major = lowest(sites.filter((o) => isMajor(o.provider)));
    if (major) { sum.majorSiteMin = total(major); sum.majorSiteProvider = major.provider; }
}

// Without a room list only the headline price is known, and it tells no more than its own terms
const publicRooms = (o) => (o.rooms ? o.rooms.filter((r) => r.condition === 'public') : []);
const refundable = (o) => (o.rooms ? publicRooms(o).filter((r) => r.freeCancellation) : o.freeCancellation && o.condition !== 'condition_unknown' ? [{ ...o, breakfast: null, freeCancellationUntil: null }] : []);

export function setOwnRooms(sum, best) {
    sum.roomRatesFound = best.rooms?.length || 0;
    sum.roomList = !best.rooms ? 'not_shown' : publicRooms(best).length ? 'public' : best.rooms.some((r) => r.condition === 'member') ? 'member_prices' : 'condition_unknown';
    const free = lowest(refundable(best)); const breakfast = lowest(publicRooms(best).filter((r) => r.breakfast));
    if (free) { sum.lowestRefundable = total(free); sum.refundableUntil = free.freeCancellationUntil; }
    if (breakfast) sum.lowestWithBreakfast = total(breakfast);
}

// A site without a room list may say "free cancellation" at the very price the hotel sells as non-refundable. The two contradict each other: not counted.
const doubtful = (o, best) => {
    if (o.rooms) return false;
    const near = publicRooms(best).filter((r) => Math.abs(total(r) / total(o) - 1) <= 0.02);
    return near.length > 0 && !near.some((r) => r.freeCancellation);
};

// The cheapest rate for somebody who does not need breakfast. A rate that includes it and still costs less serves them too.
const withoutBreakfast = (rates) => {
    const plain = lowest(rates.filter((r) => !r.breakfast));
    return plain && lowest([plain, ...rates.filter((r) => r.breakfast)]);
};

// Both prices can be cancelled free of charge, and both include breakfast or neither has to. Not the same room. Empty when one side is not known.
export function setSameTerms(sum, best, sites) {
    if (!best) return;
    const own = refundable(best);
    const theirs = sites.filter((o) => isMajor(o.provider) && !doubtful(o, best)).flatMap((o) => refundable(o).map((r) => ({ ...r, provider: o.provider })));
    const pairs = [
        ['free cancellation, breakfast not required', withoutBreakfast(own), withoutBreakfast(theirs)],
        ['free cancellation, with breakfast', lowest(own.filter((r) => r.breakfast)), lowest(theirs.filter((r) => r.breakfast))],
    ];
    const pair = pairs.find(([, mine, other]) => mine && other); if (!pair) return;
    const [basis, mine, other] = pair;
    sum.sameTermsOfficial = total(mine); sum.sameTermsSite = total(other); sum.sameTermsProvider = other.provider; sum.sameTermsBasis = basis;
    sum.sameTermsGap = total(mine) - total(other); sum.sameTermsGapPct = Math.round((sum.sameTermsGap / total(other)) * 1000) / 10;
}
