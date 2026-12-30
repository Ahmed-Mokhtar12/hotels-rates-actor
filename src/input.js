// Input checks that need no network.
const KNOWN = ['hotels', 'chains', 'locations', 'maxHotelsPerChainLocation', 'maxDistanceKm', 'brandsPerChain', 'checkIn', 'checkInDates', 'dateFrom', 'dateTo', 'maxDates', 'includeAllOffers', 'includeRooms', 'nights', 'adults', 'childrenAges', 'currency',
    'useGooglePrices', 'useHotelList', 'includeGoogle', 'googleMode', 'googleCountry', 'googleCountryFallbacks', 'googleDevice', 'maxConcurrency', 'useProxy', 'debugSaveHtml', 'useChainApi', 'chainApiMaxCredits', 'chainPublicRate', 'minGoogleDelayMs'];
const OWNER = ['chainApiUsageOnly', 'directrateTest', 'trackChainApiUsage'];
// Fields people expect from other tools that would change the stay: ignoring them would give a price for the wrong stay
const MEANT = { checkout: 'nights', checkoutdate: 'nights', enddate: 'nights', startdate: 'checkIn', arrival: 'checkIn', departure: 'nights', date: 'checkIn', dates: 'checkInDates', guests: 'adults', children: 'childrenAges', hotel: 'hotels', urls: 'hotels', starturls: 'hotels', city: 'locations', location: 'locations', chain: 'chains', los: 'nights' };
const flat = (s) => String(s).toLowerCase().replace(/[^a-z]/g, '');
function edits(a, b) {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
    return row[b.length];
}

// -> { wrong: [{ field, use }], ignored: [field] }. `wrong` fields stop the run, free of charge; `ignored` ones only give a warning.
export function checkFields(input) {
    const wrong = []; const ignored = [];
    for (const [field, value] of Object.entries(input)) {
        if (KNOWN.includes(field) || OWNER.includes(field)) continue;
        const f = flat(field);
        if (f === 'rooms') { if (Number(value) > 1) wrong.push({ field, use: 'one run per room: prices are for one room' }); continue; }
        const use = MEANT[f] || KNOWN.find((k) => flat(k) === f) || KNOWN.find((k) => f.length >= 6 && edits(f, flat(k)) <= 2);
        if (use) wrong.push({ field, use: `"${use}"` }); else ignored.push(field);
    }
    return { wrong, ignored };
}

// [8], ["8"], [{ "age": 8 }] -> [8]
export const readAges = (list) => (Array.isArray(list) ? list : []).filter((x) => x != null && x !== '').map((x) => Number(x && typeof x === 'object' ? x.age : x)).filter((n) => Number.isFinite(n) && n >= 0 && n < 18);

// Dates that move with the day of the run, so a schedule never goes stale: "today", "tomorrow", "+30d", "30 days", "+2w", "+1 month".
// `today` is the day the run started (UTC). A fixed date or anything else comes back as it was typed.
export function readDate(value, today) {
    const text = String(value ?? '').trim(); const t = text.toLowerCase();
    const add = (days, months = 0) => {
        const d = new Date(`${today}T00:00:00Z`);
        if (months) { const day = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + months); d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate())); }
        d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10);
    };
    if (t === 'today') return add(0);
    if (t === 'tomorrow') return add(1);
    const m = t.match(/^(\+)?\s*(\d{1,3})\s*(d|days?|w|weeks?|m|months?)?$/);
    if (!m || !(m[1] || m[3])) return text; // a bare number is not a date
    const n = Number(m[2]); const unit = (m[3] || 'd')[0];
    return unit === 'm' ? add(0, n) : add(unit === 'w' ? n * 7 : n);
}
