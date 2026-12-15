# Phase 0 results (draft) — 15 Dec 2026
Probe actor: private `hotels-rates-probe` (h5ga0H4rgbY257otR). Apify DC proxy. Spend so far ≈ $0.13 of $1.5.

## A) Detector over seed homepages
- 155 desk-picked homepages: 67 × 200, 66 fetch failed (bad guessed domains / TLS), 19 × 403 WAF, 7 chain_own.
- Engines found in static HTML: SynXis 5, iHotelier 1, Mews 1, D-EDGE 1. Rendered pass (headless) on 127 → 0 new.
- Lesson: seed list was the weak point, not the detector. Real BE URLs were then found by web search.

## A2) Endpoint discovery (headless Chromium, no stealth) on 21 real BE URLs
| Engine | Price endpoint seen | Bot wall | Verdict |
|---|---|---|---|
| SynXis | POST be.synxis.com/gw/product/v1/getProductAvailability (JSON, taxes + resort fees listed) | none seen | candidate |
| Cloudbeds | POST hotels.cloudbeds.com/booking/rooms (form: checkin, checkout, widget_property) | none | candidate |
| SiteMinder (direct-book.com) | GET /api/graphql persisted queries `settings` → `quoteSets` (price + tax) | CloudFront 403 on some DC IPs | partial |
| D-EDGE | backend 403 → DataDome captcha | DataDome | not supported (rule) |
| Profitroom | /api/<hotel>/details 403 | yes | not supported |
| iHotelier/TravelClick | no price call; Akamai bot manager (_bm) | Akamai | not supported |
| eZee (ipms247) | 403 | yes | not supported |
| Mews | no real hotel config found yet | — | undecided (documented public API, needs configId) |

## B) Plain-HTTP replay (25 hotels × 4 stays incl. child age 8)
- Without the engine's own request headers: SynXis 401 "Principal not found", SiteMinder 403/400, Cloudbeds property id not parsed (fixed: id is in `cloudbeds.com/uploads/<id>/`).
- Re-run with the headers the engines' own pages send (SynXis `context: BE`, `x-business-context: BE`, `activityid`) is PENDING Ahmed's decision.

## C) Google Hotels (15 hotels, gl=ae, USD, check-in 2027-01-08)
- 15/15 HTTP 200, 0 /sorry, 0 consent redirects from DC IPs.
- "Official site" text on 10/15 pages; price strings present. Price-to-provider parsing still to do.
- Verdict: Google fallback looks viable → strongest path today.
