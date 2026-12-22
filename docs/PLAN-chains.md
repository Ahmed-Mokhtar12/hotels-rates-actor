# Plan v0.1 — All big chains (Ahmed, 15 Dec 2026)
Ask: prices for ALL big chains (Hilton, Marriott, IHG, Hyatt, Accor, Jumeirah, Rotana, Four Seasons, Wyndham, Radisson, Minor, Kempinski, Shangri-La, Emaar, Melia, Taj, Kerzner, Aman, …), no exception.

## Evidence (P0c, 15 Dec, Apify DC IPs, spend ≈ $0.06)
1. Chain sites, plain GET: 17/30 blocked 403/WAF (Hilton, Marriott, IHG, Hyatt, Four Seasons, Accor, Kempinski, Shangri-La, Millennium, Melia, Best Western, Radisson, Choice, Taj, Oberoi, Peninsula, Banyan Tree, Barcelo, Emaar, Minor). Open sites (Mandarin, Rosewood, Aman) book via SynXis → needs session (P0: 0%).
2. Google brand.com price ("Official Site" offer = the chain's own price), 29 chains × Dubai/Riyadh/London, top-5 hotels per search, 2 nights Feb 2027:
   - 112 chain hotels found → **91 with official brand.com price (81%)**; Marriott 12/12, Hyatt 10/11, IHG 8/9, Jumeirah 6/6, Rotana 4/4, Kempinski 4/4, Melia 5/5, Wyndham 9/12, Radisson 9/11, Accor 6/8, Hilton 5/6, Four Seasons 3/4.
   - Gaps: Taj 0/4, Barcelo 0/3 (OTA only on Google); Best Western 3/6.
   - 48 searches returned 200 but no hotel list (luxury/small chains: Aman, Peninsula, Langham, Shangri-La…) → discovery bug, not a block. 0 Google blocks in ~520 requests.
3. Competitors:
   - mu0i/hotel-rates-award-points (38 users, 4.3K runs/30d): calls a paid 3rd-party API (directrate.dev), $0.012/hotel lookup, 11 chains incl. member rates + points.
   - stealth_mode Marriott scraper: tells users to use RESIDENTIAL proxies (bypass) → 0 users last 30d.
   - axlymxp IHG scraper: IHG's own JSON API, says "no anti-bot".
   - scrapercompany official-hotel-rates (9 users/30d): method not public.
   → Nobody scrapes Marriott/Hilton/Hyatt sites directly from DC IPs without residential/stealth.

## Plan
A. Chain mode via Google (main, all chains): input `chain` (+ optional brands) and `city/country` OR hotel list → enumerate chain hotels from Google (several query forms per sub-brand + paging) → entity Prices page → brand.com official price (source=`google_official`, provider = brand.com), plus OTA min.
   Fix discovery: when search returns a single-hotel/other layout, parse it directly; query sub-brands ("JW Marriott Dubai", "Conrad Riyadh"); dedupe by entity key.
   Target: ≥80% official price on chain hotels that sell on Google; report per chain.
B. Direct chain APIs that answer without a bot wall (1 probe each, plain HTTP, DC IPs, no stealth): IHG API first; then Accor, Wyndham, Jumeirah, Rotana. Add only if ≥80% success on 10 hotels × 3 dates.
C. (Decision) Paid 3rd-party chain-rate API (directrate-type) for member rates/points on 11 US chains. Cost ≈ $0.012/hotel → would need a separate PPE event ≥ $0.03/hotel for ≥60% margin. Needs Ahmed OK + API terms check (resale allowed?).
D. Not doing (rules): residential proxies, stealth browsers, CAPTCHA on Marriott/Hilton/Hyatt etc. Hotels with no brand.com offer on Google → `not_supported_direct`, OTA min still returned.

## Phases & spend
- P1 build A on private dev actor + tests (fixtures) — spend ≤ $0.5.
- P2 measure: 30 chains × 3 cities × 3 dates — ≤ $1.
- P3 probe B — ≤ $0.3.
- Publish update to public actor only after Ahmed OK. Pricing unchanged ($4/1K hotel-stay) unless C.

## v0.2 critic fixes (15 Dec)
1. Report two numbers per chain: (a) official % of found brand hotels (81% pooled), (b) incl. failed searches as misses (lower; luxury chains Aman/Peninsula/Langham/Shangri-La/Mandarin/Rosewood = 0 found yet).
2. P2 sample: ≥3 dates, primary + secondary cities, per-chain threshold (not pooled).
3. Curated brand→parent-chain table (St. Regis, Edition, Waldorf, Raffles, Address…), not name regex.
4. Spot-check ~20 hotels: is Google "Official Site" price like-for-like with brand.com (room, refundability, taxes, member vs public)? Official/OTA median ratio 1.20, max 2.14.
5. Prove the 48 empty searches are layout, not block, before relying on it.
6. Request budget + /sorry rate metric; stop-and-report if /sorry > 2%.
7. Option C only after checking how the 3rd-party API collects data (no bypass second-hand) + resale ToS.
8. Main input = user hotel list or chain+city; enumeration cost modeled per chain-city; consider a small enumeration charge.
