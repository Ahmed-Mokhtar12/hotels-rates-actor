# Coverage plan v0.2 (critic-revised) — raise official/direct price hit rate (15 Dec 2026)
Goal (Ahmed): user gives hotel URL → actor returns the hotel's own-site price. Today 11/30 GCC hotels (37%), all via Google "Official site" badge.

## Diagnosis of the 30-hotel test
- 11 ok (Google official badge).
- 10 `no_official_price`: Google shows OTAs but hotel does not advertise its own site for those dates → Google can never fill these. Only a direct read can.
- 5 `no_prices`: page had no offers block (likely list view / parse miss) → fixable.
- 4 `no_rates_on_google`: hotel not on Google prices at all (Burj Al Arab, Four Seasons…) → direct only.
- Mix: ~19/30 are chain brands (Marriott, Hilton, Accor, Jumeirah, Hyatt…), ~11 independents/regional.
=> Not proven yet: the search page shows only top offers; the hotel's Google "Prices" tab (entity page) often lists the official site too. Must test before concluding (critic #2).
- URL flow (Ahmed's real use case) was never measured: if the homepage 403s or og:site_name is a brand ("Marriott Bonvoy"), name is null/wrong → Google skipped. (critic #1)

## Competitors (Apify Store, 15 Dec)
| Actor | How | Price | 30-day users |
|---|---|---|---|
| scrapercompany/official-hotel-rates-scraper | Hotel URL → finds booking engine, "50+ engines / 255+ chains", member & qualified rates | $6/1K + $0.0019 per qualified search | 9 |
| mu0i/hotel-rates-award-points | 11 chains' own systems (Marriott, Hilton, Hyatt, IHG, Choice, Radisson, Wyndham…) via a paid third-party "directrate" API | ~$0.012/hotel | 17 |
| kestrel/hotel-rate-parity | Google Hotels only; official price from Google badge (same ceiling as ours) | $10/1K | 2 |
| kestrel/google-hotels-prices | Google only | $4/1K | 240 |
Takeaway: the only true URL→direct product is scrapercompany (low usage, claims unverified). Chains are the volume. Nobody GCC-focused.

## Tracks
A. Google fixes (cheap, no rule change) — priority 1:
   - Fetch the hotel's Google entity "Prices" page (all options) when the search page has no official badge / no prices.
   - URL input: always run Google, even when direct fails; query from page <title>/URL slug + city; confirm match by the hotel's website domain on the Google entity page.
   - Query "name + city"; try gl = hotel's own country; output the official-site booking URL.
B. Browser mode for SynXis only (headless Chromium, no stealth plugins, DC proxy): load the hotel's own BE page and read the availability JSON it requests (P0: 4/4 in browser, 0/32 plain). Cost risk: critic est. 0.02–0.04 CU/hotel ($8–15/1K) → measure real CU in P0b; ship only at ≥60% margin.
   SiteMinder/Cloudbeds 403s are per-IP (browser won't help) → 1 retry on a fresh DC session (normal retry, not bypass).
C. Chains' own systems: mostly behind Akamai etc. → one cheap check (Accor + Jumeirah + Rotana, 2 hotels each). Chains are covered mainly via Google entity page (A).
D. Engine share from real data: take website links from Google entity pages for 100 GCC hotels → run detector → rank engines by share × pass rate for next builds (Mews, Simplotel, Staah…).

## P0b probe (budget ≤ $1.5, private probe actor)
0. Fix the test sample first (critic #6): 60 GCC hotels picked from Google city lists (Dubai, Abu Dhabi, Doha, Riyadh, Jeddah, Muscat, Manama) by rank, not by hand; split chain/independent; 3 dates; input as hotel website URLs.
1. Google entity "Prices" page on the misses (≈$0.02).
2. URL-flow run on the 60 URLs × 3 dates with fixes from A (≈$0.05).
3. Browser SynXis: 8 hotels × 2 dates, measure CU/hotel (≈$0.20).
4. Chains check: Accor, Jumeirah, Rotana × 2 (≈$0.05).
5. Detector on the 60 websites → engine share (≈$0.02).
Report hit rate: official-or-direct, per segment (chain/independent), per date. Success bar: ≥60% overall, cost ≤ $1.9/1K on the plain path.

## Pricing impact
- Plain path (Google/Cloudbeds/SiteMinder) stays $4/1K.
- Browser mode only if measured margin ≥60%; likely a separate opt-in event. Any price change on the published actor has an Apify notice period (~14 days) → check current PPE rules, batch all changes into one announcement (critic #7).

## Gates
- Ahmed OK: P0b spend, any public change (pricing, listing, new version).
- Rules unchanged: no stealth/CAPTCHA/residential/logins; blocked = not supported.
