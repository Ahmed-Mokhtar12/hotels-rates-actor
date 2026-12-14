# Plan v0.2 — Hotels Direct Rates (DigitLab)  [critic-revised, awaiting Ahmed OK]

## Product
Input: hotels (website URL | booking-engine URL | name+city), checkIn, nights (or date range), adults, childrenAges[], rooms, currency, includeGoogle (default false).
Output rows (rowType):
- `rate` (charged): hotelId, hotelName, source (`direct` | `google_official`), engine (synxis|mews|…|google), roomName, ratePlan, mealPlan, refundable, cancelUntil, priceBeforeTax, taxesAndFees, priceTotalInclTax, feesExcluded[], priceBasis (perStay|perNight|avgNightly), currencyRequested, currencyReturned (no silent FX), minStay, requiresLogin (member rates flagged, never fetched), checkIn, checkOut, adults, available, bookingUrl, scrapedAt.
- `hotelSummary` (free): engine detected, detectConfidence, engineIds, matchedHotelName, status (ok|sold_out|…), lowest direct price, lowest google_official price, OTA min (if Google gives it), parityDiff (only same basis+currency, else null+reason).
- `error` (free): code engine_not_found | engine_unsupported | blocked | hotel_mismatch. Never guess.
Charge: 1 event per hotel-stay ONLY if ≥1 available priced rate row. Sold out / errors free. Google fallback = same event, not extra. Rule goes in CONTRACT.md.
Margin target: actual cost ≤ $2/1K stays so ~$6/1K clears ≥60%.

## Architecture (reuse sister repo)
- src/http.js (copy, plain HTTP, DC proxy rotate only), BlockedError → error row, never loop. 503 handling decided per engine (transient on BEs).
- src/detect.js: homepage + 1 "book" hop + script/iframe src → {engine, ids, confidence}; verify hotel id/name from engine response; multi-engine pages + chain ids handled.
- src/engines/<id>.js contract: `parseTarget`, `async fetchRates(target, stay, ctx)` → normalized rows via schema.js.
- src/google.js fallback: opt-in (includeGoogle), 1 attempt, dropped from MVP if P0 /sorry rate ≥30%.
- Tests: node --test: per-engine contract tests + golden normalized outputs from P0 fixtures, detector corpus (~60 saved homepages), weekly canary run for API drift.

## Phases
- P0 Probe (≤$1.5): probe actor on Apify DC IPs: 8 engines × ≥8 hotels (GCC + EU), 3 dates (near, weekend, +90d) + Google entity page + detector on ~60 GCC/EU hotel sites (engine share). Pass = ≥80% get price data. Also spot-test competitor "255+" claim on 5 GCC hotels (≤$0.10).
- P1 MVP (private): detector + top 3 engines by (GCC share × P0 pass-rate) + Google fallback if P0 passes. Fixtures tests. Private runs ≤$3.
- P2 Coverage: next engines that passed P0; date-range mode (N check-ins); onlyChanges monitoring.
- P3 Pricing: cost/run measured; price ≥60% margin; compare competitor $6/1K.
- P4 Publish (after Ahmed OK): README, store listing, bundle note with Reviews actor.
Parallel tracks after OK: A engines, B detector+schema+main, C Google fallback, D docs/listing.

## Gates
- Ask Ahmed: Phase 0 spend, any spend > cap, publish.
- Blocked engine/Google = "not supported yet".
