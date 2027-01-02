// Replaces the network for whole-run tests: a small fake Google Hotels and chain API that can be told to misbehave.
// FAKE is JSON: { hotels, slowMs, netFailEvery, blockAll, blockEvery, emptyFirst, api: 'down'|'quota', apiHotels, crashAfter, migrateAfter,
//   website: every hotel's own address, bookingApi: 'sells' | 'refuses' | 'busy' (no free worker for the first `busyTimes` calls), lostPage (the search by name shows the hotel, its own page comes back unfinished) (the service for independent hotels),
//   ownSite: 'sells' | 'refuses' (every second hotel has a website this Actor reads),
//   prices: 'none' (no seller) | 'unknown' (a page form nobody knows), days ('any' = the dates asked for), soldOut (a date without sellers), symbol }
import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const F = JSON.parse(process.env.FAKE || '{}');
const N = F.hotels ?? 20;
let n = 0; let pages = 0; let busyCalls = 0; let apiCalls = 0; const apiSeen = new Set(); const seen = new Map();
const note = (x) => appendFileSync(process.env.FAKE_LOG, `${JSON.stringify(x)}\n`);
const key = (i) => `ChTestHotel${String(i).padStart(4, '0')}`;
const nameOf = (i) => F.names?.[i] || `${F.marriott ? 'Marriott' : 'Hilton'} Test City ${i}`;
const list = () => `<html><title>hotels</title>${Array.from({ length: N }, (_, i) => `<div>[null,"${nameOf(i)}",[[25.${String(1000 + i)},55.${String(1000 + i)}]]${'<i></i>'.repeat(300)}<span aria-label="${nameOf(i)}"></span><a href="/travel/hotels/entity/${key(i)}">x</a></div>`).join('')}</html>`;
const item = (i) => `<div>${'<i></i>'.repeat(300)}<span aria-label="${nameOf(i)}"></span><a href="/travel/hotels/entity/${key(i)}">x</a></div>`;
const head = (i) => `<html><title>${nameOf(i)} - Google hotels</title><span>Open ${nameOf(i)} in a new tab.</span>`;
const page = (i, days, official) => F.prices === 'none' ? `${head(i)}<div>Check availability</div></html>` : F.prices === 'unknown' ? `${head(i)}<div>something new</div></html>` : `<html><title>${nameOf(i)} - Google hotels</title><div data-default-days="${days}"></div>
<span>Open ${nameOf(i)} in a new tab.</span><span>Website</span><a href="${F.website ? `${F.website}?hotel=${i}&utm_source=google` : F.ownSite && i % 2 === 0 ? `https://www.rosewoodhotels.com/en/${['doha', 'london', 'munich', 'vienna', 'bangkok', 'phuket', 'beijing', 'bermuda', 'sanya', 'jeddah'][i / 2 % 10]}` : F.marriott ? `https://www.marriott.com/hotels/travel/d${1000 + i}-test/` : `https://www.hilton.com/en/hotels/dxb${String(1000 + i)}-test/`}">w</a>
<div>${official ? nameOf(i) : 'Booking.com'}</div>${official ? `${F.bookingLink ? `<a href="/travel/lodging/clk?pc=A&amp;pcurl=${encodeURIComponent(F.bookingLink)}">x</a>` : ''}<div>Official Site</div>` : ''}<div>Nightly base price</div><div>Nightly price with taxes + fees</div><div>Stay total with taxes + fees</div><div>$100</div><div>$100</div><div>$120</div><div>$${120 + i}</div></html>`;
// Real pages are about 3 million characters long, and most name the hotel in the title only
const PAD = F.pageChars ? `<div>ع${'x'.repeat(F.pageChars)}</div>` : '';
const html = (t, status = 200) => new Response(status === 200 ? (PAD ? t.replace(/<span>Open [^<]+<\/span>/, '').replace('</html>', `${PAD}</html>`) : t) : t, { status, headers: { 'content-type': 'text/html' } });
const asked = (u) => { // the two dates inside the ts parameter: year, month, day
    const b = [...Buffer.from(u.searchParams.get('ts') || '', 'base64url')]; const out = [];
    for (let i = 0; i + 6 < b.length; i++) if (b[i] === 8 && b[i + 2] === 15 && b[i + 3] === 16 && b[i + 5] === 24) out.push(`${(b[i + 1] & 127) + 15 * 128}-${String(b[i + 4]).padStart(2, '0')}-${String(b[i + 6]).padStart(2, '0')}`);
    return out.join(',');
};
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });

async function killWhenWhole() {
    // The local storage writes plain files. The platform saves a record whole or not at all, so the kill waits for a moment without a half-written one.
    const kv = path.join(process.env.CRAWLEE_STORAGE_DIR, 'key_value_stores/default');
    const whole = () => { try { for (const f of readdirSync(kv)) if (f.endsWith('.json')) JSON.parse(readFileSync(path.join(kv, f), 'utf8')); return true; } catch { return false; } };
    while (!whole()) await new Promise((r) => setTimeout(r, 2));
    process.kill(process.pid, 'SIGKILL');
}

const real = globalThis.fetch;
globalThis.fetch = async (url, opt = {}) => {
    const u = new URL(String(url));
    if (u.hostname === 'api.directrate.dev') {
        note({ api: u.pathname });
        if (u.pathname.endsWith('/usage')) return F.api === 'down' ? Promise.reject(new TypeError('fetch failed')) : json({ credits_remaining: 50 });
        if (F.api === 'down') throw new TypeError('fetch failed');
        const paid = (o, credits) => new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json', 'x-credits-charged': String(credits) } });
        const keySent = opt.headers['x-api-key'];
        if (F.api === 'quota' || (F.quotaAfter != null && apiCalls++ >= F.quotaAfter)) return json({ error: { message: `quota_exceeded for key ${keySent}` } }, 429); // a service that repeats the key in its answer
        const body = JSON.parse(opt.body); const both = { bar: 100, bar_after_tax: 120, member: 90, member_after_tax: 108 };
        if (F.api === 'notSold') return json({ error: { message: 'hilton does not sell this hotel on these dates' } }, 400);
        if (u.pathname.endsWith('/shop')) return F.api === 'soldOut' ? paid({ hotel: { code: body.hotel_code, currency: 'QAR' }, status: 'sold_out', lowest: null, rates: [] }, 1) : paid({ hotel: { code: body.hotel_code, currency: F.noCurrency ? undefined : 'USD' }, status: 'available', rates: [], lowest: both }, 1); // the real form, seen 30 Dec 2026
        const { member, member_after_tax } = both; const lowest = F.api === 'member' ? { bar: null, member, member_after_tax } : { bar: 100, bar_after_tax: 120 };
        return paid({ hotels: body.hotel_codes.map((code) => (F.api === 'soldOut' ? { code, status: 'sold_out' } : F.api === 'stumbles' && apiSeen.size < 3 && apiSeen.add(code) ? { code, status: 'error' } : { code, status: 'available', currency: 'USD', lowest })) }, Math.max(1, body.hotel_codes.length * 0.25));
    }
    if (u.hostname === 'api.scrapercompany.com') {
        const b = JSON.parse(opt.body); note({ booking: b.url, currency: b.currency });
        if (F.bookingApi === 'refuses') return json({ detail: `refused for ${opt.headers['x-api-key']}` }, 503);
        if (F.bookingApi === 'busy' && ++busyCalls <= F.busyTimes) return json({ detail: 'render worker at capacity, retry shortly' }, 503);
        if ((F.siteLink || F.bookingLink) && b.url !== (F.siteLink || F.bookingLink)) return json({ detail: 'could not find a supported booking engine' }, 422);
        const out = new Date(Date.parse(b.check_in) + b.nights * 864e5).toISOString().slice(0, 10);
        return new Response(JSON.stringify({ source_url: b.url, booking_url: 'https://be.synxis.example/?hotel=1', check_in: b.check_in, check_out: out, nights: b.nights, search_parameters: { adults: b.adults }, sold_out: false,
            rooms: [{ name: 'Double', available: true, max_occupancy: 2, rates: [{ price: 100, price_total: 112 * b.nights, currency: b.currency, rate_plan: 'Flexible', refundable: true, tax_inclusive: false, access_type: 'public' }, { price: 90, price_total: 100.8 * b.nights, currency: b.currency, rate_plan: 'Flexible', tax_inclusive: false, access_type: 'member' }] }] }), { status: 200, headers: { 'content-type': 'application/json', 'x-credits-charged': '4', 'x-credits-remaining': '80' } });
    }
    if (F.website && u.hostname === new URL(F.website).hostname) { note({ site: u.href }); return html(`<html><title>Casa</title>${F.siteLink ? `<a href="${F.siteLink}">Book now</a>` : ''}</html>`); }
    if (u.hostname === 'www.rosewoodhotels.com') {
        note({ own: u.searchParams.get('hotelId') });
        if (F.ownSite === 'refuses') return html('no', 403);
        const usd = (amount) => ({ currency: 'USD', amount }); const q = (k) => u.searchParams.get(k);
        return json({ rooms: [{ name: 'King', availability: { available: true, startDate: q('checkInDate'), endDate: q('checkOutDate') }, roomRates: [{ name: 'Flexible Rate', policies: [], prices: { total: { taxes: { total: usd(10) }, fees: { total: usd(5) }, total: { amountWithTaxesFees: usd(77) } } } }] }] });
    }
    if (u.hostname === 'www.travelodge.co.uk') {
        note({ travelodge: u.pathname });
        if (F.crashAfter && ++pages > F.crashAfter) await killWhenWhole();
        const iso = (k) => u.searchParams.get(k).split('/').reverse().join('-');
        return html(`<script>rebaseObj.cardRates = ${JSON.stringify({ hotel: { hotelInfo: { title: 'Travelodge' }, arrivalDate: iso('checkIn'), departureDate: iso('checkOut'), currency: 'GBP', rooms: [{ roomGuests: '2 adults', roomType: [{ name: 'Double', rates: [{ name: 'Flexible', price: { value: 55 }, availability: 3 }] }] }] } })};</script>`);
    }
    if (/hilton\.com$/.test(u.hostname)) { note({ hilton: u.pathname }); return html('no', 403); }
    if (u.hostname !== 'www.google.com') return real(url, opt);
    n++; const m = u.pathname.match(/entity\/ChTestHotel(\d+)/); const id = m ? Number(m[1]) : null;
    note({ google: id ?? u.searchParams.get('q'), t: Date.now() });
    if (id != null) pages++; // crashAfter and migrateAfter count hotel pages
    if (F.crashAfter && pages > F.crashAfter) await killWhenWhole();
    if (F.migrateAfter && id != null && pages === F.migrateAfter) { const { Actor } = await import('apify'); Actor.config.getEventManager().emit('migrating', {}); }
    if (F.slowMs) await new Promise((r) => setTimeout(r, F.slowMs));
    if (F.netFailEvery && n % F.netFailEvery === 0) throw new TypeError('fetch failed');
    if (F.blockAll || (F.blockEvery && n % F.blockEvery === 0)) return html('sorry', 429);
    const typed = u.searchParams.get('q')?.match(/^Hilton Test City (\d+)/i); // a full hotel name opens that hotel
    if (typed) return html(`${page(Number(typed[1]), F.days === 'any' ? asked(u) : F.days || '2030-01-10,2030-01-11', true)}${item(Number(typed[1]))}`);
    if (F.lostPage && id == null && u.searchParams.get('q')?.startsWith(nameOf(0))) return html(page(0, '', false));
    if (id == null) return html(/^\/travel\/hotels\/entity/.test(u.pathname) ? page(0, '', true) : list());
    const k = `${id}|${u.searchParams.get('ts')}`; seen.set(k, (seen.get(k) || 0) + 1);
    if (F.emptyFirst && id % 2 === 0 && seen.get(k) === 1) return html('<html><title>x</title></html>');
    const ci = F.days === 'any' ? asked(u) : F.days ?? '2030-01-10,2030-01-11';
    if (F.soldOut && ci.startsWith(F.soldOut)) return html(`${head(id)}<div>Check availability</div></html>`);
    if (F.lostPage) return html('<html><title>x</title></html>');
    return html(page(id, ci, !(F.apiHotels > id)));
};
