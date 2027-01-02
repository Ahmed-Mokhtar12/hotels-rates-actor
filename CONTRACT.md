# Contract (v1, updated 28 Dec 2026)
Rules: plain HTTP first (src/http.js). Sites that only answer a browser: an ordinary Chrome, 2 pages at a time (3 from 2048 MB), no proxy (src/browser.js, 29 Dec 2026). Google over the Apify DATACENTER proxy. No stealth / TLS impersonation / CAPTCHA / residential / logins.
Blocked (401/403/405/429/430, WAF page) = BlockedError → `error` row, never loop. 503 = 1 retry after 2s.
Engine requests reuse only the headers the engine's own public booking page sends (approved by Ahmed 15 Dec).

## Engine module `src/engines/<id>.js`
```js
export const id;                         // 'cloudbeds' | 'siteminder' | ...; `site` = name shown as the price's source; `oneSite` = a refusal counts for every hotel of the run
export function parseTarget(url)         // -> { engine, code, url } | null
export async function fetchRates(target, stay, { http, httpDirect, browser, currency })
//  stay = { checkIn, checkOut, nights, adults, childrenAges[] }
//  -> { status: ok|sold_out|no_availability|min_stay|max_stay|not_on_sale|children_not_supported|engine_not_found|unparseable, rows:[{roomName, ratePlan, priceBeforeTax, taxesAndFees, priceTotalInclTax, priceTaxNotStated, roomsLeft}], currency, hotelName, bookingUrl }
```
## Rows (src/schema.js): `rate`, `hotelSummary`, `error`. Prices are per stay. `currencyReturned` is what the source returned (null if unknown); converted totals go in `priceTotalConverted`.
- `lowestDirect` = lowest public rate, `lowestMember` = lowest member rate; never mixed (22 Dec 2026).
- Summary: `status` (priced | only_booking_sites | no_price | check_name | not_read | duplicate) and `message` for people; `googleStatus` / `directStatus` for details (28 Dec 2026).
- `googleOfficial` = the hotel's own price on Google; `officialCondition` public | condition_unknown (then no gap); `memberPrice` apart, with its own `rate` row (`memberRate: true`).
- `useGooglePrices` (default false): Google finds hotels and their websites only, `googleStatus: not_used`; prices come from the hotel's own site, then the chain data service. `priceSite` = the site the price was read from (29 Dec 2026).
- `priceTaxNotStated`: the hotel's page does not say whether tax is in the amount; `lowestDirectBasis: taxNotStated`, no gap and no total with tax from it (2 Jan 2027).
- src/detect.js finds the booking link of an independent hotel: plain page, one "book" page, then the page opened once in Chrome. The links found go to the booking service when our own reader has no price.
- An engine never returns a price for dates it cannot see in the site's own answer, nor a converted price as the hotel's own.
- Google rows are for adults only: `children: 0`.
## Charging (PPE)
- One event `hotel-stay` per real hotel (Google key and engine hotel code), checkIn, nights, adults, children that has ≥1 priced `rate` row. Another spelling of the same hotel: free summary with `duplicateOf`.
- Sold out, errors, summary rows: free. Google is never an extra event. No per-dataset-row event.
- The claim is set in STATE before the call, removed when the call fails; every call has an `idempotencyKey`. No row beyond the user's budget.
- Stop when `eventChargeLimitReached`.
## Google
- `ts` param (src/gts.js) sets dates/adults/currency. Page dates must be there and equal the requested ones, else no row (`date_unproven`, `date_mismatch`). A `$` page for AED, or the reverse: `currency_mismatch`.
- src/google.js reads a page, src/stay.js turns it into rows (one function for typed hotels and chain mode).
- src/resolve.js decides which hotel an input means: all listed hotels are compared, the answer is kept in STATE `pins` for the whole run. src/match.js holds the word rules (ambiguous names refused, brand proof by website or name, city radius).
- A blocked page (429) is asked once more, at the end. src/reliability.js holds the pauses.
- 100 hotel pages without any seller: the rest of that date is not read. 10 unreadable hotel pages and none readable: two reference hotels decide whether the run fails.
