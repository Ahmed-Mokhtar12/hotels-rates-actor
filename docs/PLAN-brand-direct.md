# Prices from the hotels' own websites, not Google (plan v0.2 after critic review, 29 Dec 2026)

Ahmed, 29 Dec: "I need you to get the prices of the hotels from their brand websites. Not from Google. Do you understand me?"
Nothing here is built into the dev or public actor. Nothing is paid or published. Public build is 0.1.28 since 30 Dec (0.1.27 + names fix only).

## What was tested
Five rounds from Apify's own servers with the private probe, one ordinary Chrome visit per page: no proxy, no changed identity, no CAPTCHA solving. A refusal ends the attempt. Each site's robots.txt was read first and closed pages were skipped from round 2 on.
Total cost of the rounds: about $0.41. Project spend about $5.4 of the $10 cap (estimate: earlier notes say $4.5 to $5).

This corrects the 15 Dec finding "17 of 30 chain sites refuse us": that was plain HTTP through shared proxies. A normal Chrome gets in at most of them.

## Results per chain (counts = chain hotels seen in our own past runs, 2,578 in total; New York, London, Miami and Paris are over-represented)
A. Site shows dated prices and robots.txt does not close the page (388 hotels, 15%; Dubai 27%; Gulf 20%; London 41%):
 Premier Inn, Travelodge, Four Seasons, RIU, Steigenberger/IntercityHotel, Mandarin Oriental, MGM, Sonesta, Loews, Langham, Rosewood, Kempinski, FIVE, Aman, Jumeirah, Rove (Emaar), Taj (nightly lowest price from its calendar), Rotana (own engine already live, partial).
 robots.txt itself could not be read (403) at Shangri-La, Peninsula, Motel 6: prices were shown. Jumeirah has no robots.txt and encrypts its calls, so it needs the slow click path (60 s).
 Taj and Rove: the dated price was seen in the site's data call, not yet on the page. Travelodge: only the hotel page may be read, its search page is closed. Jumeirah: priced in 1 full click-through, earlier tries stopped before the dates.
 Premier Inn and Travelodge alone are 222 of the 388 hotels. Per city: New York 2%, Paris 2%, Riyadh 8%, Doha 11%.
 Of the Emaar hotels only Rove works; Address gave a Cloudflare check on the second visit.
B. Site opens, but robots.txt closes the booking page (37% of hotels): IHG 290, Accor 249, Wyndham 142, Best Western 112, plus Leonardo, Dalata, Iberostar, Scandic, Omni, Drury, Motel One, Toyoko, Central, Citymax, Nobu, Kerzner, Dusit, NH/Anantara, Pan Pacific, Okura, JA, Louvre, Meliá.
C. Site refuses us (43%): Marriott 493, Hilton 372, Hyatt 104, Choice 74, Radisson 50, Extended Stay, Red Roof (first answer 403, prices only after its check, so counted as refused).
D. Not settled (4%): Millennium (booking API 403), Barceló, Caesars (site error), Ascott, APA, Boudl, Oberoi, TIME.
Independent hotels' booking engines, first look: SiteMinder/direct-book 3 of 3 priced, iHotelier/TravelClick 3 of 3, eZee 2 of 2, Cloudbeds 1 opened without a price seen and 2 test addresses dead. SynXis, D-EDGE, Profitroom: robots.txt closes everything.

Repeat test: 45 pages of 11 chains, two dates (1 night in Feb, 2 nights in May). 4 Travelodge search pages were skipped (closed by robots.txt). Of 41 visits, 35 showed prices on the page and 6 FIVE pages had them in the site's data call. None refused. Small sample: some hotels were the same as in the first rounds.

## Is the price right?
16 hotels, 23-24 Feb 2027, first or lowest price read on the site against Google's "official" price for the same stay (a 17th, Four Seasons London, was two different hotels and is left out):
 equal to Google's total or before-tax figure: 9 (Premier Inn x2, Rosewood x3, Four Seasons Dubai and Singapore, Mandarin Riyadh, FIVE Palm); within a few percent: 5 (Shangri-La London, Sonesta, three H World hotels, two of these look like the member price); different: 2 (FIVE Village about 18% lower on the site before tax; Langham about 12% lower, may be a tax difference).
This is a first look, not proof of correctness.
Tax meaning differs per site (with tax, before tax, "+mandatory fee"): needs one rule per site.

## The big chains
The only allowed route we know for group C is directrate.dev (paid data service that returns the chain's own brand price, already coded in our actor). It also covers IHG, Wyndham, Best Western and Meliá from group B. Together: 1,656 hotels, 64%.
Tested 16-22 Dec: Hilton Dubai 25/25, Hyatt 10/10, IHG 24/25, two Las Vegas Hiltons equal to hilton.com.
Open check from our own plan of 15 Dec: how directrate collects its data (we allow no bypass at second hand). Ask them in writing, together with the resale question, before paying.
Weak points: Marriott's cheap lookup gives only the member rate, its public rate costs 1 full credit; third-party dependence; terms forbid reselling raw API access without written OK; about 4 credits left until 16 Jan.

## Coverage if Google is dropped
| | all | Dubai | Gulf |
|---|---|---|---|
| Free, direct from the site (A) | 15% | 27% | 20% |
| + directrate | 79% | 75% | 78% |
These are upper limits: the chain can be read, not every hotel priced on every date. Today's 85% for Dubai (with Google) is a measured priced rate, so the numbers do not compare one to one.
Not covered: Accor (10% of hotels) and the smaller groups in B and D.

## Cost per 1,000 hotel stays (we sell at $4, Apify keeps 20% → $3.20)
- Direct in Chrome as tested: about $2.74 per 1,000 visits. Not yet proven: target under $1.28 (60% margin) by one browser window per chain, blocked images, and reading the site's own data call for many dates (Kempinski returns a month in one call).
- directrate Lite ($10 = 1,000 credits): $2.50 for Marriott member rate, Hilton, Hyatt, IHG, Choice; $5.00 for Radisson, Best Western, Wyndham; about $12.50 for a Marriott public rate. Only in batches of 4 or more hotels of one chain; a single hotel costs $10 per 1,000 stays.
- Growth ($99 = 15,000): $1.65 / $3.30 / about $8.25.
- So margin is 22% (Lite) or 48% (Growth) at best, never 60%, and Radisson, Best Western, Wyndham and Marriott public rates lose money at $4 per 1,000. They need a higher price for these stays.
- Lite is small: one date for all New York chain hotels (534) uses about 134+ credits, so about 7 such runs a month.

## Risks
- robots.txt is not permission: the sites' own terms may forbid automated reading. Not reviewed yet, chain by chain.
- Each site is its own reader and breaks when the site changes; needs a daily check per site.
- Speed: 3 to 36 s per page (Jumeirah 60 s) against about 2 s per stay today.
- Users of the public build today get Google's booking-site prices and price gaps too. Switching Google off removes those fields.

## Proposal
1. New rule in the output: every price says which site it was read from. Order: hotel's own site → chain data service → nothing. Google's price is off by default.
2. Respect robots.txt: group B sites are not read directly.
3. Build on dev in this order: Premier Inn, Travelodge, Jumeirah, Rove+FIVE (iHotelier), Four Seasons, Kempinski, Rosewood, Mandarin, Shangri-La, H World; then SiteMinder/iHotelier/eZee for independent hotels.
4. Gate per site before it is switched on: at least 20 hotel-dates, 95% priced or honestly "sold out", price equal to what the page shows, no refusals.
5. Must be said openly: finding which hotels exist in a city still uses Google's hotel list (names only, no prices) until each chain's own hotel list replaces it.
6. Public release only after Ahmed's OK.

## Decision for Ahmed
What to do with a hotel whose own site we cannot read: (a) brand sites plus directrate, Google prices off; (b) brand sites only; (c) brand sites first, Google price as a clearly labelled fallback.
Payment for directrate is asked separately, after its written answers and after the free sites work on dev.

Answer, 29 Dec: paid service (directrate) instead of Google for hotels whose site refuses us. Cheaper reading through data calls: see COMPETITORS-brand-direct.md.

## Progress, 29 Dec
Built on dev: Rosewood, Aman (plain request), Four Seasons, SiteMinder (Chrome). All four pass the gate in point 4: numbers in STATUS.md. Cost: $0.30 per 1,000 stays without a browser, $1.65 to $2.25 with Chrome, so the 60% margin target ($1.28) holds only without a browser so far.
Later the same day: Travelodge, Rove and FIVE pass the gate, all by plain request ($0.26 to $0.31 per 1,000 stays).
Not passed: Rotana (6 of 15 in Abu Dhabi, the site refuses after 6 to 7 hotels), Premier Inn (403 on the second hotel), Jumeirah (no price within 60 s).
Premier Inn was most of group A, so the 15% direct coverage above is now too high.
Owner's rule, 29 Dec: try the lighter ways first, Chrome is the last option.
- Afternoon: Mandarin Oriental, Langham, H World and Best Western read by plain request (dev 0.1.101); Accor (401) and IHG (403) refuse; Kempinski, RIU, Sonesta, JA, Okura close the price address in robots.txt. Coverage 10% of the sample, 12% with Rotana. Numbers in STATUS.md.
- Evening: independent hotels, 80 of a sample of 146 with an official booking link. WebHotelier passes the gate (40 stays, 86 of 86 prices equal, Chrome). Shangri-La (403 on the second hotel) and Mirai (refused at the 12th page, and at the 9th in the one slower try the owner approved) are off for good. iHotelier beyond 14 hotels stays off (currency not open). SynXis and D-EDGE closed. Dev 0.1.110.
- Night: six chains are found in an open hotel list instead of Google (point 5 of the proposal, for IHG, Marriott, Hyatt, Wyndham, Radisson, Travelodge). iHotelier now reads any hotel whose currency can be proven. eZee, STAAH and GuestCentric are closed. Real coverage of independents, measured on all 146: 14 priced (10%). Dev 0.1.120.

## What can still widen coverage (29 Dec, night)
| Hotels | Way | State |
|---|---|---|
| Marriott, Hilton, Hyatt, IHG, Wyndham and others (about 64% of the chain sample) | directrate | allowed in writing 30 Dec; tested on dev: 208 of 218 hotels priced in 5 cities. Radisson and Wyndham are left out, their prices failed the check. Publishing needs the owner's OK |
| Accor (10%) | contract with Accor, or a licensed supplier that has its direct prices | owner: not contacted. No supplier with proven Accor direct prices found yet |
| Independents on SynXis, D-EDGE, Mirai, GuestCentric (43 of 110) | the hotel's own consent, or a licensed supplier | needs the owner's OK before anybody is contacted |
| Independents on small systems | one reader per system | 1 to 4 hotels of 110 each; only when a customer needs it |
- 30 Dec: directrate on dev 0.1.128, five cities, 226 of 237 priced (95%), 208 of 218 without Radisson and Wyndham, which are left out after a second check; 109 of 113 comparable public prices with tax equal Google's official price. Details in STATUS.md.
- 30 Dec, afternoon: big test in 12 cities, 777 of 828 stays priced for six chains, 240 of 250 public prices equal to the official one or explained by the member price; Melia left out. Release candidate dev 0.1.136, waits for the owner. Details in STATUS.md.
