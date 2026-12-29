// Can a rate still be cancelled free of charge? Read from the hotel's own words: true, false, or null when they do not say.
const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10, fourteen: 14 };
const NUM = `(\\d+|${Object.keys(WORDS).join('|')})`;
const NEVER = /non[- ]*refundable|non[- ]*cancel|\bno cancellation|cannot be cancel|all cancellations are subject/i;
export function freeCancel(text, checkIn, today = new Date().toISOString().slice(0, 10)) {
    const t = String(text || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    if (!t.trim()) return null;
    if (NEVER.test(t)) return false;
    // "within 30 days prior to arrival", "24 hours prior", "8 day before", "between 15 days and the day before": the longest one starts the penalty
    const days = [...t.matchAll(new RegExp(`\\b${NUM}[ -]*(day|hour)s?\\s*(?:\\([^)]*\\)\\s*)?(?:prior|before|and the day before)`, 'gi'))]
        .map((m) => { const n = WORDS[m[1].toLowerCase()] ?? Number(m[1]); return /hour/i.test(m[2]) ? n / 24 : n; });
    if (!days.length) return null;
    return (Date.parse(checkIn) - Date.parse(today)) / 864e5 > Math.max(...days);
}
// Rates that not everybody can book: residents, club or company members, age groups. They stay in the rows but never count as the hotel's public price.
const RESTRICTED = /\b(residents?|locals?|nationals?|citizens?|AAA|CAA|AARP|seniors?|military|veterans?|government|corporate|employees?|staff|friends (and|&) family|students?|travel (agents?|industry))\b/i;
export const priceCondition = (rateName) => (RESTRICTED.test(rateName || '') ? 'condition_unknown' : null);
