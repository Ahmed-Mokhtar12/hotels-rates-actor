import test from 'node:test';
import assert from 'node:assert/strict';
import { bookingPages } from '../src/detect.js';

const a = (...urls) => urls.map((u) => `<a href="${u}">Book</a>`).join('');
// Forms seen on hotel websites on 2 January 2027
test('the booking page a hotel\'s website links to', () => {
    const of = (base, ...urls) => bookingPages(a(...urls), base);
    assert.deepEqual(of('https://www.hotelamira.com/', 'https://hotelamira.istbooking.com/?sr=1'), ['https://hotelamira.istbooking.com/?sr=1']);
    assert.deepEqual(of('https://www.hotelneri.com/', 'https://reservations.hotelneri.com/es/hotel/hotelneri?datein=02-01-2027&amp;dateout=03-01-2027&amp;adults=2'), ['https://reservations.hotelneri.com/es/hotel/hotelneri?adults=2']);
    assert.deepEqual(of('https://www.memmohotels.com/alfama/', 'https://book.memmoalfama.com/?gc=9a7be'), ['https://book.memmoalfama.com/?gc=9a7be']);
    assert.deepEqual(bookingPages('{"url":"https:\\/\\/salarattanakosin.salahospitality.com\\/propertyibe2\\/?propertyId=1105"}', 'https://www.salahospitality.com/rattanakosin-bangkok/'), ['https://salarattanakosin.salahospitality.com/propertyibe2/?propertyId=1105']);
    assert.deepEqual(of('https://www.hotelgiraffe.com/', 'https://libraryhotelcollection.reztrip.com/', 'https://hotelgiraffe.reztrip.com/ext/promoRate?property=975&pm=true', 'https://hotelgiraffe.book.pegsbe.com/'), ['https://hotelgiraffe.reztrip.com/', 'https://hotelgiraffe.book.pegsbe.com/']);
    const form = '<form action="https://be.synxis.com/" method="get"><input type="hidden" name="Hotel" value="26074" /><input type="hidden" name="Chain" value="10237" /><input type="text" name="arrive" value="x"></form>';
    assert.deepEqual(bookingPages(form, 'https://www.biohotelraphael.com/'), ['https://be.synxis.com/?Hotel=26074&Chain=10237']);
});
test('never a sister hotel\'s booking page, nor a page that is not for rooms', () => {
    const group = a('https://book.battylangleys.com/?gc=1', 'https://book.hazlittshotel.com/?gc=2', 'https://book.rookeryhotel.com/?gc=3');
    assert.deepEqual(bookingPages(group, 'https://www.rookeryhotel.com/'), ['https://book.rookeryhotel.com/?gc=3']);
    assert.deepEqual(bookingPages(group, 'https://www.somegroup.com/'), []);
    assert.deepEqual(bookingPages(a('https://be.synxis.com/?hotel=1&chain=9', 'https://be.synxis.com/?hotel=2&chain=9'), 'https://www.somegroup.com/'), []);
    assert.deepEqual(bookingPages(a('https://be.synxis.com/?hotel=1&chain=9&locale=en', 'https://be.synxis.com/?hotel=1&chain=9&locale=fr'), 'https://www.onehotel.com/'), ['https://be.synxis.com/?hotel=1&chain=9&locale=en']);
    assert.deepEqual(bookingPages(a('https://be.synxis.com/', 'https://bookings.zenchef.com/results?rid=1', 'https://www.roiback.com/legal/accessibility-statement', 'https://book.casa.com/spa', 'https://www.casa.com/booking'), 'https://www.casa.com/'), []);
});
