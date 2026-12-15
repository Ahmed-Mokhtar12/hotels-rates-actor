import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { listFromSearch, chainOf, resolveChains, chainQueries, CHAINS } from '../src/chains.js';

test('list page → hotels with names', () => {
    const l = listFromSearch(readFileSync(new URL('./fixtures/google_list_marriott_dubai.html', import.meta.url), 'utf8'));
    assert.ok(l.length >= 15);
    assert.equal(l[0].name, 'JW Marriott Marquis Hotel Dubai');
    assert.ok(l.every((x) => x.key && x.name));
    assert.ok(l.filter((x) => chainOf(x.name) === 'marriott').length >= 15);
});
test('brand → chain', () => {
    const cases = { 'The Ritz-Carlton, Dubai International Financial Centre': 'marriott', 'Le Méridien Dubai Hotel & Conference Centre': 'marriott', 'Conrad Riyadh Laysen Valley': 'hilton',
        'Waldorf Astoria Dubai Palm Jumeirah': 'hilton', 'voco Dubai': 'ihg', 'Park Hyatt Dubai': 'hyatt', 'Raffles The Palm Dubai': 'accor', 'Jumeirah Beach Hotel': 'jumeirah',
        'Burj Al Arab Jumeirah': 'jumeirah', 'Centro Barsha - by Rotana': 'rotana', 'Address Downtown': 'emaar', 'Anantara The Palm Dubai Resort': 'minor', 'Atlantis The Royal': 'kerzner',
        'Four Seasons Resort Dubai at Jumeirah Beach': 'fourseasons', 'Palm Jumeirah Boutique Villa': null, 'Taj Dubai': 'ihcl', 'Kempinski Hotel Mall of the Emirates': 'kempinski', 'Mandarin Oriental Hyde Park, London': 'mandarin' };
    for (const [n, c] of Object.entries(cases)) assert.equal(chainOf(n), c, n);
});
test('resolve chains', () => {
    assert.equal(resolveChains(['all']).length, CHAINS.length);
    assert.deepEqual(resolveChains(['Hilton', 'marriott', 'Four Seasons', 'Accor']).map((c) => c.id), ['hilton', 'marriott', 'fourseasons', 'accor']);
    assert.throws(() => resolveChains(['Nope Hotels']));
    assert.equal(chainQueries(resolveChains(['hilton'])[0], 'Dubai', 2)[2], 'Conrad Dubai');
});
test('single-hotel detail view → hotel name, no UI labels', () => {
    const l = listFromSearch(readFileSync(new URL('./fixtures/google_detail_peninsula_london.html', import.meta.url), 'utf8'));
    assert.equal(l[0].name, 'The Peninsula London');
    assert.equal(chainOf(l[0].name), 'peninsula');
    assert.ok(!l.some((x) => /^Toggle|in a new tab/.test(x.name)));
});
