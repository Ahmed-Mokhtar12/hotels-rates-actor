# Plan v0.4 — Hotels Direct Rates (DigitLab)  [v0.3 + critic fixes, 14 Dec]

Changes vs v0.2: Step 1 approved by Ahmed (Google ON by default, charge per hotel-stay). Steps 2–4 decided by Claude in autopilot (Ahmed: "don't stop unless necessary"); marked [v0.3].

## 1. Product  ✅ approved 14 Dec
Input: hotels (website URL | booking-engine URL | name+city), checkIn, nights (or date range), adults, childrenAges[], rooms, currency,
`includeGoogle` (default **true**), `googleMode` (`fallback` default | `always`) [v0.3].
Output rows (rowType):
- `rate` (charged): hotelId, hotelName, source (`direct` | `google_official`), engine, roomName, ratePlan, mealPlan, refundable, cancelUntil, priceBeforeTax, taxesAndFees, priceTotalInclTax, feesExcluded[], priceBasis (perStay|perNight|avgNightly), currencyRequested, currencyReturned (no silent FX), minStay, requiresLogin (member rates flagged, never fetched), checkIn, checkOut, adults, available, bookingUrl, scrapedAt.
- `hotelSummary` (free): engine, detectConfidence, engineIds, matchedHotelName, status, lowest direct, lowest google_official, OTA min (if Google gives it), parityDiff (same basis+currency only, else null+reason).
- `error` (free): engine_not_found | engine_unsupported | blocked | hotel_mismatch | google_blocked. Never guess.
Charge: **1 event per hotel-stay** only if ≥1 available priced rate row (direct OR google). Sold out / errors free. Google = same event, never extra.
Margin [v0.4 fix]: margin = (0.8×price − cost)/(0.8×price) (Apify keeps 20%, we pay platform cost under PPE). At $6/1K → cost must be ≤ $1.9/1K for 60%. Target cost ≤ $1.5/1K.
PPE rules [v0.4]: no per-dataset-row event; 1 event `hotel-stay` keyed hotelId+checkIn+nights+occupancy (KV dedupe, no double charge on retry); stop cleanly when user charge limit reached.
Name+city input [v0.4]: resolved via Google Hotels entity → hotel website link; if Google off/blocked → `engine_not_found`.

## 2. Architecture  [v0.3 decided]
- `src/http.js`: adapted copy of Reviews http.js [v0.4 fix]: DC proxy ON for every request (not only rotate), block statuses set per engine (503 = 1 retry after 2s on BEs), per-host delay map (not one global timer). BlockedError → error row, no loops.
- `src/detect.js`: homepage → 1 "book" hop → script/iframe/link hosts → {engine, ids, confidence}. Category `chain_own` (Marriott/Hilton/Accor/IHG/Hyatt/Jumeirah… own systems) → `engine_unsupported`, excluded from engine-share stats [v0.4]. Identity [v0.4]: a BE link found on the hotel's own site = same hotel; name fuzzy check only for name+city input. Detection cached once per hotel (date-range mode reuses it).
- `src/engines/<id>.js`: `parseTarget(url)`, `async fetchRates(target, stay, ctx)` → rows via `src/schema.js`. Frozen in CONTRACT.md.
- `src/google.js`: Google Hotels entity page, 1 attempt, no retries/rotation. **googleMode=fallback (default)**: only when direct gives no priced rate (unsupported/blocked/not found). `always`: every hotel → enables parityDiff. Reason: halves Google calls (lower /sorry risk + cost); parity users opt in.
- Google kill switch: if P0 /sorry rate ≥30% → Google off in MVP, `includeGoogle` hidden.
- Concurrency: 5 hotels parallel, per-host min delay 400ms (same as Reviews).
- Tests: `node --test`, no network: per-engine contract tests + golden outputs from P0 fixtures; detector corpus (P0 homepages); weekly canary scheduled run (post-publish, ≤$0.20/month).

## 3. Phases  [v0.3 decided]
- **P0 Probe (≤$1.5, needs Ahmed OK)**: 1 private probe actor on Apify, DC IPs, plain HTTP.
  - A) Detector over ~150 seed homepages (GCC ~110 + EU ~40, independents/boutique favoured) → engine share (chain_own excluded).
  - A2) Endpoint discovery [v0.4 fix]: SPA engines hide price calls. For 2 hotels per engine, one headless Chromium visit (standard Apify Playwright image, no stealth plugins, DC proxy) logs XHR/fetch URLs + bodies of the BE results page. Also grep engine JS bundles. → endpoint hypothesis per engine.
  - B) Replay with plain HTTP for every detected target: 3 dates (+14d, next Fri, +90d), 2A/1N + one 2A+1 child (age 8) case per engine. Save raw responses (KV) as fixtures.
  - C) Google [v0.4 fix]: 15 hotels, gl/hl/currency set, EU consent page handled (no click-through tricks). Pass = official-site price parsed for the asked dates, not just HTTP 200.
  - Pass per engine [v0.4 fix] = a price number actually parsed; explicit "no availability" counts as pass; blocked/unparseable = fail. Need ≥6 hotels per engine to decide; engines with <6 = "undecided", carried into P1 sample. Output: docs/P0-RESULTS.md.
  - Competitor "255+" spot test: dropped from P0 (would need paid competitor runs; not needed to decide). [v0.3]
- **P1 MVP (private, ≤$3)**: detector + top 3 engines by (GCC share × P0 pass rate) + Google (if pass). Fixture tests green.
- **P2 Coverage**: next passing engines; date-range mode (N check-ins); `onlyChanges` monitoring (KV state, like Reviews `onlyNew`).
- **P3 Pricing**: measure cost per 1K stays from P1/P2 runs; set PPE price ≥60% margin; benchmark $6/1K competitor.
- **P4 Publish (needs Ahmed OK)**: README, store listing, input/dataset schema, bundle note with Reviews actor.
- Parallel tracks after P0: A engines, B detector+schema+main, C Google, D docs/listing.

## 4. Gates + rules  [v0.3]
- Ask Ahmed only for: P0 spend, any spend that would cross $10 total, publish/public.
- Blocked engine/Google = "not supported yet". No stealth, CAPTCHA, residential, logins. Never touch srv1095066. Never edit hotels-reviews-actor.
- STATUS.md updated each milestone (phase, done, next, blockers, spend).
- Each plan change → critic agent before Ahmed.
