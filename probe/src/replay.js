// Plain-HTTP replay of endpoints found by `discover`. Classifies each call: priced | no_avail | blocked | unparseable | error.
const SX = 'https://be.synxis.com/gw/product/v1/getProductAvailability';
const GQL = 'https://direct-book.com/api/graphql';
const H = { settings: '619c052cbeda4eb294b40ca27f1e92f88d59ea20ebab13f0bafed6a85305abc7', quoteSets: '88ebdccd2e646afb33792cca97a0a565ece454e6a98da899adf189a92bb12064' };
const gq = (op, vars) => `${GQL}?operationName=${op}&variables=${encodeURIComponent(JSON.stringify(vars))}&extensions=${encodeURIComponent(JSON.stringify({ persistedQuery: { version: 1, sha256Hash: H[op] } }))}`;

export async function replayOne(t, stay, req) {
    const { ci, co, adults, children } = stay;
    if (t.engine === 'synxis') {
        const body = { Paging: { Size: 200 }, ProductAvailabilityQuery: { OnlyCheckRequested: false, AdditionalSortType: 'RequestedPrivateThenRequestedPublicThenPublicRates', ReturnFullContentDetails: true,
            Chain: { Id: String(t.chain) }, Hotel: { Id: String(t.hotel) }, AccessCode: {}, Currency: { currencyCode: 'USD' }, ChannelList: { PrimaryChannel: { Code: 'WEB' }, SecondaryChannel: { Code: 'GC' } }, LoyaltyList: [], NumRooms: 1,
            ProductSortingType: 'RoomsThenRates', RoomStay: { EndDate: co, StartDate: ci, GuestCount: [{ AgeQualifyingCode: 'Adult', NumGuests: adults }, { AgeQualifyingCode: 'Child', NumGuests: children.length, Ages: children }], RateFilterList: [] } },
            UserDetails: { Preferences: { Language: { code: 'en-US' }, ResponseOptions: 'IncludeMealPlan' } }, Version: 1 };
        const host = t.host || 'be.synxis.com';
        const r = await req(`https://${host}/gw/product/v1/getProductAvailability`, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json; charset=UTF-8', context: 'BE', 'x-business-context': 'BE', activityid: Math.random().toString(36).slice(2, 14), origin: `https://${host}`, referer: `https://${host}/?hotel=${t.hotel}&chain=${t.chain}` } });
        if (!r.data) return { r, cls: r.blocked ? 'blocked' : 'unparseable' };
        const d = r.data.ProductAvailabilityDetail || {};
        const prices = d.Prices || [];
        const amounts = (r.text.match(/"AmountPayableNow"\s*:\s*([\d.]+)|"Amount"\s*:\s*([\d.]+)/g) || []).slice(0, 3);
        return { r, cls: prices.length ? 'priced' : (d.ProductResult === 'Failure' || d.LeastRestrictiveFailure ? 'no_avail' : 'unparseable'), n: prices.length, sample: amounts };
    }
    if (t.engine === 'cloudbeds') {
        if (!t.pid) {
            const p = await req(`https://hotels.cloudbeds.com/en/reservation/${t.code}`);
            if (p.blocked || p.status >= 400) return { r: p, cls: p.blocked ? 'blocked' : 'error' };
            const m = p.text.match(/widget_property["'\s]*[:=]\s*["']?(\d+)|"property_id"\s*:\s*"?(\d+)|cloudbeds\.com\/uploads\/(\d+)\//);
            t.pid = m ? m.slice(1).find(Boolean) : null;
            if (!t.pid) return { r: p, cls: 'unparseable', note: 'no property id in page' };
        }
        const r = await req('https://hotels.cloudbeds.com/booking/rooms', { method: 'POST', body: new URLSearchParams({ checkin: ci, checkout: co, currency_code: 'USD', widget_property: t.pid, lang: 'en', adults: String(adults), kids: String(children.length) }).toString(),
            headers: { 'content-type': 'application/x-www-form-urlencoded; charset=UTF-8', 'x-requested-with': 'XMLHttpRequest', origin: 'https://hotels.cloudbeds.com', referer: `https://hotels.cloudbeds.com/en/reservation/${t.code}` } });
        if (!r.data) return { r, cls: r.blocked ? 'blocked' : 'unparseable' };
        const rt = r.data.room_types || [];
        return { r, cls: rt.length ? 'priced' : ('room_types' in r.data ? 'no_avail' : 'unparseable'), n: rt.length, sample: rt.slice(0, 3).map((x) => x.rate_basic) };
    }
    if (t.engine === 'siteminder') {
        if (!t.pid) {
            const s = await req(gq('settings', { channelCode: t.code }), { headers: { accept: '*/*', 'content-type': 'application/json', origin: 'https://direct-book.com', referer: `https://direct-book.com/properties/${t.code}` } });
            t.pid = s.data?.data?.settings?.uuid;
            if (!t.pid) return { r: s, cls: s.blocked ? 'blocked' : 'unparseable', note: 'no property uuid' };
        }
        const r = await req(gq('quoteSets', { propertyId: Number(t.pid), promocode: '', checkInDate: ci, checkOutDate: co, adults, children: children.length, infants: 0, currencyFrom: 'USD', currencyTo: 'USD', showMemberDiscount: false }), { headers: { accept: '*/*', 'content-type': 'application/json', origin: 'https://direct-book.com', referer: `https://direct-book.com/properties/${t.code}` } });
        if (!r.data) return { r, cls: r.blocked ? 'blocked' : 'unparseable' };
        const qs = r.data?.data?.quoteSets;
        if (!Array.isArray(qs)) return { r, cls: 'unparseable', note: JSON.stringify(r.data.errors || '').slice(0, 200) };
        const priced = qs.filter((q) => q.price?.amount > 0);
        return { r, cls: priced.length ? 'priced' : 'no_avail', n: priced.length, sample: priced.slice(0, 3).map((q) => q.price.amountStr) };
    }
    return { r: null, cls: 'error', note: 'unknown engine' };
}
