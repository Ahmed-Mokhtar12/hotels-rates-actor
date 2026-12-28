// The room lists on a Google hotel page: what each seller, the hotel itself included, asks for every room.
// One block: "<seller> | [Official Site] | [notes] | $a | $b | $c | Visit site | [notes] | <room> | [facts] | $a | $b | $c | Visit site | ... | Visit site for more options"
const MONEY = /^[^\d\s]{0,4}\s?\d[\d,.]*$/;
const isMoney = (x) => MONEY.test(x || '');
const money = (x) => Number(String(x).replace(/,/g, '').match(/\d+(?:\.\d+)?/)[0]);
const copy = (s) => Buffer.from(s).toString(); // a slice would keep the whole page in memory

const BUTTON = /^(Visit site|Get price)$/;
const END = /^(Visit site for more options|Fewer room rates|\d+ more room rates?)$/;
const SITE_NAME = /^[\w-]+(\.[\w-]+)*\.(com|net|org|travel|co|co\.uk|[a-z]{2})$/i;
const NOTE = /free enrollment|^Get rewards$|guarantee|^Save (up to )?\d|^Join |^Earn |^Lower this price|^Unlock /i;
// Facts Google writes under a room name, joined by "·"
const FACT = /^(\d+ (king|queen|double|single|twin|full|sofa|bunk|futon|large|small|extra-large)? ?beds?|\d+ guests?|Free cancellation( until .+)?|(free )?breakfast|Suite|Balcony|Kitchen(ette)?|\d+ bedrooms?)$/i;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
// Rates that need a card, a membership or a contract. The room list has no mark for them, only the name tells.
const MEMBER_NAME = /\bmembers?\b/i;
const CONDITION_NAME = /\b(AAA|AARP|senior|military|government|corporate|employee|resident|residents)\b/i;

// The hotel's own words in the room name. Where they contradict Google's fact, nobody knows: say nothing.
const NO_REFUND = /non[- ]?refund|no refund|advance purchase|advance saver|prepaid/i;
const WITH_BREAKFAST = /\bbed (&|and|\+) breakfast\b|\b(with|free|incl\w*|plus)\b[^,]{0,14}\bbreakfast\b|\bbreakfast (is )?incl|\bhalf[- ]?board\b|\bfull[- ]?board\b|\ball[- ]inclusive\b/i;
const NO_BREAKFAST = /\broom only\b|\b(no|without) breakfast\b/i;

const factsOf = (text) => text.split('·').map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
const isFacts = (text) => { const all = factsOf(text || ''); return all.length > 0 && all.every((x) => FACT.test(x)); };

// "Free cancellation until Feb 5" has no year: it is the last such day before the arrival
function cancelBy(text, checkIn) {
    const m = String(text).match(/until ([A-Za-z]{3})[a-z]* (\d{1,2})/); const month = m ? MONTHS.indexOf(m[1].toLowerCase()) : -1;
    if (month < 0 || !checkIn) return null;
    const on = (year) => `${year}-${String(month + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}`;
    const year = Number(checkIn.slice(0, 4));
    return on(year) <= checkIn ? on(year) : on(year - 1);
}

function price(p) {
    if (p.length !== 3 && p.length !== 4) return null;
    const [base, night, stay] = [p[0], p[p.length - 2], p[p.length - 1]].map(money);
    return base <= night && stay >= night * 0.95 ? { nightlyBase: base, nightlyInclTax: night, stayTotalInclTax: stay } : null; // figures that contradict each other: skip
}

function roomOf(words, figures, checkIn) {
    const shown = price(figures); if (!shown || !words.length) return null;
    const last = words[words.length - 1];
    const facts = words.length > 1 && isFacts(last) ? factsOf(last) : [];
    const name = facts.length ? words[words.length - 2] : last;
    const find = (re) => facts.find((x) => re.test(x));
    const until = find(/^Free cancellation/i); const cancel = until && !NO_REFUND.test(name) ? until : null;
    const meal = !!find(/breakfast/i) || WITH_BREAKFAST.test(name);
    return {
        name: copy(name.replace(/\s+/g, ' ')).slice(0, 300), bed: copy(find(/beds?$/i) || '') || null, guests: Number(find(/guests?$/i)?.match(/\d+/)[0]) || null,
        breakfast: meal && !NO_BREAKFAST.test(name) ? true : null, termsUnclear: (!!until && !cancel) || (meal && NO_BREAKFAST.test(name)), freeCancellation: cancel ? true : null, freeCancellationUntil: cancelBy(cancel, checkIn),
        ...shown, condition: MEMBER_NAME.test(name) ? 'member' : CONDITION_NAME.test(name) ? 'condition_unknown' : 'public',
    };
}

// Room lists by seller: Map(seller -> { provider, official, rooms }). Google repeats the lists for other screen sizes: the longest copy is read, once.
// A list ends at the first thing that does not look like a room, so a room of one seller is never given to another.
export function roomLists(tk, checkIn) {
    const lists = new Map();
    let block = null; let sellerNext = false; let words = []; let figures = [];
    const close = () => {
        if (block && block.rooms.length > (lists.get(block.provider)?.rooms.length || 0)) lists.set(block.provider, block);
        block = null; sellerNext = false; words = []; figures = [];
    };
    for (const t of tk) {
        if (t === 'Featured options' || END.test(t)) { close(); sellerNext = true; continue; }
        if (t === 'All options') { close(); continue; }
        if (!block && !sellerNext) continue;
        if (isMoney(t)) { figures.push(t); continue; }
        if (!BUTTON.test(t)) { if (figures.length) close(); else words.push(t); continue; }
        const official = /^Official Site$/i.test(words[1] || '');
        if (sellerNext || official || SITE_NAME.test(words[0] || '')) { // the seller's own line
            const name = words[0]; close();
            if (name) block = { provider: copy(name), official, rooms: [] };
            continue;
        }
        const first = !block.rooms.length; const own = first ? words.filter((w) => !NOTE.test(w)) : words;
        const wellFormed = own.length === 1 || (own.length === 2 && isFacts(own[1]));
        const room = wellFormed || (first && own.length) ? roomOf(own, figures, checkIn) : null;
        if (room) block.rooms.push(room); else if (!wellFormed) close();
        words = []; figures = [];
    }
    close();
    return lists;
}
