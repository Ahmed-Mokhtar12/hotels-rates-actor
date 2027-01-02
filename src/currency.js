// Proves the currency of an amount on a hotel's own booking page that does not name it. Google shows the same room and rate of the same stay in a known currency:
// only one of the few currencies the hotel can use makes both amounts equal at the day's exchange rate. Google's amount is a ruler here, never a price in the results.

const OF = { AED: 'ae', SAR: 'sa', QAR: 'qa', KWD: 'kw', BHD: 'bh', OMR: 'om', EGP: 'eg', JOD: 'jo', LBP: 'lb', MAD: 'ma', TND: 'tn', TRY: 'tr', ILS: 'il', GBP: 'gb', CHF: 'ch li', SEK: 'se', NOK: 'no', DKK: 'dk', ISK: 'is', PLN: 'pl', CZK: 'cz', HUF: 'hu', RON: 'ro', RSD: 'rs', ALL: 'al', GEL: 'ge', AMD: 'am', AZN: 'az', KZT: 'kz',
    CAD: 'ca', MXN: 'mx', BRL: 'br', ARS: 'ar', CLP: 'cl', COP: 'co', PEN: 'pe', CRC: 'cr', DOP: 'do', JMD: 'jm', THB: 'th', VND: 'vn', IDR: 'id', MYR: 'my', SGD: 'sg', PHP: 'ph', INR: 'in', LKR: 'lk', NPR: 'np', MVR: 'mv', PKR: 'pk', BDT: 'bd', JPY: 'jp', KRW: 'kr', CNY: 'cn', HKD: 'hk', MOP: 'mo', TWD: 'tw', AUD: 'au', NZD: 'nz', FJD: 'fj', ZAR: 'za', KES: 'ke', TZS: 'tz', NGN: 'ng', GHS: 'gh', MUR: 'mu' };
const CURRENCY = Object.fromEntries(Object.entries(OF).flatMap(([cur, cc]) => cc.split(' ').map((c) => [c, cur])));
// Country code -> its currency. null for the euro and the dollar countries: those are never the surprise
export const currencyOf = (country) => CURRENCY[country] || null;

// own: { after, before } the hotel's amounts for the stay. clue: { total, base, currency, country } Google's amounts with and before tax, and the hotel's country code.
// Returns { currency, inclTax } or null. A difference of 1% is allowed, because the day's rate and Google's whole numbers are not exact.
export async function proveCurrency(own, clue, fxRate) {
    const local = CURRENCY[clue.country]; const fits = [];
    for (const cur of new Set([local, 'USD', 'EUR', 'GBP'].filter(Boolean))) {
        const rate = cur === clue.currency ? 1 : (await fxRate(clue.currency, cur).catch(() => null))?.rate; if (!(rate > 0)) continue;
        const near = (a, b) => a > 0 && b > 0 && Math.abs(a / (b * rate) - 1) <= 0.01 + 0.5 / b;
        if (near(own.after, clue.total)) fits.push({ currency: cur, inclTax: true });
        else if (own.after === own.before && near(own.after, clue.base)) fits.push({ currency: cur, inclTax: false });
    }
    return fits.length === 1 ? fits[0] : null;
}
