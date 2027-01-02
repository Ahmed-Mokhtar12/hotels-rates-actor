import test from 'node:test';
import assert from 'node:assert/strict';
import { createResolver, sameHotelSite } from '../src/resolve.js';

// A small Google: hotels by key, and for each search the keys it lists. One hit = that hotel opens at once.
const HOTELS = {
    ChFairmontDubai: { name: 'Fairmont Dubai', address: 'Sheikh Zayed Road, Dubai, United Arab Emirates', website: 'https://www.fairmont.com/dubai/', geo: [25.22, 55.28] },
    ChFairmontPalm1: { name: 'Fairmont The Palm', address: 'Palm Jumeirah, Dubai, United Arab Emirates', website: 'https://www.fairmont.com/palm-dubai/', geo: [25.11, 55.14] },
    ChAtlantisPalm1: { name: 'Atlantis, The Palm', address: 'Crescent Road, The Palm, Dubai, United Arab Emirates', website: 'https://www.atlantis.com/dubai/atlantis-the-palm', geo: [25.13, 55.11] },
    ChRiyadhHotel01: { name: 'Narcissus Riyadh', address: 'Riyadh, Saudi Arabia', geo: [24.71, 46.67] }, ChRiyadhHotel02: { name: 'Al Faisaliah', address: 'Riyadh, Saudi Arabia', geo: [24.69, 46.68] }, ChRiyadhHotel03: { name: 'Braira Olaya', address: 'Riyadh, Saudi Arabia', geo: [24.70, 46.68] },
    ChRiyadhHotel04: { name: 'Vittori Palace', address: 'Riyadh, Saudi Arabia', geo: [24.72, 46.66] }, ChRiyadhHotel05: { name: 'Mena Olaya', address: 'Riyadh, Saudi Arabia', geo: [24.69, 46.69] },
    ChCrownePlaza01: { name: 'Crowne Plaza Dubai Jumeirah by IHG', address: 'Jumeirah, Dubai, United Arab Emirates', website: 'https://www.ihg.com/crowneplaza/hotels/us/en/dubai/dxbjm/hoteldetail', geo: [25.2, 55.2] },
    ChGoring0000001: { name: 'The Goring', address: '15 Beeston Place, London, United Kingdom', website: 'https://www.thegoring.com/', geo: [51.49, -0.14] },
};
const item = (key) => `<div>[null,"${HOTELS[key].name}",[[${HOTELS[key].geo.join(',')}]]${'<i></i>'.repeat(300)}<span aria-label="${HOTELS[key].name}"></span><a href="/travel/hotels/entity/${key}">x</a></div>`;
function google(searches) {
    const asked = [];
    const opened = (key) => ({ p: { status: 'ok', opened: true, entityName: HOTELS[key].name, address: HOTELS[key].address, website: HOTELS[key].website || null, geo: HOTELS[key].geo, nearby: [], offers: [] }, text: item(key) });
    const read = async (url) => {
        asked.push(url); const [kind, v] = [url[0], url.slice(2)];
        if (kind === 'h') return opened(v);
        const hit = Object.entries(searches).find(([q]) => v.toLowerCase().includes(q)); const keys = hit ? hit[1] : [];
        return keys.length === 1 ? opened(keys[0]) : { p: { status: keys.length ? 'not_opened' : 'not_read', opened: false, entityName: null, offers: [] }, text: keys.map(item).join('') };
    };
    return { asked, ...createResolver({ read, urls: { search: (q) => `s:${q}`, hotel: (k) => `h:${k}` } }) };
}

test('all listed hotels are compared: the order of the list does not matter', async () => {
    for (const list of [['ChFairmontPalm1', 'ChFairmontDubai'], ['ChFairmontDubai', 'ChFairmontPalm1']]) {
        const r = await google({ fairmont: list }).byName('Fairmont Dubai'); assert.equal(r.key, 'ChFairmontDubai'); assert.equal(r.confidence, 'exact');
    }
});
test('another hotel of the brand is refused with a suggestion', async () => {
    const r = await google({ crowne: ['ChCrownePlaza01'] }).byName('Crowne Plaza Dubai Deira by IHG');
    assert.equal(r.ok, false); assert.equal(r.status, 'not_identified'); assert.deepEqual(r.options, ['Crowne Plaza Dubai Jumeirah by IHG']);
});
test('the right name with the wrong city is refused, with the right one accepted', async () => {
    const g = google({ 'hotels in': [1, 2, 3, 4, 5].map((n) => `ChRiyadhHotel0${n}`), atlantis: ['ChAtlantisPalm1'] });
    const wrong = await g.byName('Atlantis The Palm Riyadh'); assert.equal(wrong.ok, false); assert.equal(wrong.status, 'wrong_place');
    assert.equal((await g.byName('Atlantis The Palm, Dubai, UAE')).key, 'ChAtlantisPalm1');
});
test('a hotel whose address carries its own name is not confused with its neighbours', async () => {
    HOTELS.ChPyramisa00001 = { name: 'Pyramisa Suites Hotel', address: 'Pyramisa Hotel, 60 Giza St, Dokki, Giza Governorate, Egypt', geo: [30.04, 31.21] }; HOTELS.ChNovotelBorg01 = { name: 'Novotel Cairo El Borg', address: 'Cairo, Egypt', geo: [30.04, 31.22] };
    const r = await google({ 'hotels in': ['ChNovotelBorg01', 'ChPyramisa00001'], pyramisa: ['ChPyramisa00001', 'ChNovotelBorg01'] }).byName('Pyramisa Suites Hotel, Cairo'); assert.equal(r.key, 'ChPyramisa00001');
});
test('"suites" typed for a hotel that now calls itself a hotel is not a place far away', async () => {
    HOTELS.ChWitt00000001 = { name: 'Witt Istanbul Hotels', address: 'Defterdar Ykş. No:26, 34433 Beyoğlu/İstanbul, Türkiye', geo: [41.03, 28.98] };
    const r = await google({ 'hotels in': [1, 2, 3, 4, 5].map((n) => `ChRiyadhHotel0${n}`), witt: ['ChWitt00000001'] }).byName('Witt Istanbul Suites, Istanbul'); assert.equal(r.key, 'ChWitt00000001');
});
test('an empty search page is not "no such hotel"', async () => {
    const r = await google({}).byName('Fairmont Dubai'); assert.equal(r.status, 'not_read'); assert.equal(r.final, false);
});
test('a spelling Google never answers is asked once more without the word "hotel"', async () => {
    HOTELS.ChJWRiyadh00001 = { name: 'JW Marriott Hotel Riyadh', address: 'King Fahd Road, Riyadh, Saudi Arabia', website: 'https://www.marriott.com/en-us/hotels/ruhjb-jw-marriott-hotel-riyadh/overview/', geo: [24.7, 46.7] };
    assert.equal((await google({ 'jw marriott riyadh': ['ChJWRiyadh00001'] }).byName('JW Marriott Hotel Riyadh')).key, 'ChJWRiyadh00001');
    assert.equal((await google({ 'jw marriott riyadh': ['ChJWRiyadh00001'] }).byUrl(HOTELS.ChJWRiyadh00001.website, ['jw marriott hotel riyadh'])).key, 'ChJWRiyadh00001');
});
test('a web address: same site wins, one-word domains are understood', async () => {
    assert.equal((await google({ goring: ['ChGoring0000001', 'ChFairmontDubai'] }).byUrl('https://www.thegoring.com/rooms', ['thegoring'])).key, 'ChGoring0000001');
    const r = await google({ crowne: ['ChCrownePlaza01'] }).byUrl('https://www.ihg.com/crowneplaza/hotels/us/en/dubai/dxbdc/hoteldetail', ['Crowne Plaza Dubai']); assert.equal(r.ok, false);
});
test('an address with the code of one hotel and the name of another gives no price', async () => {
    const m = (x) => `https://www.marriott.com/en-us/hotels/${x}/overview/`; const mixed = m('dxbsi-sheraton-mall-of-the-emirates-hotel-dubai'); const name = ['sheraton mall of the emirates hotel dubai'];
    HOTELS.ChSheratonMall1 = { name: 'Sheraton Mall of the Emirates Hotel, Dubai', address: 'Sheikh Zayed Rd, Al Barsha, Dubai, United Arab Emirates', website: m('dxbml-sheraton-mall-of-the-emirates-hotel-dubai'), geo: [25.11, 55.2] };
    HOTELS.ChSheratonCreek = { name: 'Sheraton Dubai Creek Hotel & Towers', address: 'Baniyas Rd, Dubai, United Arab Emirates', website: m('dxbsi-sheraton-dubai-creek-hotel-and-towers'), geo: [25.26, 55.31] };
    for (const list of [['ChSheratonMall1', 'ChSheratonCreek'], ['ChSheratonCreek', 'ChSheratonMall1'], ['ChSheratonMall1']]) {
        const r = await google({ sheraton: list }).byUrl(mixed, name); assert.equal(r.ok, false, list.join()); assert.equal(r.status, 'address_conflict'); assert.ok(r.options.includes('Sheraton Mall of the Emirates Hotel, Dubai'));
    }
    assert.equal((await google({ sheraton: ['ChSheratonMall1', 'ChSheratonCreek'] }).byUrl(m('dxbml-sheraton-mall-of-the-emirates-hotel-dubai'), name)).key, 'ChSheratonMall1');
    // The site itself answered with the hotel of the code, so only that one is on the list: the name in the address is searched once
    const r = await google({ creek: ['ChSheratonCreek'], mall: ['ChSheratonMall1'] }).byUrl(mixed, ['Sheraton Dubai Creek Hotel & Towers', name[0]]); assert.equal(r.status, 'address_conflict');
    // A hotel that changed its name keeps its code: no other hotel has the old name, so the code decides
    assert.equal((await google({ sheraton: ['ChSheratonCreek'] }).byUrl(m('dxbsi-sheraton-deira-old-name'), ['sheraton deira old name'])).key, 'ChSheratonCreek');
});
test('addresses of one chain: the hotel code decides', () => {
    const h = (c, n) => `https://www.hilton.com/en/hotels/${c}-${n}/`;
    assert.equal(sameHotelSite(h('dxbahhi', 'hilton-dubai-al-habtoor-city'), h('dxbahhi', 'x')), 'same'); assert.equal(sameHotelSite(h('dxbahhi', 'hilton-dubai'), h('dxbjbhi', 'hilton-dubai')), 'other');
    assert.equal(sameHotelSite('https://www.hilton.com/en/hotels/dxbahhi-x/', 'https://www.marriott.com/en-us/hotels/dxbjw-x/'), 'other');
    assert.equal(sameHotelSite('https://a.example.co.uk/', 'https://b.other.co.uk/'), 'unsure');
});
