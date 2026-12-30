// hotels: input -> words its Google name must contain
export function judge(hotels, items, { runStatus, checkIn }) {
    const inputs = Object.keys(hotels); const problems = [];
    const sums = new Map(items.filter((r) => r.rowType === 'hotelSummary').map((r) => [r.input, r]));
    if (runStatus !== 'SUCCEEDED') problems.push(`run ended as ${runStatus}`);
    const wrong = inputs.filter((i) => { const n = sums.get(i)?.googleEntityName; return n && !n.toLowerCase().includes(hotels[i].toLowerCase()); });
    if (wrong.length) problems.push(`wrong hotel: ${wrong.map((i) => `${i} -> ${sums.get(i).googleEntityName}`).join(', ')}`);
    const found = inputs.filter((i) => sums.get(i)?.googleEntityKey || sums.get(i)?.duplicateOf).length;
    const official = inputs.filter((i) => sums.get(i)?.googleOfficial > 0).length;
    if (found < inputs.length - 1) problems.push(`only ${found} of ${inputs.length} hotels found`);
    if (official < inputs.length - 3) problems.push(`only ${official} of ${inputs.length} with an official price`);
    const odd = items.filter((r) => r.rowType === 'rate' && (r.checkIn !== checkIn || !(r.priceTotalInclTax >= 20 && r.priceTotalInclTax <= 20000)));
    if (odd.length) problems.push(`${odd.length} rows with another date or an impossible price`);
    return { ok: !problems.length, found, official, problems };
}
// Once a day one hotel through the paid price service: a price, for this date, charged once
export function judgeService(items, { runStatus, checkIn }) {
    const sum = items.find((r) => r.rowType === 'hotelSummary');
    if (runStatus !== 'SUCCEEDED') return [`price service: run ended as ${runStatus}`];
    if (!sum) return ['price service: no row'];
    if (/^(sold_out|closed|restricted_los)$/.test(sum.chainApiStatus)) return []; // an answer of the chain
    if (sum.chainApiStatus !== 'ok' || !(sum.chainApiOfficial > 0) || sum.checkIn !== checkIn) return [`price service: no price (${sum.chainApiStatus || sum.status})`];
    return [];
}
