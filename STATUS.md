# STATUS — Hotels Rates Scraper (DigitLab)
Updated: 2026-12-15

- Phase: P4 PUBLISHED 15 Dec 2026: https://apify.com/digitlab-dubai/hotels-direct-rates (PPE $4/1K hotel-stay). Next: monitor first users, coverage (SynXis session, Google hit rate), date-range mode, bundle note in Reviews actor (needs sister-repo owner).
- MVP shape (Ahmed 15 Dec): Google official-site price primary + Cloudbeds / SiteMinder direct (1 try, then Google).
- Done:
  - P0 probes (docs/P0-RESULTS.md), probe/ actor.
  - src/: http (DC proxy, per-host delay), schema, gts (Google `ts` dates param), google parser (official + OTA + entity check), engines cloudbeds + siteminder, detect, main (PPE `hotel-stay`, KV dedupe, charge-limit stop).
  - Tests: 10/10 (node --test test/*.test.js), fixtures from real P0/P1 responses.
- P1 results (30 GCC hotels, 2 nights, Feb 2027): Google official price 11/30, OTA min 21/30, no /sorry; `no_rates_on_google` 4 (hotel not on Google prices), `no_prices` 5.
  Direct: Cloudbeds/SiteMinder priced when not 403 (~20-30% on DC IPs).
- Cost: ~0.0035 CU per 30 hotels → ~0.12 CU/1K hotel-stays (+ tiny storage). Far under $1.5/1K target.
- Known gaps: Google price is adults-only; Cloudbeds prices are base (taxes not itemized) in hotel currency; fuzzy entity match (token overlap ≥0.5) can accept rebrands (e.g. Yas Hotel → W Abu Dhabi).
- P0b (15 Dec, Ahmed ≤$1.5): docs/P0b-RESULTS.md. URL-flow official hit 41% → v3 ≈57% (63% best date), 65% with `url | name`. Ceiling ≈69% (Google official offer exists). SynXis browser not viable (~$0.01/hotel). Direct engines ≈0 on top GCC hotels. v3 code on branch, deployed only to private dev actor 4C0aS4mEYkCKIFHd3; public update needs Ahmed OK.
- Apify spend: ≈$0.36 / cap $10.
