import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chainProof, nameConfidence, CHAIN_DOMAINS } from '../src/match.js';
import { listFromSearch, chainOf, resolveChains, chainQueries, CHAINS, CHAIN_IDS } from '../src/chains.js';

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
    assert.equal(resolveChains(['all']).length, CHAIN_IDS.length); assert.ok(CHAIN_IDS.length < CHAINS.length);
    assert.throws(() => resolveChains(['apa']), /not offered/); assert.ok(!resolveChains(['all']).some((c) => c.id === 'boudl'));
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
test('groups added in December 2026: right names, no look-alikes', () => {
    const yes = { 'Premier Inn Dubai Silicon Oasis Hotel': 'premierinn', 'Golden Tulip Media Hotel': 'louvre', 'Campanile Paris 14 - Maine Montparnasse': 'louvre', 'Citadines Metro Central Dubai': 'ascott', 'JA Beach Hotel': 'ja', 'JA Ocean View Hotel': 'ja', 'FIVE Palm Jumeirah Dubai': 'five',
        'Citymax Hotel Bur Dubai': 'citymax', 'Royal Central Hotel The Palm': 'central', 'C Central Resort The Palm': 'central', 'TIME Oak Hotel & Suites': 'time', 'Boudl Al Malaz': 'boudl', 'Braira Al Olaya': 'boudl', 'Nobu Hotel London Portman Square': 'nobu', 'Motel One London-Tower Hill': 'motelone',
        'Travelodge London Central Waterloo': 'travelodge', 'Travelodge by Wyndham Las Vegas Center Strip': 'wyndham', 'Leonardo Royal Hotel London Tower Bridge': 'leonardo', 'Clayton Hotel Chiswick': 'dalata', 'Riu Plaza Manhattan Times Square Hotel': 'riu', 'PARKROYAL Serviced Suites Kuala Lumpur': 'panpacific', 'Bellagio': 'mgm',
        'Caesars Palace': 'caesars', 'The LINQ Hotel': 'caesars', 'Loews Miami Beach Hotel': 'loews', 'Red Roof PLUS+ Miami Airport': 'redroof', 'Motel 6 Las Vegas, NV - Tropicana': 'motel6', 'citizenM Tower of London hotel': 'marriott', 'The Hoxton, Paris': 'accor' };
    for (const [n, c] of Object.entries(yes)) assert.equal(chainOf(n), c, n);
    for (const n of ['Grand Central Hotel', 'Central Park Hotel', 'Five Continents Cassells Al Barsha Hotel', 'Five Points Suites', 'Times Square Hotel', 'Somerset House Hotel', 'Jacob Hotel', 'Time Out Hostel', 'Oakwood Farm B&B', 'The Clayton', 'Hoxton Guest House', 'Leonardo da Vinci Hotel Rome Airport Rooms'.slice(9), 'Triumph Luxury Hotel', 'Japan House', 'Nikko Hoshino Lodge', 'Marius Hotel']) assert.equal(chainOf(n), null, n);
});
test('every chain has its own web domain, and W on an MGM address stays Marriott', () => {
    for (const c of CHAINS) assert.ok(CHAIN_DOMAINS[c.id], c.id);
    assert.equal(chainProof('marriott', 'W Las Vegas', 'https://wlasvegas.mgmresorts.com/en.html'), 'website');
    assert.equal(chainProof('mgm', 'Bellagio', 'https://bellagio.mgmresorts.com/en.html'), 'website'); assert.equal(chainProof('caesars', 'Caesars Palace', 'https://www.caesars.com/caesars-palace'), 'website');
    assert.equal(chainProof('loews', 'Loews Royal Pacific Resort at Universal Orlando', 'https://www.universalorlando.com/web/en/us/places-to-stay/loews-royal-pacific-resort'), 'website');
    assert.equal(chainProof('central', 'Royal Central Hotel', 'https://www.example.com/'), null);
});
test('typed names of the new groups are matched as before', () => {
    assert.equal(nameConfidence('Premier Inn Dubai Silicon Oasis', 'Premier Inn Dubai Silicon Oasis Hotel', 'Silicon Oasis - Dubai - United Arab Emirates', chainOf), 'exact');
    assert.equal(nameConfidence('Citymax Bur Dubai', 'Citymax Hotel Al Barsha', 'Al Barsha - Dubai - United Arab Emirates', chainOf), 'none');
    assert.equal(nameConfidence('Bellagio Las Vegas', 'Bellagio', '3600 S Las Vegas Blvd, Las Vegas, NV 89109, United States', chainOf), 'high');
});
test('a chain hotel without a readable website is recognised by its brand name', () => {
    assert.equal(chainProof('dalata', 'Clayton Hotel City of London', null), 'name');
    assert.equal(chainProof('dalata', 'Clayton Plaza Hotel', null), null);
});
test('a hotel keeps its new brand when the name also tells the old one', () => {
    assert.equal(chainProof('leonardo', 'Leonardo Hotel London Aldgate - Formerly Hotel Saint', 'https://www.leonardohotels.co.uk/london/x'), 'website');
    assert.equal(chainProof('hilton', 'Grand Plaza (formerly Hilton Garden Inn)', null), null);
    assert.equal(chainProof('hilton', 'Formerly Hilton Garden Inn Riga', null), null);
    assert.equal(chainOf('Citymax Studios'), null); assert.equal(chainOf('Citymax Hotels Bur Dubai'), 'citymax');
});
test('Gulf groups whose hotels have their own address or none', () => {
    assert.equal(chainProof('boudl', 'Braira Qurtubah Hotel', 'https://www.brairaqurtubahhotelriyadh.com/'), 'website');
    assert.equal(chainProof('nobu', 'Nobu Hotel Riyadh', null), 'name');
});
