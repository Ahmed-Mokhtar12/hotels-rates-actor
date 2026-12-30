import test from 'node:test';
import assert from 'node:assert/strict';
import { judge, judgeService } from '../canary/judge.js';

const H = { a: 'Alpha', b: 'Beta', c: 'Gamma', d: 'Delta', e: 'Eps', f: 'Zeta' }; const at = { runStatus: 'SUCCEEDED', checkIn: '2030-01-10' };
const sum = (input, more = {}) => ({ rowType: 'hotelSummary', input, googleEntityName: `Hotel ${H[input]}`, googleEntityKey: `K${input}`, googleOfficial: 100, ...more });
const all = (f = () => ({})) => Object.keys(H).map((i) => sum(i, f(i)));

test('the check passes on a good run and names each kind of trouble', () => {
    assert.equal(judge(H, all(), at).ok, true);
    assert.equal(judge(H, all((i) => ('ab'.includes(i) ? { googleOfficial: null } : {})), at).ok, true, 'two hotels without an official price are normal');
    assert.match(judge(H, all(() => ({ googleOfficial: null })), at).problems.join(), /official price/);
    assert.match(judge(H, all((i) => (i === 'a' ? { googleEntityName: 'Hotel Beta' } : {})), at).problems.join(), /wrong hotel/);
    assert.match(judge(H, [], { ...at, runStatus: 'FAILED' }).problems.join(), /FAILED.*only 0/);
    assert.match(judge(H, [...all(), { rowType: 'rate', checkIn: '2030-01-11', priceTotalInclTax: 100 }], at).problems.join(), /another date/);
});

test('the daily check of the price service: a price or an honest "sold out" is fine, no answer is not', () => {
    const one = (more) => judgeService([{ rowType: 'hotelSummary', checkIn: at.checkIn, chainApiStatus: 'ok', chainApiOfficial: 300, ...more }], at);
    assert.deepEqual(one({}), []); assert.deepEqual(one({ chainApiStatus: 'sold_out', chainApiOfficial: null }), []);
    assert.match(one({ chainApiStatus: 'month_used_up', chainApiOfficial: null })[0], /month_used_up/); assert.match(one({ checkIn: '2030-01-11' })[0], /no price/);
    assert.match(judgeService([], at)[0], /no row/); assert.match(judgeService([], { ...at, runStatus: 'FAILED' })[0], /FAILED/);
});
