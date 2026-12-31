import test from 'node:test';
import assert from 'node:assert/strict';
import { servicePolicy, stayEvent, groupChains, FREE_RESERVE } from '../src/paid.js';

const prices = { 'hotel-stay': 0.004, 'chain-stay': 0.015, 'chain-public-rate': 0.003 };
const pol = (x) => servicePolicy({ hasKey: true, owner: false, prices, paying: true, ...x });

test('one stay is one event, named after where its price came from', () => {
    assert.equal(stayEvent([{ rowType: 'rate', source: 'google_official' }]), 'hotel-stay');
    assert.equal(stayEvent([{ rowType: 'rate', source: 'direct' }, { rowType: 'error' }]), 'hotel-stay');
    assert.equal(stayEvent([{ rowType: 'rate', source: 'google_ota' }, { rowType: 'rate', source: 'chain_api' }]), 'chain-stay');
});

test('four or more hotels of one chain on one date have the group price, not where every hotel is asked by itself', () => {
    const rows = [{ rowType: 'rate', source: 'chain_api' }]; assert.equal(stayEvent(rows, true), 'chain-group-stay'); assert.equal(stayEvent([{ rowType: 'rate', source: 'direct' }], true), 'hotel-stay');
    const codes = new Map([['hilton', new Set('abcd')], ['ihg', new Set('abc')], ['marriott', new Set('abcde')]]);
    assert.deepEqual([...groupChains(codes, { priced: true })], ['hilton', 'marriott']); assert.deepEqual([...groupChains(codes, { priced: true, perHotel: ['marriott'] })], ['hilton']);
    assert.equal(groupChains(codes, { priced: false }).size, 0); // no price set for it in Apify: the normal one counts
});

test('the published Actor asks the price service only when it has a key and a price for it', () => {
    assert.deepEqual(pol({}), { on: true, cap: 250, reserve: 0, trial: false });
    assert.equal(pol({ hasKey: false }).on, false);
    assert.equal(pol({ prices: { 'hotel-stay': 0.004 } }).on, false); // no price set: never at our own cost
    assert.equal(pol({ prices: null }).on, false);
    assert.equal(pol({ wanted: false }).on, false); // the customer turned it off
    assert.equal(pol({ credits: 5 }).cap, 5); assert.equal(pol({ credits: 9999 }).cap, 250); assert.equal(pol({ credits: -1 }).cap, 0);
});

test('accounts on the free plan get a few hotels and never the last credits of the month', () => {
    assert.deepEqual(pol({ paying: false }), { on: true, cap: 3, reserve: FREE_RESERVE, trial: true });
    assert.equal(pol({ paying: false, credits: 200 }).cap, 3);
});

test('our own version asks only when told to, with a small limit', () => {
    const own = (x) => servicePolicy({ hasKey: true, owner: true, prices: null, paying: false, ...x });
    assert.equal(own({}).on, false); assert.equal(own({ wanted: true }).cap, 10); assert.equal(own({ wanted: true, credits: 90 }).cap, 25);
});
