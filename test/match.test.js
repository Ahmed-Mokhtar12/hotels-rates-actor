import test from 'node:test';
import assert from 'node:assert/strict';
import { anotherHotel, nameConfidence, nameFit, chainProof, chainOfSite, placeArea, distanceKm, dateProblem, countryCode, searchText, placePhrase } from '../src/match.js';
import { chainOf } from '../src/chains.js';
import { officialLink, unwrapUrl, geoList, parseGooglePage } from '../src/google.js';
import { nameFromUrl } from '../src/detect.js';
import { noPriceReason } from '../src/schema.js';
import { parseRotana } from '../src/engines/rotana.js';

const conf = (a, b, c) => nameConfidence(a, b, c, chainOf);
test('typed names: brand or place alone is ambiguous, full names are not', () => {
    assert.equal(conf('Hilton', 'DoubleTree by Hilton Resort & Spa Marjan Island', 'Marjan Island, Ras Al Khaimah, UAE'), 'ambiguous');
    assert.equal(conf('Hilton', 'Hilton Abu Dhabi Yas Island', 'Yas Island, Abu Dhabi, UAE'), 'ambiguous');
    assert.equal(conf('Dubai', 'Anantara The Palm Dubai Resort', 'Palm Jumeirah, Dubai, UAE'), 'ambiguous');
    assert.equal(conf('5 star hotels in Dubai', 'Grand Hyatt Dubai', 'Dubai, UAE'), 'ambiguous');
    assert.equal(conf('The Savoy London', 'The Savoy', 'Strand, London WC2R 0EZ, UK'), 'high');
    assert.equal(conf('Atlantis The Palm Dubai', 'Atlantis The Palm', 'Crescent Rd, The Palm Jumeirah, Dubai'), 'high');
    assert.equal(conf('Hilton Dubai', 'Hilton Dubai Jumeirah', 'Jumeirah Beach Rd, Dubai'), 'medium');
    assert.equal(conf('Raffles Dubai', 'Raffles Dubai', 'Dubai'), 'exact');
    assert.equal(conf('Yas Hotel', 'W Abu Dhabi', 'Yas Marina, Abu Dhabi'), 'ambiguous');
    assert.equal(conf('Zzqx Foobar Palace', 'Grand Plaza', 'Dubai'), 'none');
});
test('a hotel whose name starts with another name is another hotel', () => {
    assert.equal(conf('AlRayyan Hotel Doha, Doha', 'Retaj Al Rayyan Hotel', 'Diplomatic District, Doha, Qatar'), 'none');
    assert.equal(conf('Al Rayyan Hotel Doha', 'Retaj Al Rayyan Hotel', 'Diplomatic District, Doha, Qatar'), 'none');
    assert.notEqual(conf('Marquis Dubai', 'JW Marriott Marquis Hotel Dubai', 'Sheikh Zayed Rd, Dubai'), 'none');
    assert.notEqual(conf('Pulitzer Amsterdam', 'Hotel Pulitzer Amsterdam', 'Prinsengracht 323, Amsterdam, Netherlands'), 'none');
});
test('names read from addresses of groups', () => {
    assert.equal(nameFromUrl('https://www.wyndhamhotels.com/super-8/stamford-connecticut/super-8-stamford-new-york-city-area'), 'super 8 stamford new york city area');
    assert.equal(nameFromUrl('https://www.choicehotels.com/illinois/cairo/quality-inn-hotels/il482?mc=x'), 'quality inn cairo illinois');
    assert.equal(nameFromUrl('https://www.peninsula.com/en/new-york/5-star-luxury-hotel-midtown-nyc'), 'peninsula new york');
    assert.equal(nameFromUrl('https://www.rotana.com/arjaanhotelapartments/unitedarabemirates/dubai/albandararjaanbyrotana'), 'al bandar arjaan by rotana dubai');
    assert.equal(nameFromUrl('https://www.rotana.com/rotanahotelandresorts/unitedarabemirates/abudhabi/beachrotana'), 'beach rotana abu dhabi');
    assert.equal(nameFromUrl('https://www.ihg.com/vignettecollection/hotels/us/en/kuwait-city/kwiaa/hoteldetail'), 'vignette collection kuwait city');
});
test('a page Google sent without its results is marked, a readable hotel page is not', () => {
    const page = (body) => `<title>x hotel - Google Hotel Search</title><script>var a='/travel/hotels/entity/'</script>${body}`;
    assert.equal(parseGooglePage(page('Error 500 (Server Error)!!1')).unfinished, true);
    assert.equal(parseGooglePage(page('<span>Loading results</span>')).unfinished, true);
    assert.equal(parseGooglePage(page('<span>Loading results</span><a href="/travel/hotels/entity/ChUIrOmZudHNsKo4GgkvbS8wYnk3dDgQAQ">Raffles</a>')).unfinished, false);
});
test('chain proof: own website or full brand name, never look-alikes', () => {
    assert.equal(chainProof('marriott', 'W Riyadh - KAFD', 'https://www.marriott.com/x'), 'website');
    assert.equal(chainProof('bestwestern', 'Best Western Centria', 'https://centriasa.com/'), 'name');
    assert.equal(chainProof('accor', 'Sunday Hotel Al Olaya Formerly Novotel Suites Riyadh Centre', 'https://www.oyorooms.com/SA/354577/'), null);
    for (const [c, n, w] of [['ihcl', 'Cairo Taj Tower', 'https://www.cairotajhotels.com/'], ['rotana', 'Rotana Palace Suites', 'https://www.rotanapalacesuites.com/'], ['choice', 'Sleep Inn Apart-Hotel', null],
        ['kerzner', 'Atlantis Hotel', null], ['ihcl', 'Ginger Hotel & Restaurant', null], ['oberoi', 'The Oberoi Zahra, Luxury Nile Cruiser', 'https://www.oberoihotels.com/z'], ['oberoi', 'Oberoi Sales office', 'https://www.oberoihotels.com/']]) assert.equal(chainProof(c, n, w), null, n);
});
test('place area: city drops far hotels, a country keeps its spread', () => {
    const cairo = placeArea([[30.04, 31.23], [30.05, 31.23], [30.03, 31.22], [30.11, 31.4], [30.02, 31.21], [30.0, 31.2]]);
    assert.ok(distanceKm(cairo.center, [37.0, -89.18]) > cairo.radiusKm); // Cairo, Illinois
    assert.ok(distanceKm(cairo.center, [29.97, 30.95]) < cairo.radiusKm); // 6th of October, Giza
    const uae = placeArea([[24.49, 54.38], [25.66, 55.74], [25.2, 55.27], [22.99, 53.7], [25.81, 55.95], [25.1, 55.2]]);
    assert.ok(distanceKm(uae.center, [24.45, 54.6]) < uae.radiusKm);
    assert.equal(placeArea([[1, 1]]), null);
});
test('dates: real, not past', () => {
    const now = new Date('2026-12-22T10:00:00Z');
    assert.equal(dateProblem('2027-02-10', now), null); assert.equal(dateProblem('2026-12-22', now), null);
    assert.match(dateProblem('2027-02-31', now), /not a real/); assert.match(dateProblem('2026-01-10', now), /past/); assert.match(dateProblem('10/02/2027', now), /YYYY-MM-DD/);
});
test('official booking link: the offer’s own link, never an ad or the next OTA', () => {
    const own = '<a href="/travel/lodging/clk?pc=A&amp;pcurl=https://ex.com/c?destination%3Dhttps%253A%252F%252Fwww.hotel.com%252Fbook%253Fin%253D2027-02-10&amp;x=1"><span>Hotel</span><span>Official Site</span></a>';
    const ota = '<a href="/travel/lodging/clk?pc=B&amp;pcurl=https://www.agoda.com/x"><span>Agoda</span></a>';
    assert.equal(officialLink(own + ota), 'https://www.hotel.com/book?in=2027-02-10');
    assert.equal(officialLink(`<a href="/aclk?sa=l&amp;pcurl=https://hotel.com"><b>Official Site</b></a>${ota}`), null);
    assert.equal(unwrapUrl('https://www.hotel.com/a?b=1'), 'https://www.hotel.com/a?b=1');
});
test('coordinates from page data; no name from booking-engine URLs', () => {
    assert.deepEqual(geoList('data:[[null,"W Riyadh - KAFD",[[24.764101,46.6436837],[')[0], { name: 'W Riyadh - KAFD', geo: [24.764101, 46.6436837] });
    assert.equal(nameFromUrl('https://hotels.cloudbeds.com/en/reservation/02znt9'), null);
});
test('rotana: shown rate name, member flag and room, not the hidden "Members Rate"', () => {
    const blk = (id, shown, cls) => `<div class="row raterule room-offer ${cls}" id="7-${id}"><span class="rate-name bookandjoinhide" title="Members Rate">Members Rate</span><span class="rate-name bookandjoinshow a" title="${shown}">${shown}</span> Total USD 100.00 </div>`;
    const { rows } = parseRotana(`<a onClick="showfatures(7)" atr="7" title="Guest Room - King ">x</a>${blk(1, 'Rotana DISCOVERY Member Rate', 'membership-rate-plan')}${blk(2, 'Getaway Deal', 'member-raterule')}`);
    assert.deepEqual(rows.map((r) => [r.roomName, r.ratePlan, r.memberRate]), [['Guest Room - King', 'Rotana DISCOVERY Member Rate', true], ['Guest Room - King', 'Getaway Deal', false]]);
});
test('WorldHotels is a Best Western group brand; the bare collection page is not a hotel', () => {
    assert.equal(chainProof('bestwestern', 'The Crown London, WorldHotels Distinctive', 'https://www.aghotels.co.uk/the-crown-hotel/'), 'name');
    assert.equal(chainProof('bestwestern', 'Sure Hotel Collection', null), null);
});
test('Google country from the address', () => {
    assert.equal(countryCode('King Fahd Rd, Riyadh 12211, Saudi Arabia'), 'sa');
    assert.equal(countryCode('Friedrichstr. 1, 10117 Berlin, Germany'), 'de');
    assert.equal(countryCode('Strand, London WC2R 0EZ, United Kingdom'), 'gb');
    assert.equal(countryCode(null), null);
});
test('closed hotels are named as closed, and every unpriced summary says why', () => {
    const page = (m) => `<title>X Hotel - Google hotels</title><script>[null,null,null,[[["${m} closed",4289930782]]]]</script>`;
    assert.equal(parseGooglePage(page('Permanently')).status, 'permanently_closed');
    assert.equal(parseGooglePage(page('Temporarily')).status, 'temporarily_closed');
    assert.match(noPriceReason({ googleStatus: 'no_prices', chainApiStatus: 'sold_out' }), /sold out/);
    assert.equal(noPriceReason({ googleStatus: 'ok', googleOfficial: 100 }), null);
});

test('collection name after a comma is a hotel, a company name is not', () => {
    assert.equal(chainProof('hilton', 'Crockfords Las Vegas, LXR Hotels & Resorts', 'https://www.hilton.com/en/hotels/lascfol-crockfords-las-vegas/'), 'website');
    assert.equal(chainProof('wyndham', 'Wyndham Hotels & Resorts', 'https://www.wyndhamhotels.com/'), null);
    assert.equal(chainProof('marriott', 'W Las Vegas', 'https://wlasvegas.mgmresorts.com/en.html'), 'website');
    assert.equal(chainProof('marriott', 'W Guest House', 'https://guesthouse.example.com/'), null);
});

test('a hotel site whose name ends like a booking site is still the hotel site', () => {
    const page = (u) => `<a href="/travel/lodging/clk?pc=x&amp;pcurl=${encodeURIComponent(u)}">x</a><span>Official Site</span>`;
    for (const u of ['https://www.radissonhotels.com/en-us/booking', 'https://www.millenniumhotels.com/x', 'https://upperbooking.com/en/booking']) assert.equal(officialLink(page(u)), u);
    assert.equal(officialLink(page('https://www.booking.com/x')), null);
    assert.equal(officialLink(page('https://hotels.com/x')), null);
});

test('a brand word without a website is not a hotel', () => {
    assert.equal(chainProof('accor', 'Novotel hotel', null), null);
    assert.equal(chainProof('accor', 'Novotel Riyadh Sahafa', null), 'name');
});

test('the website decides which chain a hotel belongs to', () => {
    assert.equal(chainOfSite('https://www.hilton.com/en/hotels/ewrfjdt-doubletree-fairfield/'), 'hilton');
    assert.equal(chainOfSite('https://www.woodspring.com/extended-stay-hotels/locations/new-jersey/'), 'choice');
    assert.equal(chainOfSite('https://www.grimsdyke.com/'), null);
});

test('a sub-brand nobody typed is another hotel', () => {
    const c = (i, e, a = 'Paris, France') => nameConfidence(i, e, a, chainOf);
    assert.equal(c('ibis Paris la Défense Courbevoie, Paris', 'ibis budget Courbevoie Paris La Défense 1', '92400 Courbevoie, France'), 'none');
    assert.equal(c('Hilton Riyadh Olaya', 'Hilton Garden Inn Riyadh Olaya', 'Riyadh, Saudi Arabia'), 'none');
    assert.equal(c('ibis budget Porte de Bercy Paris', 'ibis budget Paris Porte de Bercy'), 'exact');
});
test('search text and places', () => {
    assert.equal(searchText('Moxy Paris Charles de Gaulle Airport, Paris'), 'moxy paris charles de gaulle airport'); assert.equal(searchText('Rove Downtown, Dubai'), 'Rove Downtown, Dubai');
    assert.equal(placePhrase('Residence Inn New Rochelle, New York, USA', ['york']), 'new york'); assert.equal(placePhrase('Atlantis The Palm Abu Dhabi', ['dhabi']), 'abu dhabi');
});

test('a US state is not a country', () => {
    const fit = (i, e, a) => nameConfidence(i, e, a, chainOf);
    assert.notEqual(fit('Hampton Inn & Suites Fairfield, New Jersey', 'Hampton Inn & Suites Fairfield', '118 US-46, Fairfield, NJ 07004, United States'), 'none');
    assert.notEqual(fit('Glenn Hotel Atlanta, Georgia', 'Glenn Hotel', '110 Marietta St, Atlanta, GA 30303, United States'), 'none');
    assert.equal(fit('Hilton Batumi, Georgia', 'Hilton Muscat', 'Muscat, Oman'), 'none');
});

test('the whole name before a comma is the hotel, also on a street of the same name or with the city in the local language', () => {
    const fit = (...a) => nameFit(...a, chainOf);
    assert.equal(fit('The Bowery Hotel, New York', 'The Bowery Hotel', '335 Bowery, New York, NY 10003, United States').confidence, 'high');
    assert.equal(fit('Ham Yard Hotel, London', 'Ham Yard Hotel', 'One, Ham Yard, London W1D 7DT, United Kingdom').confidence, 'high');
    for (const [input, name, address, place] of [['Hotel Artemide, Rome', 'Hotel Artemide', 'Via Nazionale, 22, 00184 Roma RM, Italy', 'rome'], ['Hotel Nazionale, Rome', 'Hotel Nazionale Roma', 'Piazza di Monte Citorio, 131, 00186 Roma RM, Italy', 'rome'],
        ['Hotel de Russie, Rome', 'Hotel de Russie, a Rocco Forte hotel', 'Via del Babuino, 9, 00187 Roma RM, Italy', 'rome'], ['Hotel Mundial, Lisbon', 'Hotel Mundial', 'Praça Martim Moniz 2, 1100-341 Lisboa, Portugal', 'lisbon'], ['Pyramisa Suites Hotel, Cairo', 'Pyramisa Suites Hotel', '60 Giza St, Dokki, Giza, Egypt', 'cairo']]) {
        const f = fit(input, name, address); assert.equal(f.confidence, 'medium', input); assert.deepEqual(f.unplaced, [place], input); // the caller checks where that place is
    }
    // still not the hotel, or not clear
    assert.equal(fit('Hotel Artemide, Rome', 'Hotel Quirinale', 'Via Nazionale, 7, 00184 Roma RM, Italy').confidence, 'none');
    assert.equal(fit('Al Rayyan Hotel, Doha', 'Retaj Al Rayyan Hotel', 'Al Rayyan, Doha, Qatar').confidence, 'none');
    assert.equal(fit('London Hotel, London', 'The London Hotel', 'London SW1, United Kingdom').confidence, conf('London Hotel London', 'The London Hotel', 'London SW1, United Kingdom'));
    assert.equal(fit('Hilton, Dubai', 'Hilton Dubai Creek', 'Dubai, United Arab Emirates').confidence, conf('Hilton Dubai', 'Hilton Dubai Creek', 'Dubai, United Arab Emirates'));
});

test('a booking page of a sister hotel is recognised by its name, a shorter or longer name is not a problem', () => {
    const dubai = 'Al Barsha, Dubai, United Arab Emirates'; const athens = 'Syntagma, Athina 105 60, Greece';
    assert.equal(anotherHotel('Majestic Premier Hotel', 'Majestic City Retreat Hotel', dubai), true);
    assert.equal(anotherHotel('Electra Metropolis Athens', 'Electra Palace Athens', athens), true);
    for (const [a, b, at] of [['AthensWas', 'AthensWas Design Hotel', athens], ['Hotel Santa Maria Trastevere', 'Hotel Santa Maria', 'Roma RM, Italy'], ['COCOMAT Hotel Athens', 'COCO-MAT Hotel Athens', athens],
        ['Signature 1 Hotel Dubai', 'Signature 1 Hotel, Barsha Heights', dubai], ['Steigenberger Hotel El Tahrir', 'Steigenberger Hotel El Tahrir Cairo', 'Cairo, Egypt'], [null, 'Any Hotel', dubai]]) assert.equal(anotherHotel(a, b, at), false, a);
});

test('a hotel with Barcelona in its name is not Barceló', () => {
    for (const n of ['Hotel Ohla Barcelona', 'Barcelona Princess', 'BARCELONA EDITION Rooftop', 'Hotel Arts Barcelona']) {
        assert.notEqual(chainOf(n)?.id ?? chainOf(n), 'barcelo', n);
        assert.ok(!chainProof('barcelo', n, 'https://www.ohlabarcelona.com/'), n);
    }
    assert.equal(chainOfSite('https://www.hotelbarcelonaprincess.com/'), null);
    for (const n of ['Barceló Raval', 'Barcelo Sants', 'Hotel Barceló Bávaro Palace', 'Barceló Raval Barcelona']) {
        assert.equal(chainOf(n)?.id ?? chainOf(n), 'barcelo', n);
        assert.ok(chainProof('barcelo', n, 'https://www.barcelo.com/en-gb/'), n);
    }
    assert.equal(chainOfSite('https://www.barcelo.com/en-gb/barcelo-raval/'), 'barcelo');
});
