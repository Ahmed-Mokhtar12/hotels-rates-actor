# Plan v0.1 — Hotels Direct Rates (DigitLab)  [DRAFT, pre-critic]

## Product
Input: hotels (website URL | booking-engine URL | name+city), checkIn, nights (or date range), adults, children, rooms, currency.
Output rows (rowType):
- `rate` (charged): hotelId, hotelName, source (`direct` | `google_official`), engine (synxis|mews|…|google), roomName, ratePlan, mealPlan, refundable, cancelUntil, priceTotal, priceNightly, taxesIncluded(bool|null), currency, checkIn, checkOut, adults, available, bookingUrl, scrapedAt.
- `hotelSummary` (free): engine detected, lowest direct price, lowest google_official price, OTA min (if Google gives it), parityDiff, status.
- `error` (free): code, supported:false for blocked/unknown engine.
Charge: 1 event per hotel-stay priced (not per room row) — mirrors competitor unit, simpler.

## Architecture (reuse sister repo)
- src/http.js (copy, plain HTTP, DC proxy rotate only), BlockedError → error row, never loop.
- src/detect.js: fetch hotel homepage (+1 "book" link hop) → regex on hosts → {engine, ids}.
- src/engines/<id>.js contract: `parseTarget`, `async fetchRates(target, stay, ctx)` → normalized rows via schema.js.
- src/google.js fallback: only when direct engine unsupported/blocked/no-availability-mismatch.
- Tests: node --test with real Phase 0 fixtures, no network.

## Phases
- P0 Probe (≤$1): probe actor on Apify DC IPs: 8 engines × 3-5 real hotels + Google entity page. Save raw responses as fixtures + matrix (status, WAF, JSON?).
- P1 MVP (private): detector + top 3 engines by P0 pass-rate (likely Mews, + 2) + Google fallback if P0 passes. Fixtures tests. Private runs ≤$3.
- P2 Coverage: next engines that passed P0; date-range mode (N check-ins); onlyChanges monitoring.
- P3 Pricing: cost/run measured; price ≥60% margin; compare competitor $6/1K.
- P4 Publish (after Ahmed OK): README, store listing, bundle note with Reviews actor.
Parallel tracks after OK: A engines, B detector+schema+main, C Google fallback, D docs/listing.

## Gates
- Ask Ahmed: Phase 0 spend, any spend > cap, publish.
- Blocked engine/Google = "not supported yet".
