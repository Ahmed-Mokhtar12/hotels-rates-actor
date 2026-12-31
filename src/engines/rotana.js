// Rotana own booking engine (bookings.rotana.com). Server-rendered rate list over plain HTTP.
// Hotel ids come from a one-time map (rotana-ids.json: rotana.com hotel page slug -> booking id).
// An AWS WAF check (HTTP 202 interstitial) is treated as blocked: no bypass. It came after 6 or 7 pages, at 3 s and at 10 s between pages (29 Dec 2026), so a run reads only the first few hotels.
import { readFileSync } from 'node:fs';

export const ROTANA_IDS = JSON.parse(readFileSync(new URL('./rotana-ids.json', import.meta.url), 'utf8'));
const bySlug = new Map(); // last part of the address → booking id; Google often has the short address rotana.com/{hotel}
for (const [path, id] of Object.entries(ROTANA_IDS)) { const k = path.split('/').pop(); bySlug.set(k, bySlug.has(k) ? null : id); }
const ymd = (d) => d.replace(/-/g, '');
const num = (s) => Number(String(s).replace(/,/g, ''));
const strip = (h) => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&nbsp;|&rsquo;/g, ' ').replace(/\s+/g, ' ').trim();

// rotana.com page URL (any depth) or bookings URL -> booking id
export function rotanaTarget(url) {
    try {
        const u = new URL(url);
        if (/bookings\.rotana\.com$/i.test(u.hostname)) { const m = u.pathname.match(/roomdetails\/(\d+)/); return m ? { engine: 'rotana', code: m[1] } : null; }
        if (!/(^|\.)rotana\.com$/i.test(u.hostname)) return null;
        const parts = u.pathname.toLowerCase().split('/').filter(Boolean); const slug = parts.slice(0, 4).join('/');
        const id = ROTANA_IDS[slug] || (parts.length === 1 ? bySlug.get(parts[0]) : null);
        return id ? { engine: 'rotana', code: String(id), slug } : null;
    } catch { return null; }
}
export const rotanaUrl = (code, { checkIn, checkOut, adults = 2 }) => `https://bookings.rotana.com/en/reservation/roomdetails/${code}?checkin=${ymd(checkIn)}&checkout=${ymd(checkOut)}&rooms=1&adults_1=${adults}`;

export function parseRotana(html) {
    const name = (html.match(/<title>([^<]*)/) || [])[1]?.split(/[|•]/)[0].trim() || null;
    const idx = [...html.matchAll(/raterule room-offer/g)].map((m) => m.index);
    const rooms = new Map([...html.matchAll(/showfatures\((\d+)\)"[^>]*title="([^"]*)"/g)].map((m) => [m[1], strip(m[2])]));
    const rows = [];
    for (let i = 0; i < idx.length; i++) {
        const head = html.slice(idx[i], html.indexOf('"', idx[i])); // the class attribute only
        const blk = html.slice(idx[i], idx[i + 1] ?? html.length);
        const txt = strip(blk);
        const tot = txt.match(/Total (USD|AED|EUR|SAR|GBP|QAR|BHD|OMR|KWD|EGP) ([0-9][0-9,.]*)/);
        if (!tot || !(num(tot[2]) > 0)) continue;
        const base = txt.match(/(USD|AED|EUR|SAR|GBP|QAR|BHD|OMR|KWD|EGP) [0-9][0-9,.]* x \d+ Nights? (?:USD|AED|EUR|SAR|GBP|QAR|BHD|OMR|KWD|EGP) ([0-9][0-9,.]*)/);
        // The page carries two names per rate; the generic "Members Rate" one is hidden. The shown name has class "bookandjoinshow".
        const shown = blk.match(/class="[^"]*rate-name[^"]*bookandjoinshow[^"]*"[^>]*title="([^"]*)"/) || blk.match(/class="rate-name[^"]*"[^>]*>([\s\S]{1,200}?)<\//);
        const rateName = strip((shown || [])[1] || '') || null;
        const member = /membership-rate-plan/.test(head) || /\bmembers?\b|loyalty/i.test(rateName || '');
        const roomId = (blk.match(/id="(\d+)-\d+"/) || [])[1];
        rows.push({ roomName: rooms.get(roomId) || null, ratePlan: rateName, memberRate: member, currency: tot[1], priceTotalInclTax: num(tot[2]), priceBeforeTax: base ? num(base[2]) : null,
            refundable: /cancel up to|free cancellation|flexible/i.test(txt) ? true : (/non[- ]?refundable|advance purchase/i.test(txt) ? false : null), mealPlan: /all inclusive/i.test(rateName || '') ? 'all inclusive' : (/breakfast/i.test(rateName || '') ? 'breakfast' : null) });
    }
    // drop exact repeats (same room, plan and price)
    const seen = new Set();
    return { name, rows: rows.filter((r) => { const k = `${r.roomName}|${r.ratePlan}|${r.priceTotalInclTax}`; if (seen.has(k)) return false; seen.add(k); return true; }) };
}

export async function fetchRotana(code, stay, { http }) {
    const url = rotanaUrl(code, stay);
    const r = await http.request(url, { timeoutMs: 45000 });
    if (r.status === 202 || /awswaf|challenge\.js/i.test(r.text.slice(0, 3000))) return { status: 'blocked', rows: [], bookingUrl: url };
    const p = parseRotana(r.text);
    return { status: p.rows.length ? 'ok' : 'no_availability', hotelName: p.name, rows: p.rows, currency: p.rows[0]?.currency || null, bookingUrl: url };
}

// engine interface used by detect/main
export const site = 'rotana.com';
export const oneSite = true; // one server for every hotel: a refusal counts for all of them
export const parseTarget = rotanaTarget;
export async function fetchRates(target, stay, { httpDirect, http }) { return fetchRotana(target.code, stay, { http: httpDirect || http }); }
