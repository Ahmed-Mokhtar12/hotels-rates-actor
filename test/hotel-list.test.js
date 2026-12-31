import test from 'node:test';
import assert from 'node:assert/strict';
import { findPlace, listedHotels, hasList, listDate } from '../src/hotel-list.js';
import { targetFromUrl } from '../src/detect.js';
import { chainCodeFromUrl } from '../src/directrate.js';
import { CHAIN_IDS } from '../src/chains.js';

const LISTED = ['marriott', 'wyndham', 'travelodge'];
const near = (p, lat, lon) => assert.ok(p && Math.abs(p.center[0] - lat) < 0.1 && Math.abs(p.center[1] - lon) < 0.1, JSON.stringify(p));
test('places: the big city of a name, a country decides, and an unclear name is left to Google', () => {
    near(findPlace('London'), 51.51, -0.13); near(findPlace('Dubai, UAE'), 25.19, 55.27); near(findPlace('riyadh, Saudi Arabia'), 24.69, 46.69); near(findPlace('São Paulo'), -23.57, -46.66);
    assert.equal(findPlace('Birmingham'), null); near(findPlace('Birmingham, UK'), 52.48, -1.9);
    for (const x of ['Paris, Texas', 'London, France', 'Nowhere Town', 'constructor', '']) assert.equal(findPlace(x), null, x);
});
test('listed hotels: in the area, nearest first, with an address and code the readers understand', () => {
    assert.match(listDate(), /^20\d\d-\d\d-\d\d$/); assert.equal(hasList('hilton'), false); assert.equal(hasList('toString'), false); assert.deepEqual(listedHotels('hilton', findPlace('London')), []);
    for (const c of LISTED) assert.ok(CHAIN_IDS.includes(c) && hasList(c), c);
    const world = { center: [0, 0], radiusKm: 30000 };
    const t = listedHotels('travelodge', world); assert.ok(t.length > 500); assert.ok(t.every((h) => targetFromUrl(h.website)?.engine === 'travelodge'), t.find((h) => !targetFromUrl(h.website))?.website);
    for (const c of LISTED.filter((x) => x !== 'travelodge')) {
        const all = listedHotels(c, world); const coded = all.filter((h) => h.chainCode || chainCodeFromUrl(c, h.website));
        assert.ok(coded.length > all.length * 0.98, `${c}: ${coded.length} of ${all.length}, e.g. ${all.find((h) => !coded.includes(h))?.website}`);
        assert.ok(!all.some((h) => /opening (early|late|soon|20)/i.test(h.name)), c); assert.equal(new Set(all.map((h) => h.website)).size, all.length);
    }
    const m = listedHotels('travelodge', findPlace('Manchester')).map((h) => h.name); assert.ok(m.includes('Travelodge Manchester Piccadilly') && !m.some((n) => /Liverpool|Leeds|Chester\b|Sheffield/.test(n)), m.join());
    const du = listedHotels('wyndham', findPlace('Dubai')).map((h) => h.name); assert.ok(du.length >= 8 && !du.some((n) => /Ajman|Sharjah/.test(n)), du.join());
    assert.ok(listedHotels('travelodge', findPlace('London')).some((h) => h.name === 'Travelodge London Romford'));
    for (const c of ['hyatt', 'ihg', 'radisson']) assert.equal(hasList(c), false, c); // collected against the site's rules
    const d = listedHotels('marriott', findPlace('Dubai')); assert.ok(d.length >= 5 && d.every((h, i) => h.km <= 40 && (!i || h.km >= d[i - 1].km)));
});
