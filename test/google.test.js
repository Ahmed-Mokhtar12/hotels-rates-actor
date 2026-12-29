import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseGooglePage, googleUrl, ownAddress } from '../src/google.js';
import { buildTs } from '../src/gts.js';

test('ts encodes dates like Google UI', () => {
    assert.equal(buildTs({ checkIn: '2026-01-08', checkOut: '2026-01-09', adults: 2 }), 'CAESCgoCCAMKAggDEAAaIAoCGgASGhIUCgcI6g8QARgIEgcI6g8QARgJGAEyAhAAKgkKBToDVVNEGgA');
    assert.match(googleUrl({ query: 'X', checkIn: '2027-01-08', checkOut: '2027-01-09' }), /ts=/);
});
test('official site price parsed for requested dates', () => {
    const p = parseGooglePage(readFileSync(new URL('./fixtures/google_pulitzer_20270108.html', import.meta.url), 'utf8'));
    assert.equal(p.status, 'ok');
    assert.deepEqual(p.dates, ['2027-01-08', '2027-01-09']);
    const o = p.offers.find((x) => x.official);
    assert.equal(o.provider, 'Pulitzer Amsterdam');
    assert.equal(o.nightlyBase, 385); assert.equal(o.stayTotalInclTax, 436);
    assert.ok(p.offers.filter((x) => !x.official).length > 3);
});
test('multi-night: stay total differs from nightly', () => {
    const p = parseGooglePage(readFileSync(new URL('./fixtures/google_xva_3n.html', import.meta.url), 'utf8'));
    const o = p.offers.find((x) => x.official);
    assert.equal(o.nightlyInclTax, 165); assert.equal(o.stayTotalInclTax, 496);
});
test('sorry page = blocked', () => {
    assert.equal(parseGooglePage('<html>https://www.google.com/sorry/index?continue=</html>').status, 'blocked');
});
test('entity name + no-rates page', () => {
    const html = '<div>Back to list of all results</div><span>Open Jumeirah Burj Al Arab in a new tab.</span><div>Call or visit website for rates and availability</div>';
    const p = parseGooglePage(html);
    assert.equal(p.entityName, 'Jumeirah Burj Al Arab'); assert.equal(p.status, 'no_rates_on_google');
});

import { nameFromUrl, cleanTitle, hotelNameFromHtml } from '../src/detect.js';
test('name from URL / title cleanup', () => {
    assert.equal(nameFromUrl('https://www.hilton.com/en/hotels/ruhkfhi-hilton-riyadh-olaya/'), 'hilton riyadh olaya');
    assert.equal(nameFromUrl('https://www.marriott.com/en-us/hotels/dxbjw-jw-marriott-marquis-hotel-dubai/overview/'), 'jw marriott marquis hotel dubai');
    assert.equal(nameFromUrl('https://www.shangri-la.com/jeddah/shangrila/'), 'shangri la jeddah');
    assert.equal(cleanTitle('Overview of Khalidiya Palace Rayhaan by Rotana, Abu Dhabi'), 'Khalidiya Palace Rayhaan by Rotana, Abu Dhabi');
    assert.equal(cleanTitle('Inicio'), null);
    assert.equal(cleanTitle('Hotel in Manama, Bahrain Harbour'), null);
    assert.equal(hotelNameFromHtml('<script type="application/ld+json">{"@graph":[{"@type":"Hotel","name":"Charthouse","address":{"addressLocality":"Manama"}}]}</script><title>Home</title>'), 'Charthouse Manama');
});
test('tax-included layout (gl=gb): official offer parsed', () => {
    const t = ['Back to list of all results', 'US$153', 'Visit site', 'Best Western Mornington Hotel London Hyde Park', 'Official Site', '2 guests', ',', '·', 'Total per night',
        'Nightly price with taxes + fees', 'Nightly price with taxes + fees', 'Stay total with taxes + fees', 'US$146', 'US$146', 'US$146', 'US$292', 'Visit site', 'Vio.com', '2 guests',
        'Total per night', 'Nightly price with taxes + fees', 'Nightly price with taxes + fees', 'Stay total with taxes + fees', 'US$144', 'US$144', 'US$144', 'US$287'];
    const p = parseGooglePage(`<html>${t.map((x) => `<span>${x}</span>`).join('')}</html>`);
    const o = p.offers.find((x) => x.official);
    assert.equal(o.provider, 'Best Western Mornington Hotel London Hyde Park');
    assert.equal(o.nightlyInclTax, 146); assert.equal(o.stayTotalInclTax, 292); assert.equal(o.nightlyBase, null);
    assert.equal(p.offers.find((x) => !x.official).provider, 'Vio.com');
});
test('free cancellation flag on offer', () => {
    const t = ['Booking.com', 'Free cancellation until Feb 8', 'Nightly base price', 'Nightly price with taxes + fees', 'Stay total with taxes + fees', '$100', '$100', '$120', '$120'];
    const p = parseGooglePage(`<html>${t.map((x) => `<span>${x}</span>`).join('')}</html>`);
    assert.equal(p.offers[0].provider, 'Booking.com'); assert.equal(p.offers[0].freeCancellation, true); assert.equal(p.offers[0].stayTotalInclTax, 120);
});
test('an advertising counter is not the hotel\'s website', () => {
    assert.equal(ownAddress('https://ad.doubleclick.net/ddm/trackclk/N1;dc_trk_aid=4;ltd=;dc_tdv=1'), null);
    assert.equal(ownAddress('https://ad.doubleclick.net/ddm/trackclk/N1;dc_tdv=1?https://www.claytonhotel.com/london'), 'https://www.claytonhotel.com/london');
    assert.equal(ownAddress('https://www.claytonhotel.com/'), 'https://www.claytonhotel.com/'); assert.equal(ownAddress(''), null);
});
