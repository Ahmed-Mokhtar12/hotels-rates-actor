// Big hotel chains: brand → parent chain table, Google list parsing, classification.
// Brand prices come from Google Hotels "Official Site" offers (the chain's own brand.com price). No chain sites are hit.

// q: brand search phrases (used as `${q} ${city}`), re: brand regex on hotel name.
export const CHAINS = [
    { id: 'marriott', name: 'Marriott International', q: ['Marriott', 'JW Marriott', 'Ritz-Carlton', 'St. Regis', 'W Hotel', 'Westin', 'Sheraton', 'Le Meridien', 'EDITION hotel', 'Courtyard by Marriott', 'Four Points by Sheraton', 'Aloft', 'Renaissance hotel', 'Luxury Collection hotel', 'Autograph Collection', 'Element by Westin', 'Residence Inn', 'Moxy', 'Bulgari hotel', 'Fairfield by Marriott', 'Delta Hotels', 'Tribute Portfolio', 'SpringHill Suites', 'TownePlace Suites', 'AC Hotel by Marriott', 'citizenM'],
        re: /marriott|ritz-?carlton|st\.? regis|\bw (hotel|dubai|abu dhabi|doha|riyadh|london|muscat)|^w |westin|sheraton|m[eé]ridien|\bjw\b|edition|courtyard|four points|aloft|renaissance|bulgari|luxury collection|autograph collection|element |residence inn|fairfield|moxy|delta hotels|protea|tribute portfolio|gaylord|al maha|design hotels|citizenm/i },
    { id: 'hilton', name: 'Hilton', q: ['Hilton', 'Conrad', 'Waldorf Astoria', 'DoubleTree by Hilton', 'Hilton Garden Inn', 'Hampton by Hilton', 'Curio Collection', 'Canopy by Hilton', 'LXR hotel', 'Tapestry Collection', 'Embassy Suites', 'Homewood Suites', 'Home2 Suites', 'Tru by Hilton', 'Spark by Hilton', 'Hilton Grand Vacations', 'Motto by Hilton'],
        re: /hilton|conrad|waldorf|doubletree|hampton|embassy suites|curio collection|canopy by|\blxr\b|tapestry collection|homewood|home2|tempo by|motto by|signia/i },
    { id: 'ihg', name: 'IHG Hotels & Resorts', q: ['InterContinental', 'Crowne Plaza', 'Holiday Inn', 'Holiday Inn Express', 'Hotel Indigo', 'Kimpton', 'voco', 'Staybridge Suites', 'Six Senses', 'Regent hotel', 'Vignette Collection', 'EVEN Hotel', 'Candlewood Suites', 'avid hotel', 'Garner hotel', 'Atwell Suites'],
        re: /intercontinental|crowne plaza|holiday inn|hotel indigo|kimpton|staybridge|\bvoco\b|six senses|regent |vignette collection|hualuxe|even hotel|candlewood|avid hotel|atwell|garner/i },
    { id: 'hyatt', name: 'Hyatt', q: ['Hyatt', 'Park Hyatt', 'Grand Hyatt', 'Hyatt Regency', 'Andaz', 'Hyatt Place', 'Hyatt Centric', 'Alila', 'Thompson hotel', 'Hyatt House', 'Unbound Collection by Hyatt', 'Destination by Hyatt', 'JdV by Hyatt'],
        re: /hyatt|andaz|alila|thompson |caption by|zoetry|dreams |secrets |\bjdv\b/i },
    { id: 'accor', name: 'Accor', q: ['Sofitel', 'Novotel', 'ibis', 'Pullman', 'Mercure', 'Fairmont', 'Raffles', 'Swissotel', 'Movenpick', 'MGallery', 'Adagio', 'Rixos', 'SO/ hotel', 'Banyan Tree', 'Mondrian', 'SLS hotel', '25hours', 'Mama Shelter', 'TRIBE hotel', 'Grand Mercure', 'Delano', 'The Hoxton'],
        re: /sofitel|novotel|\bibis\b|pullman|mercure|fairmont|raffles|swiss[oô]tel|m[oö]venpick|mgallery|adagio|rixos|\bso\/|mama shelter|25hours|\btribe\b|mantis|\bsls\b|delano|mondrian|orient express|peppers|jo&joe|greet|faena|banyan tree|angsana|garrya|the hoxton/i },
    { id: 'jumeirah', name: 'Jumeirah', q: ['Jumeirah', 'Burj Al Arab Jumeirah', 'Madinat Jumeirah', 'Jumeirah Emirates Towers', 'Jumeirah Zabeel Saray', 'Jumeirah Creekside', 'Jumeirah Beach Hotel', 'Jumeirah Al Naseem'], re: /^jumeirah |burj al arab|madinat jumeirah|dar al masyaf|^al qasr|mina a'?salam/i },
    { id: 'rotana', name: 'Rotana', q: ['Rotana', 'Centro by Rotana', 'Arjaan by Rotana', 'Edge by Rotana'], re: /rotana|\bcentro\b|arjaan/i },
    { id: 'fourseasons', name: 'Four Seasons', q: ['Four Seasons', 'Four Seasons hotel', 'Four Seasons resort'], re: /four seasons/i },
    { id: 'wyndham', name: 'Wyndham', q: ['Wyndham', 'Ramada', 'Days Inn', 'TRYP by Wyndham', 'La Quinta', 'Super 8', 'Dazzler', 'Registry Collection', 'Travelodge by Wyndham', 'Howard Johnson', 'Microtel', 'Wingate by Wyndham', 'Baymont', 'Hawthorn Suites', 'Wyndham Garden', 'Trademark Collection'],
        re: /wyndham|ramada|days inn|super 8|la quinta|\btryp\b|dazzler|registry collection|baymont|microtel|howard johnson|wingate|hawthorn|travelodge by wyndham/i },
    { id: 'radisson', name: 'Radisson Hotel Group', q: ['Radisson', 'Radisson Blu', 'Radisson Collection', 'Park Inn by Radisson', "art'otel", 'Country Inn & Suites', 'Radisson RED', 'Radisson Individuals'], re: /radisson|park inn|country inn|art'?otel|prize by radisson/i },
    { id: 'minor', name: 'Minor Hotels', q: ['Anantara', 'Avani', 'NH Collection', 'NH Hotel', 'Tivoli hotel', 'nhow'], re: /anantara|avani|\bnh (hotel|collection)|^nh |tivoli|\bnhow\b|oaks hotel|elewana/i },
    { id: 'kempinski', name: 'Kempinski', q: ['Kempinski', 'Kempinski hotel'], re: /kempinski/i },
    { id: 'shangrila', name: 'Shangri-La Group', q: ['Shangri-La', 'Kerry Hotel', 'Traders Hotel', 'JEN by Shangri-La'], re: /shangri-?la|kerry hotel|traders hotel|jen by/i },
    { id: 'millennium', name: 'Millennium Hotels', q: ['Millennium hotel', 'Grand Millennium', 'Copthorne', 'M Social'], re: /millennium|copthorne|m social|leng'?s/i },
    { id: 'mandarin', name: 'Mandarin Oriental', q: ['Mandarin Oriental', 'Mandarin Oriental hotel'], re: /mandarin oriental/i },
    { id: 'rosewood', name: 'Rosewood Hotel Group', q: ['Rosewood', 'Rosewood hotel', 'KHOS hotel'], re: /rosewood|\bkhos\b/i },
    { id: 'emaar', name: 'Emaar Hospitality', q: ['Address Hotel', 'Vida Hotel', 'Rove Hotel', 'Palace Downtown', 'Armani Hotel', 'Rove Downtown', 'Rove City Centre', 'Rove City Walk', 'Rove Trade Centre', 'Rove Healthcare City', 'Rove Dubai Marina', 'Rove La Mer Beach', 'Rove At The Park'], re: /^address |\baddress (downtown|boulevard|sky view|dubai|beach|creek|montgomerie|grand|fountain|residences)|vida (downtown|emirates|creek|dubai|marina|umm)|^rove |palace downtown|armani hotel/i },
    { id: 'melia', name: 'Meliá Hotels', q: ['Melia', 'ME by Melia', 'INNSiDE by Melia', 'Gran Melia', 'Paradisus'], re: /meli[aá]|\bme (dubai|london|by)|innside|paradisus/i },
    { id: 'bestwestern', name: 'Best Western Hotels', q: ['Best Western', 'Best Western Plus', 'Best Western Premier', 'Sure Hotel', 'Aiden by Best Western', 'WorldHotels'], re: /best western|\baiden\b|sure hotel|worldhotels/i },
    { id: 'choice', name: 'Choice Hotels', q: ['Comfort Inn', 'Quality Inn', 'Clarion', 'Cambria', 'Ascend Hotel Collection', 'Sleep Inn', 'MainStay Suites', 'Econo Lodge', 'Comfort Suites', 'Rodeway Inn', 'WoodSpring Suites', 'Suburban Studios'], re: /comfort (inn|suites|hotel)|quality (inn|suites|hotel)|clarion|cambria|ascend|sleep inn|econo ?lodge|mainstay|suburban studios|rodeway inn|woodspring/i },
    { id: 'ihcl', name: 'IHCL (Taj)', q: ['Taj hotel', 'Vivanta', 'SeleQtions', 'Ginger hotel'], re: /\btaj\b|vivanta|seleqtions|ginger /i },
    { id: 'kerzner', name: 'Kerzner (Atlantis, One&Only)', q: ['Atlantis', 'One&Only', 'SIRO'], re: /atlantis|one ?& ?only|\bsiro\b/i },
    { id: 'langham', name: 'Langham Hospitality', q: ['The Langham', 'Langham', 'Cordis hotel'], re: /langham|cordis/i },
    { id: 'dusit', name: 'Dusit', q: ['Dusit Thani', 'Dusit D2', 'Dusit Princess'], re: /dusit/i },
    { id: 'oberoi', name: 'Oberoi', q: ['The Oberoi', 'Oberoi', 'Trident hotel'], re: /oberoi|trident (hotel|hyderabad|mumbai|bhubaneswar|agra|udaipur|cochin|chennai|gurgaon|jaipur)/i },
    { id: 'aman', name: 'Aman', q: ['Aman', 'Aman resort', 'Janu hotel'], re: /^aman|\baman (new york|tokyo|venice|kyoto|resort)|amangiri|amanpuri|janu /i },
    { id: 'peninsula', name: 'Peninsula Hotels', q: ['The Peninsula', 'Peninsula hotel'], re: /the peninsula|peninsula (london|paris|hong kong|tokyo|new york|beverly|chicago|shanghai|beijing|bangkok|manila|istanbul)/i },
    { id: 'barcelo', name: 'Barceló', q: ['Barcelo', 'Occidental hotel', 'Royal Hideaway'], re: /barcel[oó](?!n)|occidental |royal hideaway|allegro /i },
    // Groups added on 28 Dec 2026. They come last: a name that fits one of the chains above stays there.
    { id: 'premierinn', name: "Premier Inn", q: ['Premier Inn'], re: /premier inn/i },
    { id: 'louvre', name: "Louvre Hotels (Golden Tulip, Campanile, Kyriad)", q: ['Golden Tulip', 'Royal Tulip', 'Tulip Inn', 'Campanile hotel', 'Kyriad', 'Premiere Classe hotel'], re: /golden tulip|royal tulip|\btulip inn|campanile|\bkyriad\b|premi[eè]re classe/i },
    { id: 'ascott', unlisted: true, name: "Ascott (Citadines, Oakwood, lyf)", q: ['Citadines', 'Ascott', 'Oakwood hotel', 'lyf hotel'], re: /\bascott\b|citadines|\blyf\b|oakwood (hotel|premier|suites|residence|studios|apartments)/i },
    { id: 'ja', name: "JA Resorts & Hotels", q: ['JA Resorts', 'JA The Resort', 'JA Beach Hotel'], re: /^ja (beach|palm|lake|hatta|ocean|the resort|manafaru|enchanted|oasis)/i },
    { id: 'five', name: "FIVE Hotels", q: ['FIVE hotel', 'FIVE Palm Jumeirah', 'FIVE Jumeirah Village', 'FIVE LUXE', 'FIVE Zurich'], re: /^five (palm|jumeirah|luxe|zurich)/i },
    { id: 'citymax', name: "Citymax Hotels", q: ['Citymax'], re: /citymax(?! studio)/i },
    { id: 'central', name: "Central Hotels (Dubai)", q: ['Central Hotels Dubai', 'Royal Central Hotel', 'Canal Central Hotel', 'First Central Hotel', 'C Central Resort'], re: /^(royal|c|canal|first) central\b/i },
    { id: 'time', name: "TIME Hotels", q: ['TIME Hotels', 'TIME Oak Hotel', 'TIME Grand Plaza Hotel', 'TIME Asma Hotel'], re: /^time (oak|grand|asma|onyx|royal|express|dunes|crystal|topaz|ruby|opal|moonstone|coral)/i },
    { id: 'boudl', unlisted: true, name: "Boudl (Narcissus, Braira)", q: ['Boudl', 'Braira hotel', 'Narcissus hotel'], re: /\bboudl\b|\bbraira\b|narcissus/i },
    { id: 'nobu', name: "Nobu Hotels", q: ['Nobu Hotel'], re: /nobu hotel/i },
    { id: 'motelone', name: "Motel One", q: ['Motel One'], re: /motel one/i },
    { id: 'travelodge', name: "Travelodge (UK)", q: ['Travelodge'], re: /travelodge/i },
    { id: 'leonardo', name: "Leonardo Hotels", q: ['Leonardo Hotel', 'NYX Hotel'], re: /^leonardo |\bnyx hotel/i },
    { id: 'dalata', name: "Dalata (Clayton, Maldron)", q: ['Clayton Hotels', 'Maldron Hotels', 'Clayton Hotel', 'Maldron Hotel'], re: /^(clayton|maldron) hotel/i },
    { id: 'steigenberger', name: "H World International (Steigenberger, IntercityHotel)", q: ['Steigenberger', 'IntercityHotel'], re: /steigenberger|intercityhotel/i },
    { id: 'scandic', name: "Scandic", q: ['Scandic hotel'], re: /^scandic\b|\bby scandic/i },
    { id: 'riu', name: "RIU", q: ['Riu hotel', 'Riu Plaza'], re: /\briu\b/i },
    { id: 'iberostar', name: "Iberostar", q: ['Iberostar'], re: /iberostar/i },
    { id: 'panpacific', name: "Pan Pacific Hotels", q: ['Pan Pacific', 'PARKROYAL'], re: /pan pacific|parkroyal/i },
    { id: 'okura', name: "Okura Nikko", q: ['Hotel Okura', 'Hotel Nikko'], re: /hotel okura|the okura|hotel nikko|okura prestige|hotel jal city/i },
    { id: 'mgm', name: "MGM Resorts", q: ['MGM Resorts', 'Bellagio', 'MGM Grand', 'ARIA Resort', 'Borgata'], re: /^(the )?(bellagio|aria resort|mgm grand|vdara|park mgm|mandalay bay|excalibur|luxor|new york-new york|signature at mgm|nomad las vegas|borgata)/i },
    { id: 'caesars', name: "Caesars Entertainment", q: ['Caesars Palace', 'Harrahs hotel', 'The LINQ Hotel', 'Horseshoe hotel', 'The Cromwell hotel'], re: /caesars (palace|atlantic)|harrah'?s|flamingo las vegas|paris las vegas|planet hollywood|the linq|the cromwell|horseshoe (las vegas|hotel)/i },
    { id: 'omni', name: "Omni Hotels", q: ['Omni hotel'], re: /^omni |the omni /i },
    { id: 'loews', name: "Loews Hotels", q: ['Loews hotel'], re: /^loews /i },
    { id: 'sonesta', name: "Sonesta", q: ['Sonesta', 'Red Lion Inn'], re: /sonesta|red lion (inn|hotel)/i },
    { id: 'extendedstay', name: "Extended Stay America", q: ['Extended Stay America', 'Extended Stay America Suites'], re: /extended stay america/i },
    { id: 'motel6', name: "Motel 6", q: ['Motel 6', 'Studio 6'], re: /\bmotel 6\b|\bstudio 6\b/i },
    { id: 'redroof', name: "Red Roof", q: ['Red Roof Inn'], re: /red roof/i },
    { id: 'drury', name: "Drury Hotels", q: ['Drury Inn'], re: /\bdrury (inn|plaza)/i },
    { id: 'toyoko', name: "Toyoko INN", q: ['Toyoko Inn'], re: /toyoko inn/i },
    { id: 'apa', unlisted: true, name: "APA Hotels", q: ['APA Hotel'], re: /^apa (hotel|villa)/i },
];

// Unlisted: these hotels almost never have a price of their own on Google (1 of 84 in live runs), so the group is not offered. The name still tells brands apart.
const LISTED = CHAINS.filter((c) => !c.unlisted);
export const CHAIN_IDS = LISTED.map((c) => c.id);
const byId = new Map(CHAINS.map((c) => [c.id, c]));
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

export function resolveChains(list) {
    const want = (list || []).map((x) => String(x).trim()).filter(Boolean);
    if (!want.length || want.some((x) => /^all$/i.test(x))) return LISTED;
    const out = [];
    for (const w of want) {
        const n = norm(w);
        const c = byId.get(w.toLowerCase()) || CHAINS.find((x) => norm(x.name) === n || norm(x.name).startsWith(n) || x.q.some((b) => norm(b) === n));
        if (c?.unlisted) throw new Error(`"${w}" is not offered as a chain: Google shows no price of their own for these hotels. Put the hotels in "hotels" to get the booking sites' prices.`);
        if (c && !out.includes(c)) out.push(c);
        else if (!c) throw new Error(`Unknown chain "${w}". Use one of: ${CHAIN_IDS.join(', ')} or "all".`);
    }
    return out;
}

// Which chain a hotel name belongs to (first match in table order; Marriott/Hilton etc. before generic words).
export function chainOf(name) {
    if (!name) return null;
    for (const c of CHAINS) if (c.re.test(name)) return c.id;
    return null;
}

const decode = (s) => s.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));

const own = (s) => JSON.parse(JSON.stringify(s));

// Hotels on a Google Hotels list page: [{key, name}] in page order.
export function listFromSearch(html) {
    const out = []; const seen = new Set();
    const re = /\/travel\/hotels\/entity\/([A-Za-z0-9_-]{10,})/g; let m;
    while ((m = re.exec(html))) {
        const key = m[1]; if (seen.has(key)) continue;
        const seg = html.slice(Math.max(0, m.index - 1500), m.index);
        const labels = [...seg.matchAll(/aria-label="([^"]{3,120})"/g)].map((x) => decode(x[1]));
        const lab = labels.filter((x) => !/^(Prices|Reviews|Photos|Overview|About|Location|Save|Share|More options|Toggle|Close|Back|Previous|Next|Clear|Sort|Filter|Map)\b/i.test(x));
        const name = lab.length ? lab[lab.length - 1].replace(/^Open (.+) in a new tab\.$/, '$1') : null;
        if (!name) continue;
        seen.add(key); out.push({ key: own(key), name: own(name) }); // copy: sliced strings would keep the whole page in memory
    }
    return out;
}

// Search phrases for a chain in a location; main brand first.
export function chainQueries(chain, location, maxBrands = 25) {
    return [`${chain.q[0]} hotels in ${location}`, ...chain.q.slice(0, maxBrands).map((b) => `${b} ${location}`)];
}
