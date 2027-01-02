// istbooking.com, the booking page of many independent hotels in Istanbul. The address takes the dates, as the hotels' own search forms send them. The page is opened in a normal Chrome and read as shown:
// every rate has a table with its nights and their total. The page does not say whether tax is in the price.
import { priceCondition } from './rateterms.js';

export const site = 'istbooking.com';
export const oneSite = true;
export function parseTarget(url) {
    try { const sub = new URL(url).hostname.toLowerCase().match(/^([a-z0-9-]{2,80})\.istbooking\.com$/)?.[1]; return sub && !/^(www|images?|static|cdn|admin|panel|api)$/.test(sub) ? { engine: 'istbooking', code: sub } : null; } catch { return null; }
}
const text = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&#x27;/g, "'").replace(/\s+/g, ' ').trim();
const CURRENCY = { 1: 'TRY', 2: 'GBP', 3: 'EUR', 4: 'USD' }; const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
// "Wednesday, 10 March 2027"
const isoDate = (s) => { const m = text(s).match(/(\d{1,2}) ([A-Za-z]+) (\d{4})/); const at = m ? MONTHS.indexOf(m[2].toLowerCase()) + 1 : 0; return at ? `${m[3]}-${String(at).padStart(2, '0')}-${m[1].padStart(2, '0')}` : null; };
const money = (s) => { const m = text(s).match(/\d[\d.,]*/)?.[0]; return m ? Number(m.replace(/[.,](?=\d{3}(\D|$))/g, '').replace(',', '.')) : NaN; };

// null while the rooms are still loading
export function roomsOn(html, { checkIn, nights, adults }) {
    const parts = String(html).split(/<div class="od-oda"/); if (parts.length < 2) return null;
    const id = (name) => html.match(new RegExp(`var ${name}\\s*=\\s*"?(\\d+)`))?.[1]; const currency = id('_AramaDovizId') === id('_SirketDovizId') ? CURRENCY[id('_SirketDovizId')] || null : null;
    const rows = []; let listed = 0;
    for (const part of parts.slice(1)) {
        const roomName = text(part.match(/<h4[^>]*class="od-ad"[^>]*>([\s\S]*?)<\/h4>/)?.[1]) || null;
        for (const b of part.split(/<div class="row od-fiyat"/).slice(1)) {
            if (!b.includes('od-tutar')) continue; // "No rooms available"
            listed++; const days = [...b.matchAll(/<tr>\s*<td[^>]*>([\s\S]*?)<\/td>\s*<td[^>]*>\s*<span>([\s\S]*?)<\/span>/g)].map((m) => ({ date: isoDate(m[1]), amount: money(m[2]) }));
            const total = money(b.match(/class="od-tutar"[^>]*>([\s\S]*?)<\/span>/)?.[1]); const who = text([...b.matchAll(/class="od-adet"[^>]*>([\s\S]*?)<\/span>/g)].map((m) => m[1]).join(' '));
            if (!(total > 0) || days.length !== nights || days[0].date !== checkIn || Math.abs(days.reduce((n, d) => n + d.amount, 0) - total) > 0.02 * nights + 0.01 || !new RegExp(`\\b1 Room ${adults} Adult`, 'i').test(who)) continue;
            const ratePlan = text(b.match(/<h4[^>]*>([\s\S]*?)<\/h4>/)?.[1]) || null; const meal = text(b.match(/<h5[^>]*>([\s\S]*?)<\/h5>/)?.[1]);
            rows.push({ roomName, ratePlan, memberRate: /\bmembers?\b|loyalty/i.test(ratePlan || ''), priceCondition: priceCondition(ratePlan), priceTotalInclTax: null, priceBeforeTax: null, taxesAndFees: null, priceTaxNotStated: total,
                refundable: /non[- ]*refundable/i.test(ratePlan || '') ? false : null, mealPlan: /breakfast/i.test(meal) ? 'breakfast' : /half[- ]board/i.test(meal) ? 'half board' : /all[- ]inclusive/i.test(meal) ? 'all inclusive' : null, roomsLeft: null });
        }
    }
    return { rows, currency, listed, name: text(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1]) || null };
}
export async function fetchRates(target, stay, { browser }) {
    const { checkIn, nights, adults, childrenAges = [] } = stay; const [y, m, d] = checkIn.split('-').map(Number);
    const bookingUrl = `https://${target.code}.istbooking.com/en-US?sr=1&ng=${nights}&ro=1&ad=${adults}&c1=0&c2=0&ci=${d}.${m}.${y}`;
    const none = (status, name = null) => ({ status, hotelName: name, rows: [], bookingUrl });
    if (childrenAges.length) return none('children_not_supported');
    const { status, shown } = await browser.read(bookingUrl, { wants: { search: (u, m) => m === 'POST' && /\/Home\/OdaAra$/.test(u) },
        shown: (html, answers) => roomsOn(html, stay) || (typeof answers.search?.data?.Html === 'string' && !answers.search.data.Html.includes('od-oda') ? { rows: [], listed: 0, name: null } : null) }); // searched, and no room is free
    if (status === 404) return none('engine_not_found');
    if (!shown?.rows.length || !shown.currency) return none(shown && !shown.listed ? 'no_availability' : 'unparseable', shown?.name);
    return { ...none('ok', shown.name), rows: shown.rows, currency: shown.currency };
}
