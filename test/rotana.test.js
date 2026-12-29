import test from 'node:test';
import assert from 'node:assert/strict';
import { rotanaTarget, parseRotana, rotanaUrl } from '../src/engines/rotana.js';

test('rotana target from hotel page and booking URLs', () => {
    assert.equal(rotanaTarget('https://www.rotana.com/edge/unitedarabemirates/dubai/arabianparkdubai?utm_source=google').code, '320461');
    assert.equal(rotanaTarget('https://bookings.rotana.com/en/reservation/roomdetails/140056?checkin=1').code, '140056');
    assert.equal(rotanaTarget('http://www.rotana.com/centrocapitalcentre').code, '140066'); // the short address Google has
    assert.equal(rotanaTarget('https://www.rotana.com/offers'), null);
    assert.equal(rotanaTarget('https://www.rotana.com/'), null);
    assert.equal(rotanaTarget('https://www.hilton.com/en/'), null);
    assert.match(rotanaUrl('320461', { checkIn: '2027-02-10', checkOut: '2027-02-12', adults: 2 }), /checkin=20270210&checkout=20270212&rooms=1&adults_1=2/);
});

test('rotana parser reads totals per rate', () => {
    const blk = (name, total, member) => `<div class=" row raterule room-offer ${member ? 'membership-rate-plan' : ''}"><span class="rate-name a">${name}</span> USD 50.00 x 2 Nights USD 100.00 Taxes &amp; Fees USD 20.00 Total USD ${total} Change or cancel up to 1400Hrs</div>`;
    const html = `<title>Test Rotana | Rotana</title>${blk('Flexible', '120.00', false)}${blk('Members Rate', '110.50', true)}${blk('Flexible', '120.00', false)}`;
    const p = parseRotana(html);
    assert.equal(p.name, 'Test Rotana');
    assert.equal(p.rows.length, 2);
    assert.equal(Math.min(...p.rows.map((r) => r.priceTotalInclTax)), 110.5);
    assert.equal(p.rows[0].priceBeforeTax, 100);
    assert.equal(p.rows[0].refundable, true);
});
