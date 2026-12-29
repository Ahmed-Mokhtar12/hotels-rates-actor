import test from 'node:test';
import assert from 'node:assert/strict';
import { parseGooglePage } from '../src/google.js';
import { roomLists } from '../src/rooms.js';
import { googleStay, setGap } from '../src/stay.js';
import { setSameTerms } from '../src/terms.js';

const T = (text) => text.split('|').map((x) => x.trim()).filter(Boolean);
const OWN = `Featured options | Grand X | Official Site | $100 | $120 | $240 | Get price | Best Rate Guarantee · Earn points | Lower this price plus get free Wi-Fi with free enrollment | Get rewards |
 King Room | 1 king bed · Balcony | $100 | $120 | $240 | Visit site |
 King Room | 1 king bed · Free cancellation until Jan 8 · breakfast | $125 | $150 | $300 | Visit site |
 Suite | $300 | $360 | $720 | Visit site |
 Suite | Suite · 3 guests · Free cancellation until Dec 30 · Suite | $310 | $370 | $1,740 | Visit site`;
const EXPEDIA = 'Expedia.com | Free Wi-Fi | $101 | $121 | $242 | Visit site | Classic King | 1 king bed | $101 | $121 | $242 | Visit site | Classic King | 1 king bed · Free cancellation until Jan 9 · breakfast | $130 | $155 | $310 | Visit site';
const MORE = '| Visit site for more options |';
// The page as Google sends it: every price has a button that names its seller
const markup = (text) => { let seller = null; let fresh = true; return T(text).map((x) => {
    const button = x.match(/^(Visit site|Get price)(?: @(.+))?$/);
    if (button) { fresh = false; return `<button aria-label="${button[1]} for ${button[2] || seller}"><span>${button[1]}</span></button>`; }
    if (/^(Featured options|All options|Visit site for more options)$/.test(x)) fresh = true; else if (fresh || /^(Grand X|Expedia\.com|Agoda|Super\.com|Booking\.com|Smallsite)$/.test(x)) { seller = x; fresh = false; }
    return `<span>${x}</span>`;
}).join(''); };
const read = (text) => roomLists(markup(text), '2030-01-10');

test('the hotel\'s own room list: name, bed, breakfast, cancel date, price', () => {
    const own = read(`${OWN} ${MORE} ${EXPEDIA} ${MORE} All options`).get('Grand X');
    assert.equal(own.official, true); assert.equal(own.rooms.length, 4);
    const [a, b, c, d] = own.rooms;
    assert.equal(a.name, 'King Room'); assert.equal(a.bed, '1 king bed'); assert.equal(a.stayTotalInclTax, 240); assert.equal(a.breakfast, null); assert.equal(a.freeCancellation, null);
    assert.equal(b.breakfast, true); assert.equal(b.freeCancellationUntil, '2030-01-08');
    assert.equal(c.name, 'Suite'); assert.equal(c.guests, null);
    assert.equal(d.name, 'Suite'); assert.equal(d.guests, 3); assert.equal(d.freeCancellationUntil, '2029-12-30', 'the last such day before arrival'); assert.equal(d.stayTotalInclTax, 1740);
});
test('rooms of the next seller are never given to the hotel, whatever stands between them', () => {
    for (const between of [MORE, '| 3 more room rates | Fewer room rates |', '|', '| Something new |', '| Something new | And more |', '| Agoda | $90 | $110 | $220 | Visit site |']) {
        const lists = read(`${OWN} ${between} ${EXPEDIA} ${MORE} All options`);
        assert.equal(lists.get('Grand X').rooms.length, 4, between);
        assert.ok(lists.get('Grand X').rooms.every((r) => !/Classic|Expedia/.test(r.name)), between);
    }
    assert.equal(read(`${OWN} ${MORE} ${EXPEDIA} ${MORE} All options`).get('Expedia.com').rooms.length, 2);
});
test('a room whose button names another seller is left out', () => {
    const lists = read('Featured options | Grand X | Official Site | $100 | $120 | $240 | Visit site | King | $100 | $120 | $240 | Visit site | King | $90 | $110 | $220 | Visit site @Agoda');
    assert.equal(lists.get('Grand X').rooms.length, 1); assert.equal(lists.size, 1);
});
test('a repeated list is read once, the longest copy', () => {
    const short = 'Featured options | Grand X | Official Site | $100 | $120 | $240 | Get price | King Room | $100 | $120 | $240 | Visit site';
    assert.equal(read(`${short} ${MORE} All options | ${OWN} ${MORE} All options | ${short} ${MORE} All options`).get('Grand X').rooms.length, 4);
});
test('the list of sellers without rooms gives no rooms', () => {
    assert.equal(read('Featured options | All options | Grand X | Official Site | $100 | $120 | $240 | Visit site | Super.com | $90 | $110 | $220 | Visit site | Agoda | $90 | $110 | $220 | Visit site').size, 0);
});
test('a room name that contradicts the terms leaves them unknown', () => {
    const rooms = read(`Featured options | Grand X | Official Site | $100 | $120 | $240 | Visit site | Queen - Non-Refundable Room Only | 1 queen bed · Free cancellation until Jan 8 | $100 | $120 | $240 | Visit site |
      Queen - Bed & Breakfast | 1 queen bed | $110 | $130 | $260 | Visit site | Queen Room Only | breakfast | $110 | $130 | $260 | Visit site ${MORE}`).get('Grand X').rooms;
    assert.equal(rooms[0].freeCancellation, null); assert.equal(rooms[0].termsUnclear, true);
    assert.equal(rooms[1].breakfast, true); assert.equal(rooms[2].breakfast, null);
});

const html = (text) => `<html data-default-days="2030-01-10,2030-01-12"><title>Grand X - Google hotels</title>${markup(text)}</html>`;
const LINES = (official) => `All options | Grand X | Official Site | ${official} | Visit site | Booking.com | Member discount available | , | · | $99 | $99 | $119 | $238 | Visit site | Smallsite | 2 guests | , | · | $90 with taxes + fees | Nightly base price | Nightly price with taxes + fees | Stay total with taxes + fees | $80 | $80 | $90 | $180 | Visit site |
 Expedia.com | 2 guests | , | · | $121 with taxes + fees | Nightly base price | Nightly price with taxes + fees | Stay total with taxes + fees | $101 | $101 | $121 | $242 | Visit site`;
const stay = (text, more = {}) => {
    const p = parseGooglePage(html(text)); const sum = {};
    const rows = googleStay(p, { base: { hotelKey: 'x', checkIn: '2030-01-10', checkOut: '2030-01-12', nights: 2 }, sum, url: 'u', currency: 'USD', nights: 2, ...more }); setGap(sum);
    return { sum, rows, p };
};
test('one stay: three gaps, each with its own meaning', () => {
    const { sum, rows } = stay(`${OWN} ${MORE} ${EXPEDIA} ${MORE} ${LINES('$100 | $100 | $120 | $240')}`);
    assert.equal(sum.googleOfficial, 240); assert.equal(sum.otaMin, 180); assert.equal(sum.parityDiff, 60); assert.equal(sum.gapPct, 33.3);
    assert.equal(sum.bookingPrice, 238); assert.equal(sum.expediaPrice, 242); assert.equal(sum.majorSiteProvider, 'Booking.com'); assert.equal(sum.gapMajorSites, 2); assert.equal(sum.sellersFound, 3);
    assert.equal(sum.roomRatesFound, 4); assert.equal(sum.roomList, 'public'); assert.equal(sum.lowestRefundable, 300); assert.equal(sum.refundableUntil, '2030-01-08'); assert.equal(sum.lowestWithBreakfast, 300);
    assert.equal(sum.sameTermsBasis, 'free cancellation, with breakfast'); assert.equal(sum.sameTermsOfficial, 300); assert.equal(sum.sameTermsSite, 310); assert.equal(sum.sameTermsGap, -10);
    assert.equal(rows.length, 1, 'room rows only when asked for');
});
test('room rows on request, at the price of the stay', () => {
    const { rows } = stay(`${OWN} ${MORE} ${LINES('$100 | $100 | $120 | $240')}`, { includeRooms: true });
    const rooms = rows.filter((r) => r.source === 'google_official_room');
    assert.equal(rooms.length, 4); assert.equal(rooms[1].roomName, 'King Room'); assert.equal(rooms[1].mealPlan, 'breakfast'); assert.equal(rooms[1].freeCancellationUntil, '2030-01-08'); assert.equal(rooms[1].refundable, true); assert.equal(rooms[0].refundable, null); assert.equal(rooms[1].priceTotalInclTax, 300); assert.equal(rooms[1].memberRate, false);
});
test('a list with member prices never sets a public price', () => {
    const members = OWN.replace('$100 | $120 | $240 | Get price', 'Member rate, save 15% | $118 | $141 | $282 | $100 | $120 | $240 | Visit site');
    const { sum, rows, p } = stay(`${members} ${MORE} ${EXPEDIA} ${MORE} ${LINES('Member rate, save 15% | , | · | $118 | $118 | $141 | $282 | $100 | $100 | $120 | $240')}`, { includeRooms: true });
    assert.equal(sum.googleOfficial, 282); assert.equal(sum.memberPrice, 240); assert.equal(sum.officialCondition, 'public');
    assert.ok(p.offers.find((o) => o.official).rooms.every((r) => r.condition === 'member'));
    assert.equal(sum.roomList, 'member_prices'); assert.equal(sum.lowestRefundable, undefined); assert.equal(sum.lowestWithBreakfast, undefined); assert.equal(sum.sameTermsGap, undefined);
    assert.ok(rows.filter((r) => r.source === 'google_official_room').every((r) => r.memberRate === true));
});
test('no list: nothing is guessed', () => {
    const { sum } = stay(LINES('$100 | $100 | $120 | $240'));
    assert.equal(sum.roomList, 'not_shown'); assert.equal(sum.roomRatesFound, 0); assert.equal(sum.lowestRefundable, undefined); assert.equal(sum.sameTermsGap, undefined); assert.equal(sum.googleOfficial, 240);
});
test('same terms: a cheaper rate with breakfast also serves a guest who does not need it', () => {
    const room = (stayTotalInclTax, more) => ({ stayTotalInclTax, condition: 'public', freeCancellation: true, breakfast: null, ...more });
    const sum = {}; setSameTerms(sum, { rooms: [room(1748, { breakfast: true }), room(2119)] }, [{ provider: 'Expedia.com', stayTotalInclTax: 1744, rooms: [room(1744)] }]);
    assert.equal(sum.sameTermsOfficial, 1748); assert.equal(sum.sameTermsGap, 4); assert.equal(sum.sameTermsBasis, 'free cancellation, breakfast not required');
});
test('same terms: "free cancellation" at the hotel\'s own non-refundable price is not believed without a room list', () => {
    const own = { rooms: [{ stayTotalInclTax: 449, condition: 'public' }, { stayTotalInclTax: 599, condition: 'public', freeCancellation: true }] };
    const trip = { provider: 'Trip.com', stayTotalInclTax: 448, freeCancellation: true }; const expedia = { provider: 'Expedia.com', stayTotalInclTax: 448, rooms: [{ stayTotalInclTax: 600, condition: 'public', freeCancellation: true }] };
    const alone = {}; setSameTerms(alone, own, [trip]); assert.equal(alone.sameTermsGap, undefined);
    const both = {}; setSameTerms(both, own, [trip, expedia]); assert.equal(both.sameTermsProvider, 'Expedia.com'); assert.equal(both.sameTermsGap, -1);
    const cheaper = {}; setSameTerms(cheaper, own, [{ ...trip, stayTotalInclTax: 400 }]); assert.equal(cheaper.sameTermsGap, 199, 'a real lower price stays');
});
