# Plan v0.1 — "Best rates actor on Apify" (16 Dec 2026)

## Where we stand
- Chain mode live (0.1.8). Fixes on dev (not public yet): tax-included price layout (UK etc.), Google point-of-sale fallback (us/gb), generic city lists (finds Aman/Oberoi/Shangri-La/Kerzner). Feb re-run: 83% of 360 chain hotels priced; April 77%.
- Weak chains: the brand.com offer is missing on Google itself, and it changes day to day (Rotana Feb: 88% yesterday, 29% today). Chain sites are behind bot walls (Marriott even in a normal browser), Rotana has no reachable price API → nothing more to win legitimately for Rotana/Taj/Barceló/Dusit.
- Google mobile view tested: no gain.

## Market (Apify Store, Google-Hotels price actors)
- vittuhy/google-travel-hotel-prices: 455 users/30d. 1 hotel × N consecutive days, every provider row. $0.001/row.
- kestrel/google-hotels-prices: 238 users/30d. City/name/URL search, every OTA offer, date sweeps, 330-day calendar, stayNights, monitoring (onlyChanges), filters, reviews, photos. $4/1K hotels.
- Our edge: official/brand.com price + parity gap, 28-chain mode, direct engines (Cloudbeds/SiteMinder), GCC focus.

## Features to add (ranked by value for rate collection)
1. Date sweep: `checkInDates` list or `dateFrom`/`dateTo` (+ `nights`) → every hotel × every date. Resolve hotel once, then 1 Google page per date. Billing: 1 hotel-stay per priced date (as today).
2. All OTA offers: `includeAllOffers` → one row per provider (Booking, Expedia, Agoda, official…) with prices, already parsed today. Free rows (charge stays per hotel-stay).
3. City mode for any hotel: `locations` without `chains` → all hotels Google lists (luxury/5★/4★/all), official price where present.
4. Spreadsheet-ready output: KV `rate-table.csv` (hotel × date, official, OTA min, gap).
5. Monitoring: `onlyChanges` (compare to last run in a named KV store) → rows only when price moved ≥ X%.
6. Reliability: per-run Google block-rate in summary log; auto slow-down when blocks appear.

## Phases, spend
- P1 (1+2+4) build + tests on dev, 3-date measure ≤ $0.5.
- P2 (3+5+6) ≤ $0.5.
- Publish each phase after Ahmed OK; price stays $4/1K hotel-stays.

## v0.2 critic fixes
1. Date sweeps capped (60 dates/run), estimated Google requests logged up front, paced.
2. Block circuit breaker (2%) also in hotel mode → P1.
3. Billing: charge 1 hotel-stay when ANY price row returned (official or OTA) once all-offers/city mode exist; onlyChanges charges per checked stay.
4. Measure cost per priced stay before publishing sweeps.
5. First check Google's calendar (lowest price per date) on the entity page: cheap calendar mode may beat per-date sweeps.
6. Must-haves: entity key / Google URL as input (stable monitoring), free-cancellation + deal flags kept.
7. Dropped/deferred: city mode for any hotel (competes with kestrel, heavy load), rate-table.csv. Added: saved-HTML parser tests per layout.

## P1 scope (revised)
Fixes already on dev + block breaker in hotel mode + entity key input + all-offers rows (billing rule 3) + free-cancellation/deal flags + calendar check, then date sweep (capped).
