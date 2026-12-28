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

// Both prices can be cancelled free of charge, and both say breakfast is included or neither does. Not the same room. Empty when one side is not known.
export function setSameTerms(sum, best, sites) {
    if (!best) return;
    const own = refundable(best); const theirs = sites.filter((o) => isMajor(o.provider)).flatMap((o) => refundable(o).map((r) => ({ ...r, provider: o.provider })));
    for (const breakfast of [false, true]) {
        const mine = lowest(own.filter((r) => !!r.breakfast === breakfast)); const other = lowest(theirs.filter((r) => !!r.breakfast === breakfast));
        if (!mine || !other) continue;
        sum.sameTermsOfficial = total(mine); sum.sameTermsSite = total(other); sum.sameTermsProvider = other.provider;
        sum.sameTermsBasis = breakfast ? 'free cancellation, with breakfast' : 'free cancellation, breakfast not mentioned';
        sum.sameTermsGap = total(mine) - total(other); sum.sameTermsGapPct = Math.round((sum.sameTermsGap / total(other)) * 1000) / 10;
        return;
    }
}
