# P0b results — official-price coverage from a hotel URL (15 Dec 2026)

Approved: ≤$1.5 (Ahmed, P0b card). Spent ≈ $0.16. Public actor NOT changed; tests ran on private `hotels-direct-rates-dev` (4C0aS4mEYkCKIFHd3) + probe (h5ga0H4rgbY257otR).

## Sample
63 hotels = top 9 Google Hotels results × 7 GCC cities (Dubai, Abu Dhabi, Doha, Riyadh, Jeddah, Muscat, Manama). 54 have a website on Google → URL-flow input. 41/54 chain sites, 13 independent.

## Results (official price found, URL input, googleMode=always, 1 night, 2 adults)
| Version | 12 Jan 27 | 15 Jan 27 (Fri) | 16 Mar 27 | Note |
|---|---|---|---|---|
| Published (P1 logic) | 22/54 (41%) | 22/54 | 20/54 | name from URL weak → Google search no hit |
| v2: JSON-LD/title cleanup, slug code strip, entity Prices page, 2 name tries | 33/54 | 32/54 | 26/54 | |
| v3: + chain-host slug rules, suffix cleanup | **34/54 (63%)** | 29/54 (54%) | 29/54 (54%) | avg ≈ 57% |
| v3 + name hint (`url \| name`) | — | **35/54 (65%)** | — | no_prices 4 only |

Ceiling: Google Prices page shows an "Official Site" offer for 42/61 (69%) of the sample (step 1). The rest have only OTAs on Google → no public official price without the hotel's own engine.

Segments (v3): chains 24–27/41 (≈62%), independents 4–7/13 (≈42%; small sites often have no Google official offer).

## Direct booking engines on the sample (step 5)
- 25/54 sites 403 from datacenter IPs (Hilton, Marriott, IHG, Hyatt, Four Seasons, Kempinski, Millennium, Shangri-La) + 4 fetch failures.
- 14 chain-own engines (Accor, Rotana, Ritz-Carlton, Wyndham, Fairmont) → not supported.
- Independents: iHotelier 2, STAAH 1, SynXis 1, none found 13. Cloudbeds/SiteMinder: 0.
→ For top-ranked GCC hotels the direct path adds ~0; Google entity Prices page is the lever.

## SynXis browser test (step 3)
8 loads (4 hotels × 2 dates), headless Chromium, no stealth: 4/8 loaded, 4 timed out. 0.20 CU / 8 ≈ 0.025 CU per hotel ≈ $0.01 per hotel-stay → above the $4/1K price. **Not viable** at current pricing. Drop.

## Chains (step 4)
Hilton/Marriott/IHG/Hyatt: 403 on DC IPs (no bypass by rule). Accor/Rotana: page OK but proprietary engine. → Chains covered only via Google official offer.

## Cost
v3 URL flow: ≈0.023 CU per 54 hotels → ≈0.43 CU/1K (search + entity page + site fetch) ≈ $0.17/1K. Margin at $4/1K: (3.2−0.17)/3.2 ≈ 95%.

## Recommendation
Ship v3 as a new version of the public actor (same price, no notice period needed): official-price hit on URL input 41% → ~57% (63% best date), ~65% when user adds the name. Remaining gap is mostly Google-side (no official offer).
