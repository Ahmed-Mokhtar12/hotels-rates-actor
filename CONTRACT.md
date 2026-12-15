# Contract (v1, 15 Dec 2026)
Rules: plain HTTP only (src/http.js), Apify DATACENTER proxy, no stealth / TLS impersonation / CAPTCHA / residential / logins.
Blocked (401/403/405/429/430, WAF page) = BlockedError → `error` row, never loop. 503 = 1 retry after 2s.
Engine requests reuse only the headers the engine's own public booking page sends (approved by Ahmed 15 Dec).

## Engine module `src/engines/<id>.js`
```js
export const id;                         // 'cloudbeds' | 'siteminder'
export function parseTarget(url)         // -> { engine, code, url } | null
export async function fetchRates(target, stay, { http, currency })
//  stay = { checkIn, checkOut, nights, adults, childrenAges[] }
//  -> { status: ok|sold_out|engine_not_found|unparseable, rows:[{roomName, ratePlan, priceBeforeTax, taxesAndFees, priceTotalInclTax, roomsLeft}], currency, hotelName, bookingUrl }
```
## Rows (src/schema.js): `rate`, `hotelSummary`, `error`. Prices are per stay. No FX: `currencyReturned` is what the source returned (null if unknown).
## Charging (PPE)
- One event `hotel-stay` per (hotel input, checkIn, nights, adults, children) that has ≥1 priced `rate` row (direct or google_official).
- Sold out, errors, summary rows: free. Google is never an extra event. No per-dataset-row event.
- Dedupe in default KV `CHARGED`. Stop when `eventChargeLimitReached`.
## Google
- `ts` param (src/gts.js) sets dates/adults/currency. Page dates must equal requested dates, else `date_mismatch` (no row).
- Official row only if provider name ≈ hotel name (token overlap ≥ 0.5).
