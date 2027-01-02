# STATUS — Hotels Rates Scraper (DigitLab)
Updated: 2027-01-02

## 2 Jan 2027, evening — independents: 107 of 146 priced, before 79 (branch `claude/project-thread-uc023m`, dev tag `coverage-test`, NOT published)
- Goal (owner, 2 Jan): every hotel that publishes its rate on its own website. Stay used: 10 to 12 March 2027.
- New readers of our own, no credits: Pegasus, HotelRunner, Hotel Easy Reservations, istbooking; iHotelier under the hotel's own name; SiteMinder's second address (book-directonline.com). Booking links are found on the page a normal Chrome shows, also when Google's tag script writes them, so `googletagmanager.com` is no longer blocked there.
- Faults found and fixed. In 0.1.32, which is LIVE: (1) a found hotel was lost when a second Google page came back unfinished; (2) a price in the hotel's own currency named as US dollars (Chillax Bangkok, 4,810 baht as 4,810 dollars; charged); (3) "tax included" repeated although the hotel's full price is 29% higher (Pyramisa Cairo); (4) a busy price service was not asked again.
- Check used for (2): the lowest price any site shows on Google for the same stay. A ruler only, never given out. Far from it (2.5 times): the price gets the currency of the hotel's country when that fits, else it is refused.
- The new prices beside the hotel's own price on Google, where it has one (19 hotels): 9 within 3%, 3 within 6%, 4 lower because they are before tax, 2 higher by 11% (Majestic Barcelona, Sala Rattanakosin), 1 with the wrong tax label (fixed). The one with the wrong currency had no such price; the market's showed it.
- Of the 39 without a price, 16 are open hotels whose own site is refused or not supported, so 107 of 123 (87%) of the hotels that can have a price. List in docs/SUPPLIERS.md.
- Old results: all of a sample of 8 came back, two of them only on the second try at the end of the run, because the price service was down for some minutes (The Goring 1,380 instead of 1,415 GBP; Al Mashreq 1,977 instead of 1,780 SAR, its prepaid rate is gone). The 79 were not all asked again.
- Tests: 194 pass. Credits used: 188 of the service since the afternoon (11,704 left at 18:05 Dubai, customers included), 5 at most of the chain service.
- Next: the owner's OK to publish; the list of unsupported booking systems for the supplier (letter needs his OK).

## 2 Jan 2027, 16:12 Dubai — PUBLISHED: 0.1.32, independent hotels and Accor
- Live code = commit 349a6a2. The owner added the secret at 16:08. Listing updated. Way back: f2f9adb (0.1.31, chains only), or switch the source off for everyone by removing the secret `SCRAPERCOMPANY_API_KEY`.
- Smoke test, 3 runs: an Accor hotel and an independent one priced and charged `independent-stay`; one hotel not supported, free; with `useIndependentApi: false` nothing asked and nothing charged; Hilton and Mandarin Oriental as before. No key and no supplier name in rows or logs. 8 credits, 11,892 left (about 2,970 hotels).
- Full suite: 179 tests pass.
- The credit balance is read once a day (dev input `bookingApiAccountOnly`, free); the owner is told under 4,000.
- Open: Accor by chain and city; a list of unsupported hotels for the supplier (needs the owner's OK).

## 2 Jan 2027, 14:20 Dubai — PUBLISHED: 0.1.31, prices from hotel websites (chains)
- Apify support (a person) replaced the change of 13 January: all five prices are in force since 1 Jan, 19:58 UTC: `hotel-stay` $0.004, `chain-stay` $0.015, `chain-group-stay` $0.008, `chain-public-rate` $0.003, `independent-stay` $0.015.
- Live code = commit f2f9adb (release candidate cdcf8eb + changelog and listing dates). It does NOT contain `src/booking-api.js`; `independent-stay` is priced but never charged. Listing updated (description shortened to Apify's 300 characters, one commit later, also in `.actor/actor.json`). Canary 0.1.2. Way back: b7841a0.
- Before: 3 of 3 priced on dev. Full suite 170 of 171; the failing test used a fixed date that had passed, fixed in the test. This branch: 179 of 179.
- Smoke test on the public Actor, 9 hotels, 3 credits: 7 priced, 2 correctly free (an independent and an Accor hotel, "cannot read yet"). Charge counts match `chargedEvent` in every run: 4 group, 2 chain, 1 public rate, 1 own. No key in the logs.
- 16:00 Dubai: the owner was told about the residential retries and decided: "we can make exceptions to scrape 100% of the hotels." Publish as it is. The exception is for this supplier only; our own readers still stop at a refusal. READY as 0.1.32 (dev 0.1.149, tag `supplier-test`): new input `useIndependentApi` (on by default), free accounts at most 12 credits a run and only while more than 2,000 are left, texts updated. Dev test: 4 of 5 priced, 12 credits. Published, see above.
- Before that, independents and Accor were ON HOLD: the service wrote on 1 Jan, 21:39 UTC that it retries refused requests through residential or ISP networks. That is against our rule (a refusal means not supported). The owner has a decision card. No calls to the service until he answers.
- Saved tasks without `useGooglePrices: true` no longer return Google prices.

## 1 Jan 2027, 23:25 Dubai — the API refused an immediate start of the prices again
- 403 `cannot-modify-actor-pricing-with-immediate-effect`. A letter to Apify support with the owner's OK solved it 35 minutes later: only support can start prices at once for an Actor without paying users.

## 31 Dec, evening — booking service for independents and Accor (dev build 0.1.147, tag `supplier-test`, NOT published)
- New `src/booking-api.js`: asked last, once per hotel and date, only when no own reader has a price. Own event `independent-stay`; without a price for that event the public Actor never calls it. Owner inputs, dev Actor only: `useBookingApi`, `bookingApiMaxCredits` (default 20), `bookingApiAccountOnly`.
- Independents: 79 of 146 priced (54%), before 14 (10%). Accor: 41 of 48 asked for; 31 of 32 comparable prices equal the hotel's own. Details: docs/SUPPLIERS.md.
- Fixed on the way: hotels with "Barcelona" in the name were taken for Barceló (`src/chains.js`, `src/match.js`). The release candidate has the same fault.
- Tests: 175 of 176; `test/share.test.js` "no storage" fails only under load and passes alone.
- Dev code put back as it was, `latest` still 0.1.139.
- Next: the owner's decision on price and publishing. Whole Accor chains by city (chain mode) are not asked yet, only hotels given by name or address.

## 31 Dec — ScraperCompany test (free credits, dev only)
- 17 independent hotels we cannot read: 11 usable answers (Gulf 3 of 6). Of 11 prices checked, 9 equal to the hotel's own price, 1 needs a correction, 1 wrong. Table: docs/SUPPLIERS.md.
- Nothing built into the Actor. Dev code put back as it was: `latest` is still 0.1.139; the test build is 0.1.140 with the tag `supplier-test`.
- Next: their written permission and how they collect prices (answered 31 Dec: permission with conditions, the owner has not accepted yet). VistaLink: no answer yet.

## 30 Dec — suppliers for Accor and independent hotels (research, nothing bought)
- Best two: VistaLink (Accor and independents, live $20 per 1,000, needs a written agreement) and StayAPI (Accor, Radisson, Wyndham, from $149 a month). Details: docs/SUPPLIERS.md.
- Coverage and accuracy are the suppliers' claims, not tested by us. StayAPI dropped by the owner on 30 Dec (too expensive). The VistaLink letter was sent on 30 Dec with his OK. Next: their written yes, then a small test.
- Evening of 30 Dec: Bluedoor no longer offers its hotel service. ScraperCompany (over 50 booking systems, $2.39 to $8 per 1,000, Accor not mentioned) is a second candidate for independents; not tested, no account opened. It also sells a competing Actor, so written permission is needed.

## 30 Dec, 15:20 Dubai — big test of the chains and release candidate (dev 0.1.136, NOT published)
- 16:25 Dubai: check-out date, number of nights and "each night" merged (39ec75c), dev 0.1.137. The form's example (Hilton + Mandarin Oriental, 3 nights one by one) works live: 5 of 6 priced, New Year's Eve sold out at the Hilton; 3 credits a run, so at most about 90 a month for Apify's daily test.
- 16:50 Dubai, dev 0.1.138 (owner at 16:40: "I agree ... to publish what we have reached at the moment"; prices and lists still to be confirmed by him, so nothing is out):
  - Group price: event `chain-group-stay` $0.008 when a run asks for 4 or more hotels of one chain for one date, `chain-stay` $0.015 below; Marriott with `chainPublicRate` always $0.015 + $0.003, because there every hotel is a call of its own. New field `chargedEvent`. The count is kept over a restart.
  - Clean lists: the Hyatt, IHG and Radisson lists of All the Places are out; those hotels are found on Google (names only). Back: `git revert` of that part. City centres in the list were still worked out with them. Berlin: 27 of 30 IHG and Hyatt hotels priced in 161 s.
  - Dubai 0 of 43: directrate answers 401 "invalid or inactive key" since 16:46 Dubai. The rows are free and say the service could not be used. The owner has to put the new key on the dev and the public Actor.
- 17:00 Dubai: the owner added the key to the public Actor and a build started in the web Console made public 0.1.30. Checked: all 32 files equal `b7841a0` (0.1.29); a live run that asked for the price service on purpose got Google prices only and never called it (`isOwnerActor()` lets only the dev Actor use the key). The next public build is 0.1.31 or later.
- 17:00 Dubai: the owner put the new key on dev too; dev 0.1.139 (same code, new key) works. Dubai with clean lists: 38 of 43 IHG and Hyatt hotels priced in 152 s, 9.75 credits, the others closed or without a chain code. Nothing technical is left before publishing; his OK for the prices and the lists is.
- 17:02 Dubai: the owner approved publishing with the four prices ($15, $8 from 4 hotels of a chain, $18 Marriott public, $4 others) and the clean lists. Apify REFUSED the prices: `403 cannot-modify-actor-pricing-with-immediate-effect`, "startedAt" must be at least 2 weeks away. Nothing changed: price, code, listing and canary of the live Actor are as before (0.1.30, `hotel-stay` $0.004). Apify's guide says the wait does not apply without paying users (ours: 1 user in the statistics); the API does not grant that, the web Console is untried. A submitted change cannot be cancelled, and only one is allowed a month. The owner is asked how to go on. The code must not go out before the prices are in force. The step `pricing` of `publish-brand.py` sends "now" as the start and needs a date 14 days away if the prices are scheduled.
- 17:29 Dubai: PRICES SCHEDULED. The Console could not be used (the owner's Chrome froze on the page), so the owner agreed to two weeks ("we can postpone 2 weeks"). Apify accepted the four events through the API; they start on **13 January 2027, 18:29 Dubai (14:29:45 UTC)**. It cannot be cancelled and no other price change is possible before that. Until then the live Actor stays as it is: 0.1.30, $0.004, old listing and canary. After the start: changelog heading, then `publish-brand.py` check, code, listing, canary (NOT pricing again), then the live smoke test. The old code keeps working with the new prices, because it charges only `hotel-stay`.
- 31 Dec, 22:18 Dubai, dev 0.1.148 (not published): hotels with "Barcelona" in the name were taken for the Barceló chain. Pattern `barcel[oó](?!n)` in `src/chains.js` and `src/match.js`, taken from 3e94190 (branch claude/project-thread-rilcel); its ScraperCompany part is left out, it is not in the approved release. New test fails without the fix. Live on dev, service off: Ohla Barcelona and Barcelona Princess priced with no chain, Barceló Raval still Barceló (Google had only booking sites for it that night). Suite 169 of 169 on the second run; on the first, "no storage: the run goes on alone" in `test/share.test.js` failed once, it waits only 40 ms and passes alone; CI green. The live 0.1.30 has the same fault and gets the fix with the release on 13 January.

(Earlier, replaced by the approval above) **Owner's card answer, 30 Dec 16:11 Dubai: do not publish now.** The live version is 0.1.29 (the input page alone, his separate OK at 16:32); nothing of this release (code, prices, listing, canary) goes out without a new OK. The letter is not sent.

Owner, 30 Dec 14:10 Dubai, "yes go ahead": big test, then publishing only after he has seen the result; about $15 per 1,000 for chains of the service, $18 with Marriott's public rate; letter to the developer of `boncross` only after he has read it.

**Test.** 12 cities (London, Dubai, Orlando, New York, Jeddah, Paris, Toronto, Barcelona, Berlin, Istanbul, Singapore, Bangkok), two dates each between January and July 2027, one to three nights, seven chains, no price from Google in the output.

| Chain | Priced | Public price with tax against Google's official one |
|---|---|---|
| Marriott | 191 of 200 | public rate 2 of 2 equal here, 14 of 14 on 30 Dec morning; the member rate is typically 2 to 5% lower |
| IHG | 189 of 194 | 85 of 87 equal, 2 within 5% |
| Hilton | 180 of 184 | 62 of 83 equal, in 18 Google shows the member price (ours gives both), 2 within 5%, 1 off |
| Hyatt | 143 of 146 | 30 of 32 equal, 2 off by 6% |
| Choice | 53 of 58 | 28 of 31 equal, 2 within 5%, 1 off by 19% (Coco Key Orlando, second date equal) |
| Premier Inn | 21 of 46 | 15 of 15 equal; Middle East hotels are on another website the service does not read (14) |
| **Six chains** | **777 of 828 (94%)** | **222 of 250 equal, 18 member price, 6 within 5%, 4 off** |
| Melia | 50 of 52 | 9 of 27 equal: 7 of 7 too low in Paris and most of Barcelona (probably the city tax), no facility fee in New York, 27% above in Dubai. LEFT OUT |

- Of the 51 without a price 23 were sold out, closed or had a minimum stay, 14 were Premier Inn Middle East, 9 were beyond the test's cap of 25 credits a run.
- Bangkok has no comparison (Google answered 3 of its hotels when the count was made). Istanbul: Google shows booking sites only for 25 of 25 hotels, the hotels' own price exists only through us.
- Raw data and the comparison script: project files `brand-direct/data/bigtest-30dec/`. Credits 372.5 of 1,000 used, project spend $8.2 of $10.

**In the release:** brand prices first, Google only as an option (`useGooglePrices`); events `chain-stay` $0.015 (instead of `hotel-stay`) and `chain-public-rate` $0.003; the new input page (PR 7); README, listing, changelog; canary with one Hilton a day through the service.
- Rules for the service (`src/paid.js`): 250 credits a run for paying accounts, 3 for free ones (the example of the form: one Hilton, three nights) and only while more than 500 credits are left in the month. Never without a price for the event, never beyond the customer's maximum cost.
- An independent critic read the candidate: no case of a charge without a price. Fixed after it: two addresses of one chain hotel were charged twice; one unsold hotel could stop the service for the whole run; public rates were bought beyond the budget; the credit cap started again after a restart; the service alarm could never fire; the release script now refuses to publish code before the new prices are in force.
- Not fixed, known: answers of a date that were bought but not yet delivered are asked again after a crash.

**To publish** (each step only after the owner's OK): he adds the secret `DIRECTRATE_API_KEY` to the public Actor, then `brand-direct/release/publish-brand.py` check, pricing, code, listing, canary, then a smoke test. Apify may ask for 14 days' notice for the new events when there are paying users; the script waits for that. Saved tasks change: no Google price or gap without `useGooglePrices: true`, and $15 instead of $4 for the six chains. Way back: publish commit `b7841a0` (the live code of 0.1.29); it charges only `hotel-stay`.
**To tell him first:** All the Places collected some of our hotel lists against robots.txt (Hyatt, Radisson) or through a proxy (IHG, Radisson); directrate does not confirm that no bot protection is bypassed.
**Not covered:** Accor, Radisson, Wyndham, Melia, Kempinski, Jumeirah and about 9 of 10 independent hotels.

## 30 Dec, 14:00 Dubai — Marriott: member rate by default, public rate as a paid extra (dev 0.1.132, not published), and another Actor as a source
- Owner, 30 Dec: "ok" to member rate by default + public rate as an extra at about $18 per 1,000 stays, prepared on dev only. Final prices wait for the comparison below.
- Built: `chainPublicRate` (off by default, in the input form). Off: member rate, `priceFor: "members"` and a sentence on every row. On: one `/shop` call per hotel gives both rates (1 credit, was 1.25); second event `chain-public-rate`, charged only when the public rate came, never over the customer's budget, and never bought when no price is set for the event. A price without a currency is refused (`/shop` keeps it in `hotel.currency`; the first live test showed the gap, fixed the same hour).
- Live on dev: 10 of 10 Marriott hotels with both rates, 14 of 14 in Doha with the default. In QAR, EUR, GBP and USD the amount, currency and conversion are right. `/shop` also returns every room with breakfast and cancellation at no extra credit: not used yet.
- Profit per 1,000 stays, credits at the renewal price ($10.50 per 1,000), Apify's 20% confirmed in its docs (payout = 80% of sales minus platform cost) and in our own pricing record:

| Case | Our cost | At today's $4 | Break-even price |
|---|---|---|---|
| Member rate, 1 hotel of a chain per date | $12.1 | -$8.9 | $15.2 |
| Member rate, 2 hotels | $6.1 | -$2.9 | $7.6 |
| Member rate, 3 hotels | $4.1 | -$0.9 | $5.1 |
| Member rate, 4 or more | $2.7-3.0 | +$0.2 to +$0.5 | $3.4-3.8 |
| Public + member, any number | $10.7-12.1 | at $18 in total: +$2.3 to +$3.7 | $13.4-15.2 |

- The same small-group loss holds for every chain of the service, not only Marriott: each call costs at least 1 credit. Runs of free-plan users bring no income but use credits, so they need a limit. Lite holds 1,000 credits a month, that is 1,000 public or 4,000 member stays. A new paid event or a higher price: at most one such change a month, 14 days' notice once there are paying users.
- `boncross/marriott-room-rates` (owner's yes to a 10-hotel test under $0.25): NOT run. Our Creator plan refuses other developers' Actors (`public-actor-disabled`), nothing spent. Leaving that plan is not advised: it can be taken once only.
  - Its page: public and member rates, all rooms, tax included total, about $3.7-4 per 1,000, 180 stays in 24 s, no proxy or login asked from the user. How it reads Marriott is not said. 802 of 802 public runs in 30 days ended well, 17 users in all, source hidden.
  - One indirect check: its published sample of New York Marriott Marquis (Nov 2026) and our live answer (Mar 2027) give the same tax structure: 14.75% + $110.28 for two nights. Same tax meaning; prices themselves not compared.
  - Apify's Standard Actor Contract (applies unless the developer has own terms): use "for your own internal business purposes", no right to "sublicense, resell, or redistribute access to the Actor". So a paid Actor of ours needs its developer's written consent. Technically possible: an Actor with limited permissions may run another such Actor. Who pays the inner run is not stated in the docs we found.
- Asked the owner: write to its developer, or stay with directrate only.

## 30 Dec, 10:27 Dubai — names fix PUBLISHED as public build 0.1.28 (owner's OK on the card)
- Live code = default branch commit `bd613b8` + `docs/releases/0.1.28.patch`. Nothing else changed: prices still from Google's official offer, same $0.004, same listing, no directrate, no brand-site readers of this branch. The default branch itself does NOT hold the fix yet.
- What it does: accepts correct names it used to refuse ("Hotel Montalembert, Paris", "Hotel de Russie, Rome") and uses far less memory on long lists.
- Checked live: canary 6 of 6; 8 of 8 hotels that 0.1.27 refused now have an official price and were charged once each (10 March 2027, 2 nights); "Hotel Artemide, Dubai" and "The Bowery Hotel, London" are still refused as wrong city and not charged.
- Way back: publish the default branch (`publish.py code`), that is 0.1.27.

## 30 Dec, morning — big chains through directrate, tested on dev (0.1.129, nothing published)
- directrate answered in writing on 30 Dec: use inside our paid Actor is allowed when customers get our results only and the key stays secret. It does not confirm that no bot protection is bypassed. Owner, told this, 30 Dec 09:24 Dubai: "I agree" to go on testing on dev; publishing only with his OK.
- Test: 10 March 2027, 2 nights, 2 adults, five cities, no price from Google in the output. Google's official price for the same stays was collected apart, only to check.

| City | Chains | Hotels | Priced |
|---|---|---|---|
| Riyadh | Marriott, Hilton, Hyatt, IHG, Wyndham, Radisson | 51 | 49 |
| Doha | the same | 45 | 43 |
| Manchester | Premier Inn, Marriott, Hilton, Melia | 42 | 42 |
| Madrid | Marriott, Hilton, Melia | 43 | 41 |
| Nashville | Choice, Hyatt | 56 | 51 |
| All | 9 chains | 237 | 226 (95%) |

### Are the prices right? (within 1.5% = equal)
| Chain | Result against Google's official price |
|---|---|
| IHG 19, Premier Inn 27, Marriott public rate 14, Hyatt 6, Hilton Manchester 4 | all equal |
| Melia | 12 of 13 equal, 1 within 5%, after the fix below |
| Choice | 27 of 30 equal; in 2 Google shows the member price; The Capitol Hotel is $40 lower for 2 nights, probably a hotel fee (guess) |
| Hilton Madrid | public rate is about 6% above Google in all 10: Google shows the member price there, ours equals it in the member row |
| Hilton Riyadh and Doha, Radisson | the service gives no total with tax; the row says `beforeTax`. Doha: 11 of 13 Hilton equal to Google (2 are member prices). Riyadh Hilton: always 20 to 21% under Google's total with tax. Radisson: 8 of 11 are 19 to 20% under it, 3 are 28 to 34% under it, not explained |
| Marriott without the single lookup | member rate only, usually 2 to 3% under the public price |
| Wyndham | member rate only; 5 of 7 are 3 to 4% ABOVE Google's official price, 2 are 15 to 19% under it, not explained. Its public rate would cost 6 credits a hotel |

- "Sold out / not for sale" answers: 5 of 6 with a comparison agree with Google; Holiday Inn Riyadh Rose Yard is "not sold on these dates" for the service while Google shows an official price.
- Small sample: one stay, one date.

### Changed in the code
- Melia prices were doubled for 2 nights: its figure is for the whole stay (239 for 1 night, 641 for 3), the others are per night. Found only by the comparison. Never published: Melia had no hotel codes before today.
- A member rate goes to `lowestMember` and a row with `memberRate: true`, never to `chainApiOfficial`. When both rates are known both rows are given.
- Marriott's public rate (one call per hotel) is asked after all groups have an answer, within the run's limit. Input `chainPublicRate` (default true) switches it off.
- Hotel codes of Premier Inn and Melia are read from the hotel's address on Google; 45 of 45 equal the service's own list.
- With Google prices off, "no seller on Google" no longer stops the question to the chain. A sold-out answer of the chain now gives `no_price` with that reason instead of "cannot be read".
- Out of credits or service down: no price, no charge, `chainApiStatus: skipped`, prices already received stay. The key is removed from every error text; tests look for it in rows and log.
- WoodSpring (Choice) uses its own site without a hotel code: 4 hotels in Nashville without a price.
- Tests: 148 pass. Credits: 108.75 of 1,000 used (refund limit 250). About 0.28 credits a hotel ($2.8 per 1,000 stays on Lite); Marriott with public rate up to 1.25 ($12.5). Project spend about $7.8 of the $10 cap (estimate).
- Radisson and Wyndham, second date (21 April 2027, 1 night, with Dubai): left OUT (`DR_UNPROVEN` in `src/directrate.js`, status `unproven`, nothing asked, nothing charged). Radisson over both dates, 31 hotel-stays: 17 equal Google's price before tax, 3 equal its total with tax, 11 neither, and the answer does not say which it is. Wyndham, 24 hotel-stays: 2 equal, others from 4% above to 39% under. Without them the five cities give 208 of 218 hotels (95%).
- Credits after this: 128.25 of 1,000. Tests: 149; one 40 ms timing test (`no storage`) failed once under load, then passed 6 of 6 alone and 3 of 3 full runs.
- Next: owner's decisions on Marriott's public rate cost and on publishing. Possible: ask directrate what Radisson's and Wyndham's figures contain.

## 29 Dec, night — hotel names from an open list, more independents, long lists and refused names fixed (dev 0.1.120, nothing published)
- Owner, 20:45 Dubai, after hearing that Accor and DirectBooker need a contract: "Yes, continue without them. Don't send anything, and let's find a way." Neither is contacted or called.

### Chain hotels found without Google
- `src/hotel-list.json.gz.b64`, built by `tools/build-hotel-list.py` from All the Places (CC0, 12 Dec 2026): IHG, Marriott, Hyatt, Wyndham, Radisson, Travelodge, 27,949 hotels. Input `useHotelList`, on by default. Other chains, unknown places and places with an unclear name are still searched on Google.
- Live: Travelodge Manchester 73 of 73 and London 84 of 84 priced, no Google request ($0.27 per 1,000 stays). Hyatt, Wyndham, Radisson in Dubai through directrate: 32 of 33, no Google request, 14.25 credits. Those Manchester and Dubai runs came before the area was narrowed to 40 km.
- Against Google's list for Travelodge Manchester: 26 of Google's 27 hotels in common, all prices equal, 1 hotel missing from the open list.
- Open point for the owner before publishing: some of these lists were collected against the site's robots.txt (Hyatt, Radisson) or through a proxy (IHG, Radisson) by the All the Places project.

### Independent hotels
- iHotelier: any hotel, when the same room and rate in the hotel's own Google booking link proves the currency (`src/currency.js`, must fit exactly one currency within 1%). Google's amount is only the proof, never the price given. 7 of 7 hotels on 2 dates; 4 of 4 booking pages opened show the same currency and amounts.
- Closed: eZee (`letsbook.me`) and STAAH refuse (403), GuestCentric is behind a CAPTCHA (our rule: none is solved; two of its pages had been opened in Chrome before this was known).
- 110 independents with a website, by booking system: SynXis 17, none found 17, D-EDGE 12, Mirai 9, derbysoft 8, iHotelier 7, part of a chain 7, GuestCentric 5, Roiback 4, WebHotelier 4, WitBooking 3, 14 other systems or trackers. The large ones are closed, so more readers would add single hotels.
- Structured data (schema.org) on 93 home pages: 21 describe the hotel, none has a price for a date. No generic reader is built.
- Whole sample, 146 hotels, one stay, Google prices off: 14 priced (10%), 94 on a system we cannot read, 9 sites refuse us, 9 names not recognised, 20 other. $0.08, 271 s at 4096 MB.

### Defects found with the whole sample and fixed
- The first run of 146 hotels stopped after 53: out of memory. A short text cut from a page keeps the whole page in memory (62 saved Google pages: 352 MB held by the names alone, 3.4 MB after the fix). What is kept is now a real copy. The live version's exact code finished the same 146 hotels, so this stop was seen in the dev code only.
- 27 of 146 correct names were refused: the hotel's name is also its street ("The Bowery Hotel, New York") or the address has the city in the local language (Roma, Athina, Lisboa). Now 9 to 10. 54 names with a wrong city: none accepted (51 refused, 3 without an answer from Google).
- This second defect is in the live version too. Its code with only these two fixes, on dev, prices of Google as today: 88 of 146 priced instead of 81, no hotel changed identity, 1 hotel lost its own price because Google showed only booking sites that time. Patch: `/mnt/project-files/brand-direct/names-fix/names-fix.patch` (base: default branch = live 0.1.27). Publishing waits for the owner.
- A booking link on a group's website can belong to a sister hotel (Majestic City Retreat links to Majestic Premier). When the booking page names another hotel no price is given (`other_hotel`). Covered by tests, not yet seen live.
- Tests: 145 pass. Project spend about $7.4 of the $10 cap (estimate).
- Next (names fix since published, see 30 Dec): directrate after its written answer; licensed supplier or hotels' own consent for the rest of the independents. Before publishing: README rewrite, memory default, owner's OK.

## 29 Dec, evening — independent hotels: WebHotelier added; Shangri-La and Mirai refuse (dev 0.1.110, nothing published)
- Sample: 146 independent hotels in 12 cities, 80 have an official booking link on Google. That link names the booking system.

| System | Hotels of the 80 | Result |
|---|---|---|
| WebHotelier (`reserve-online.net`; Greece, Italy) | 4 | Added, by Chrome: a plain request is refused (403), the page itself is allowed by robots.txt. 40 stays, all read: 34 priced, 6 without a bookable rate. The one of those 6 opened by hand asks for 3 nights (now reported as `min_stay`). 8 pages: 86 of 86 prices equal, in the hotel's own currency. About $1 per 1,000 stays of compute |
| Mirai (`reservation.mirai.com`; Spain, Portugal, Gulf) | 8 | Closed for good. Plain request refused (403). In Chrome, 3 s between pages: refused at the 12th page (10 stays priced before it). Owner's OK on 29 Dec, 20:14 Dubai, for one more try at a slower pace: 10 s between pages, refused at the 9th page (7 priced before it). Reader kept outside the actor in `/mnt/project-files/brand-direct/unused/` |
| iHotelier / TravelClick | 5 | Off. Prices are open, but the address that names the hotel's currency refuses (403), and a price without a sure currency is not given |
| SynXis, D-EDGE, backhotelengine, hopenapi, WitBooking, RateGain | about half | Closed by robots.txt or refused |
| SiteMinder | 1 | Reader existed; now also understands the older `thebookingbutton.com` links (1 hotel, 2 of 2 stays) |

- Shangri-La: the reader was written, the site opened for the first hotel and answered 403 for the second. Stopped, removed.
- A hotel's own booking link, when Google's page has it, now leads straight to the right reader. No price is taken from Google.
- A page that links to the booking pages of several hotels gives no price instead of a guess.
- Readable now: 5 of the 80 independent hotels (6%). The rest needs the paid service or stays without a price.
- Defect found in both Mirai runs and fixed: stays already waiting in line still reached the site after its refusal (3 pages in the first run, up to 6 in the second). Now the line is called off at the refusal, for Chrome and for plain requests; covered by tests, not by a live refusal.
- Tests: 137 pass. Project spend about $6.8 of the $10 cap.
- Next: directrate for the big groups after its written answer. Before publishing: README rewrite, memory default, owner's OK.

## 29 Dec, afternoon — Mandarin Oriental, Langham, H World and Best Western added; Accor and IHG refuse (dev 0.1.101, nothing published)
- Owner, 14:17 Dubai, on the four ways competitors work: "lets do same like them". Reading agreed with the coordinator: ask the data address behind the hotel page wherever the site allows it, directrate for the groups that refuse. It does not lift the rule against getting past bot protection, bring Google prices back, or approve a payment.
- Owner's card answer, 14:32 Dubai: try the open data addresses of Accor and Best Western although robots.txt closes their booking pages; plain request, stop at the first refusal.

| Site | How it is read | Hotel stays | Priced | Check | Compute per 1,000 stays |
|---|---|---|---|---|---|
| Mandarin Oriental (50 hotels) | room search of the booking page | 24 | 23, 1 sold out | 4 pages, 65 of 65 prices shown are in our rows | $0.41 |
| Langham, Cordis (31) | room search of the booking page | 22 | 22 | 4 pages, 114 of 114 | $0.60 |
| H World: Steigenberger, IntercityHotel, Jaz, Maxx, Zleep (101) | room list + rates of the cheapest room | 24 | 24 | 2 pages, 20 of 20 | $0.46 |
| Best Western group | data address of the booking page | 58 (London, Riyadh, New York, Miami) | 44; 9 use their own website, 3 no room, 1 closed, 1 without a website on Google | 12 London hotels beside Google's official price: 10 equal, 2 differ because Google links to another booking system there | $0.35 to 0.39 |

- All four are plain requests, no refusal in any run, no key.
- H World: the room list shows the member price only, so only the cheapest room has a public price next to it; other rooms are rows with `memberRate: true`.
- Best Western: the answer names no currency. Asked in USD it names the hotel's own currency, the second request is then unconverted. In the US and Saudi Arabia the price is before tax (`priceBeforeTax`, `lowestDirectBasis: beforeTax`), the site gives no total with tax. A resort fee is written in the rate name. Its booking page was not opened, because robots.txt closes it.
- Refused, one plain request each, not repeated: Accor `api.accor.com/bff/v1/graphql` (401, authentication required) and IHG `apis.ihg.com` (403). Both stay for the paid service or without a price (directrate does not have Accor).
- Closed by robots.txt including the price address: Kempinski, RIU, Sonesta, JA, Okura. Shangri-La refuses a plain request; Chrome opens it (5 hotels in our sample, last option).
- Same situation as Accor/Best Western, not tried: Leonardo, Pan Pacific, Taj (25 of 2,578 hotels).
- Chain search in London, Doha, Dubai, New York for Mandarin, Langham and H World: 10 of 11 priced, 1 closed for good.
- Coverage: groups with a working reader hold 267 of the 2,578 chain hotels in our sample (10%, was 5%), 12% with partial Rotana. Some Best Western hotels use their own website and are not read.
- Tests: all pass. Project spend about $6.3 of the $10 cap.
- Next: Shangri-La in Chrome, eZee, other independents. Before publishing: README rewrite, memory default, owner's OK.

## 29 Dec, noon — Travelodge, Rove and FIVE added; Premier Inn and Jumeirah not (dev 0.1.98, nothing published)
- Owner's rule, 29 Dec 12:29 Dubai: Chrome is the last option, after trying to get the price from the brand's site in a lighter way. Its extra cost is accepted (12:23 and 12:29 Dubai).

| Site | How it is read | Hotel stays | Priced | Check against the site's page | Compute per 1,000 stays |
|---|---|---|---|---|---|
| Travelodge | the hotel page, plain request | 55 (Manchester, 2 dates) | 55 | 3 pages: 20 of 29 prices visible, the other 9 belong to the second bed option, which the page shows after a click | $0.31 |
| Rove (10 hotels), FIVE (4) | open data address of their booking page, plain request | 28 (2 dates) | 28 | 5 pages: all 58 nightly prices shown on 4 AED pages are in our rows, lowest price equal on each; FIVE Zurich total equal (482 CHF) | $0.26 |

- Rove and FIVE were first built with Chrome ($1.13 per 1,000 stays, 28 of 28). The plain request gave the same 646 of 648 rows; the other 2 differ only in the number of rooms left. Chrome was dropped.
- Their address with the hotel's details asks for a key (401). It is not used and no key is borrowed: names and currencies of the 14 hotels are kept in `src/engines/ihotelier.js`. Other iHotelier hotels stay unsupported, because the open answer does not name its currency. Rove Al Marjan Island has no booking number yet.
- Premier Inn: the reader worked for one hotel, then the site answered 403 to the next page. Not switched on. The code is kept outside the actor in `/mnt/project-files/brand-direct/unused/`.
- Jumeirah: the booking page with dates stayed on "One moment while we find the best rate" for 60 s and never asked for prices. Not supported.
- Rotana: Google gives short addresses (`rotana.com/{hotel}`); 5 of the 6 Abu Dhabi hotels "without a number" had one and are matched now, only Al Maha Arjaan has none. The site itself refuses after 6 to 7 hotels in a run, at 3 s and at 10 s between pages, so Rotana stays partial (6 of 15 in Abu Dhabi).
- Four Seasons again, 8 other hotels: 8 of 8 priced.
- Rove is now searched hotel by hotel in chain mode (Google's list showed 2 of 10). Dubai by chain, 1024 MB, Google prices off: all 10 Rove and 3 FIVE hotels found and priced.
- SiteMinder and Four Seasons stay on Chrome: their plain requests are refused.
- Tests: 126 pass. Project spend about $6.1 of the $10 cap.
- Next: Kempinski, Mandarin, Shangri-La, H World, then eZee; lighter way first, Chrome last. Before publishing: README rewrite, memory default, owner's OK.

## 29 Dec — first readers of the hotels' own sites (BUILT on dev 0.1.92, nothing published)
- Google prices are off by default on this branch (`useGooglePrices: false`). Google is still used to find which hotels exist and their website address, no prices. A hotel without a price says why.
- Four new or rebuilt readers, each checked on the site's own page for the same stay:

| Site | How it is read | Hotel stays | Priced | Rest | Page prices found in our rows |
|---|---|---|---|---|---|
| Rosewood, Aman | plain data request | 28 | 25 | 3 without rooms, seen on the hotel's page | Rosewood 68 of 68 on 4 pages, Aman 3 of 3 lowest prices |
| Four Seasons | own page in Chrome | 20 | 20 | - | 123 of 123 on 5 pages |
| SiteMinder (direct-book.com, independent hotels) | own page in Chrome | 20 | 16 | 4 sold out, in the words of the hotel's page | 86 of 86 on 5 pages |

- No refusals in these runs. Plain requests do not work at two of them: direct-book.com answers with an automatic browser check and Four Seasons with 403. An ordinary Chrome gets the page at the first answer. No proxy, disguise or solving. If a site refuses Chrome, the run leaves it alone.
- Four Seasons: some hotels show the total with all tax (London), others say tax comes at checkout (Dubai, Paris, Chicago, Doha). The second kind is given as `priceBeforeTax`, `lowestDirectBasis: beforeTax`.
- Why pages stopped or were slow: Apify limits the processor after the first seconds (measured: 1/8 core at 1024 MB, 1/2 core at 4096 MB). Two windows at once at 1024 MB never finished. Now one window at a time and Chrome's cache is kept between pages: SiteMinder page 27-34 s at 1024 MB, 4-6 s at 4096 MB.
- Compute cost per 1,000 stays: Four Seasons $2.25 (1024 MB, before the cache change, so probably less now), SiteMinder $1.65 (4096 MB), Rosewood and Aman $0.30.
- `maxMemoryMbytes` is now 4096 (was 1024: larger memory asked for in earlier tests was silently cut to 1024). Before publishing decide the default: Chrome readers want 4096, the others do not need it.
- Old SiteMinder mistakes fixed: price labelled with the requested currency instead of the hotel's; rates with 0 rooms left counted as bookable.
- Whole city by chain, Abu Dhabi, 4 groups, Google prices off: 17 hotels, 8 priced (Rosewood 1 of 1, Four Seasons 1 of 1, Rotana 6 of 15). Rotana: see the correction above. Aman has no hotel there.
- Project spend about $5.8 of the $10 cap.

## 29 Dec — prices from the brands' own sites, not Google (first test with the private probe)
- Owner's order: prices must come from the hotels' brand websites, not from Google.
- An ordinary Chrome on Apify's own address opens most brand booking pages and shows dated prices. The 15 Dec result (17 of 30 refuse) came from plain HTTP through shared proxies.
- Of 2,578 chain hotels seen in our runs: 15% on sites that show prices and whose robots.txt does not close the page, 37% on sites that close the booking page to robots, 43% on sites that refuse us, 4% not settled.
- Second visit, 41 pages: 35 with prices on the page, 6 with prices in the page's own data call, 0 refused.
- Probe: `probe/src/brand.js` (mode `brand`), skips pages closed by robots.txt. Full results, costs and proposal: docs/PLAN-brand-direct.md.
- Owner's choice, 29 Dec 11:01 Dubai: hotels whose own site refuses us come from the paid service (directrate) instead of Google. Nothing paid yet; before paying, ask directrate in writing about collection and resale.
- Competitor study done: docs/COMPETITORS-brand-direct.md. Rosewood and Aman answer a plain data request without a browser; SiteMinder and the Four Seasons calendar answer Chrome on the data address alone.
- Next: build the first site readers on dev, starting with those four.
- Cost of these tests about $0.41, project about $5.4 of the $10 cap.

## 30 Dec, 16:34 Dubai: new input page PUBLISHED as public build 0.1.29 (owner's OK on the card, 16:32: publish the page alone; price and source of prices unchanged)
- Contents: the two sections below. The brand-price release is not part of it. Live code = commit b7841a0 on claude/project-thread-xsah9m (PR 7, not merged).
- After publishing: canary 6 of 6. Example input (2 hotels, next 3 nights) 3 of 6 priced and 3 charged: JW Marriott Marquis every night, Atlantis The Palm no price over New Year. Mixed Marriott address refused free, `+30d` with 2 nights read as 29 to 31 January, 1 charged.
- Rollback: tag `latest` on build 0.1.28; the old source files are in /mnt/project-files/input-page/rollback/.
- Not seen: the look of the new fields in the Console, because the owner's Chrome does not answer on Apify pages.
- Next release: replace Atlantis in the form's example with a hotel that also sells the coming nights.

## 30 Dec, 16:30 Dubai: check-out date, number of nights, price for each night (first private preview build 0.1.3)
- Ahmed: "You need to put checkout date or number of nights. I want to see the price of those hotels for the upcoming 7 nights, for example. Or upcoming 3 nights". On the publishing card he chose "changes first".
- Form, top part: hotel URLs, check-in, check-out, number of nights, and `stayMode`: each night one by one, or one price for the whole stay. The form starts with "each night" and 3 nights; in code and in saved inputs the default stays "whole stay", so nothing old changes.
- Empty check-in = today when each night or a check-out date is asked for; otherwise 30 days from today, as before. A check-out date counts more than the number of nights. A whole stay has at most 30 nights; single nights go up to `maxDates` (60).
- Reading of his words: "upcoming 7 nights" = 7 prices, one a night; the total for the stay is one click away. Each night with a price is one paid hotel-stay.
- Real test, 5 hotels: next 7 nights one by one 32 of 35 priced in 142 s (Atlantis had no price for 30 and 31 Dec, London Hilton only booking sites on 31 Dec); one stay of 7 nights 4 of 5; 10 to 13 Feb by check-out date 15 of 15. Rove Downtown: the 7 nights add up to 2,344, the whole stay costs 2,338. Old-style inputs (`+30d` with a second date and 2 nights; no date at all) give the same stays as before.
- Tests: 123 pass.

## 30 Dec, 14:50 Dubai: new input page, URLs and date first (first private preview Actor `hotels-direct-rates-preview`, build 0.1.2)
- Owner, 30 Dec: input page like his screenshot of a Marriott scraper, "the user inserts the URL of the hotel", then "The URL and date".
- Form: `hotels` (title "Hotel URLs", two example addresses), `checkIn` with a calendar (date, or "30 days"), then five closed sections: stay and currency, more dates, more prices, whole chain in a city, advanced. No field was renamed or removed. `checkIn` has no example value on purpose: it would add a paid date to every list of dates.
- Code = live code (default branch + docs of 0.1.28 patch, now part of this branch) + the fixes below. No directrate, no brand-site prices: prices come from the same place as in 0.1.28.
- Last test, 55 addresses on build 0.1.2 (stay 10 Feb 2027): 39 priced in 1,063 s, 8 Google requests blocked (another large test ran at the same time). Three address_conflict rows, all correct: two Marriott, and a Best Western test address whose code 33147 is a Brooklyn hotel, not Herald Square (33152).
- CI: the test "time limit during the search" failed now and then since 29 Dec, also on claude/project-thread-8hkfcu. Its 9 seconds were counted from before the start of the program; with 2 seconds or less left, the hard stop comes before the page being read. Now counted from the start of the program (`TEST_TIMEOUT_MS`, local tests only). 10 of 10 on one busy core.
- The address in his screenshot (`dxbsi-sheraton-mall-of-the-emirates...`) is mixed: marriott.com opens Sheraton Dubai Creek for it (seen in Chrome), Mall of the Emirates has the code `dxbml`. Build 0.1.28 refused it with `/overview`, and with `/rooms/` gave the Creek price. Now such an address gives a free row (`googleStatus: address_conflict`) with both names.
- Same 55 addresses, stay 10 Feb 2027: live build 39 priced; first preview build 41 priced (Four Seasons, Accor and Claridge's gained; Atlantis and Grand Hyatt Nashville lost to an unread page that time, Atlantis priced in 4 of 4 runs after it). No address with a known hotel gave another hotel. The second preview build read JW Marriott Riyadh, never answered before.
- Google was slow and blocked more than usual, because the large chain test ran at the same time.
- Saved inputs with `+30d`, `tomorrow` and names run as before. Not seen: how the Console form shows an old `+30d` in the calendar field (Chrome stopped answering). Look at it before publishing.
- Next: owner's OK, then publish as its own release or together with the brand-price release (branch claude/project-thread-8hkfcu merges this form).

## 29 Dec — groups with an everyday name (PUBLISHED as public build 0.1.27 on 29 Dec, 09:46 Dubai, owner's OK; dev 0.1.84)
- FIVE in Dubai: chain mode found 3 hotels one evening and 1 of 3 the next morning, on builds 0.1.25 and 0.1.26 alike. Google's list for "FIVE hotel" changes from one search to the next. Now each hotel of FIVE and of Central Hotels is also searched by its own name. FIVE Dubai 3 of 3 on two dates, Zurich 1 of 1, Central 3 of 3, all priced. On the live build: FIVE 3 of 3, Central 3 of 3, 6 charged once each, canary 6 of 6.

## 28 Dec — speed (PUBLISHED as public build 0.1.26 on 29 Dec, 08:46 Dubai, owner's OK; default memory now 1024 MB; dev 0.1.83)
- Night checks before publishing: both ok. At 02:20 it was 5 of 6: Google showed only booking sites for JW Marriott Marquis Dubai at that moment (free row, right reason), its own price was there before and after.
- After publishing: canary 6 of 6; 5 hotels on 6 dates 30 of 30 priced in 59 s, 30 charged once each, 0 blocks. Rollback: build 0.1.25 and memory 512.
- Hotel lists: all dates in one queue. The first date of every hotel goes first, because it finds the hotel for the others. Each job carries its own date (`day()` in src/main.js, AsyncLocalStorage).
- Page time depends on the proxy address: about a third of the 20 addresses always need 15 to 40 s, the others 1 to 4 s. A slow address is swapped for another; a blocked one still rests and is never replaced.
- A late page (2.5 times the usual time, at least 5 s) is asked once more from an address that answered well before. At most 1.3 pages a second in all.
- 1024 MB instead of 512: a page takes 2 to 3 s instead of 8, because 512 MB is only an eighth of a processor. Cost of 35 stays about $0.003 either way. The default memory of the public Actor must be raised with this release.
- Two real lists of 5 hotels and 7 dates, same day: 227 s and 434 s before; 53 to 66 s and 80 to 113 s after (four runs, median 73 s, goal 75 s). Prices the same for 69 of 70 stays; the other one was for the same night.
- London, 28 new groups: 712 s before, 315 s after, 0 blocks, 202 of 207 priced.

## 28 Dec — restarts (dev 0.1.83, goes with the speed release)
- What is finished is kept in the run's own state (`state.done`, `state.saving` in src/main.js), no longer read back from the result rows. The result table can now change its form without breaking restarts.
- A hotel is noted as "being saved" before its charge and its rows. After a restart only those few hotels are looked up in the dataset.
- Live: Doha, 2 dates, restarted twice in the middle (after 10 and 47 hotels): 82 of 82 stays, none twice, 0 blocks. The dev Actor has no prices per event, so the single charge over a restart is covered by the tests and Apify's idempotency key, not by this run.
- Still open for version 0.2: the form of the new table. The plan waits for the calls with five revenue managers.

## 28 Dec — release A2 + B1 (PUBLISHED as public build 0.1.25 on 28 Dec, 21:45 Dubai, owner's OK)
- After publishing: canary 6 of 6. Hand test on the live build: 3 hotels charged once each, the second spelling free, 100 room rows without extra charge, `+30d` read as 27 Jan 2027. FIVE Dubai: 1 of 3 hotels has its own price on Google for that date. Rollback: build 0.1.24 is still there.
- Contents:
- A2: moving dates (`+30d` and others), 28 more hotel groups (56 now), a slower pace on the free Apify plan, past dates do not stop the others, a cut hotel list is not kept, CI on GitHub.
- B1: `src/rooms.js` reads the room lists already in the Google page (no extra request). Every price button names its seller, so a room is never given to another seller. A list that starts below the public price shows member prices: its rows never set a public price.
- Three gaps: any seller (`parityDiff`), big sites (`gapMajorSites`), same terms (`sameTermsGap`).
- Test with 5 addresses, as on the free plan (Dubai, London, New York, Singapore, 12 chains, 2 nights): 189 hotels, 155 official prices, 20 minutes, 410 requests, 0 blocks, $0.07. Room list for 77 of 155 (50%).
- The same 155 pages read again in raw form: 1,772 room rows of 51 hotels, all names equal, 1,687 prices equal, 85 differ by at most $2 (all Singapore, live currency rate). Google shows the list on and off: 25 hotels lost it and 15 got it within the hour.
- Same terms: 69 comparisons, both prices found in the raw page or in the seller's own line, 0 wrong. Median gap 0%, 47 within 2%. Two rules came out of this check: a rate with breakfast that costs less than the one without also counts, and "free cancellation" of a site without a room list is not believed at the price the hotel sells as non-refundable.
- New groups live, stay 10 Feb 2027, chain API off: 356 of 399 hotels with an official price in 12 cities (London 200 of 211 with all new groups). Ascott, Boudl and APA had 1 of 84, so they are not offered as a chain (`unlisted` in src/chains.js); their names still tell brands apart.
- Memory: 469 MB before, about 200 MB after (page scripts dropped once, node flags in the Dockerfile).
- Project spend on Apify so far about $4.5 of the $10 cap.
- PR 5 merged 29 Dec with the owner's OK.

## 28 Dec — release A1 (PUBLISHED as public build 0.1.24 on 28 Dec, 13:25 Dubai, owner's OK; dev 0.1.68)
- After publishing: the canary ran on the live build, 6 of 6 hotels priced. Hand test: 4 inputs, 2 hotels charged once each, the second spelling free, "Marriott Mena House, Doha" refused with suggestions. New title, SEO texts and example input are live. The chain API is off on the public Actor.
- Canary schedule `hotels-rates-canary`: 02:20, 08:20, 14:20 and 20:20 Dubai, email on failure.
- Clean-up on 28 Dec, owner's OK: public builds 0.1.1 to 0.1.23 and eight finished one-day schedules deleted. Only 0.1.24 is left; to go back to older code, rebuild it from git (0.1.23 = commit 04f64ef).
- Open: Store visibility (Apify reviews the identity check), then release A2.
- One module (src/resolve.js) decides which Google hotel an input means: all listed hotels are compared, the answer is kept for the whole run, refusals come with suggestions. A wrong city, another sub-brand or another country is refused.
- One function (src/stay.js) turns a page into rows for both modes. Right dates and currency or no price. Member price apart, conditional prices marked, no gap for them. Gap in the currency asked for.
- One charge per real hotel and date (another spelling = free row with `duplicateOf`), `idempotencyKey` on every charge.
- `status` and `message` on every summary. Unknown input fields stop the run free of charge. At most 5 locations. 100 hotels without any seller = the rest of the date is not read.
- Page alarm inside the run, canary Actor and docs/OPERATIONS.md (watch, roll back, repair).
- New Store title, description, README, icon.
- Google sometimes answers a search with a page that has its own "Error 500" or stops at "Loading results". Such a page is asked again twice; if it stays unfinished the hotel is `not_read` (free), never "no such hotel".
- Live checks on dev (stay 10 Feb 2027): 337 inputs, 1 wrong hotel (repaired the same day), 184 of 190 typed names right. Address-only inputs: 65 of 86; addresses that hold only a code (Best Western, Accor redirect links) need "address | hotel name, city".
- Price check: 98 of 98 official prices equal the total in the hotel's own booking link; 6 of 6 Rotana hotels equal the public rate on rotana.com. Marriott, IHG, Choice, Radisson, Accor and NH pages could not be opened from a browser (bot check or empty page), so they were not compared by hand.
- Same 337 inputs on the build before (0.1.63) and on the new one: hotels priced right 255 -> 283 of 317; wrong hotels with a price 18 -> 0; wrong city with a price 14 -> 0. The new figure includes one repeat of the 44 inputs that failed, after the repair.
- Riyadh, 28 chains, chain API off: 66 of 75 official prices, 6 minutes, 3 Google blocks, about $0.03. Rotana addresses: 37 of 40 give the right hotel.
- Not repaired: about 1 in 10 addresses hold only a code (Accor, Best Western); if the hotel's site refuses, the row asks for the name (free).
- Canary tested: good run OK, two forced bad runs in a row end as FAILED.

- 16 Dec: weak-chain fixes PUBLISHED (0.1.9). P1 'best actor' on dev: date sweep (checkInDates/dateFrom-dateTo, cap 60, entity resolved once), includeAllOffers (row per OTA, refundable flag, charge when any price), Google entity key/URL input, block breaker in hotel mode. Tests 16/16. P1 PUBLISHED 16 Dec (Ahmed OK), build 0.1.11; smoke OK (2 dates → 2 charges). Next: P2 (monitoring onlyChanges, pacing, parser HTML tests). Spend ≈ $1.2.

- CHAIN MODE (15 Dec, Ahmed chose 'Google chain mode + open APIs'): branch claude/project-thread-zrkkbx. `chains` + `locations` input → every chain hotel on Google → brand.com official price. 28 chains. 3-date test: 80% of 1,073 chain hotels priced, 0 Google blocks (docs/CHAINS-RESULTS.md). PUBLISHED 16 Dec (Ahmed OK) as public build 0.1.8, same $4/1K; smoke 7/7 priced + charged. Spend this step ≈ $0.33.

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
- P0b (15 Dec, Ahmed ≤$1.5): docs/P0b-RESULTS.md. URL-flow official hit 41% → v3 ≈57% (63% best date), 65% with `url | name`. Ceiling ≈69% (Google official offer exists). SynXis browser not viable (~$0.01/hotel). Direct engines ≈0 on top GCC hotels. v3 PUBLISHED 15 Dec (Ahmed OK) as build 0.1.7; smoke 3/3 official prices.
- Apify spend: ≈$0.70 / cap $10.


## 16 Dec — build 0.1.12 PUBLISHED (Ahmed OK)
- URL auto-detect: ranked Google entity verification + short-name fallback + IHG/BW URL names → 85% (51/60) official on chain URLs (was 71%).
- Currency select (16 currencies); Google native curr; direct rows converted via open.er-api.com with fxRate/fxDate/fxSource.
- Smoke: 2/2 ok in AED, 2 hotel-stay charged.
- Next: directrate.dev paid chain API test (key on dev as DIRECTRATE_API_KEY) — waiting on Ahmed's explicit OK (auto mode block).

## 16 Dec — build 0.1.15 PUBLISHED (Ahmed OK): brand-direct fallback (hybrid)
- Chain mode: Google first; for Marriott/Hilton/Hyatt/IHG/Radisson/Wyndham/BW/Meliá/Choice hotels with no brand.com price on Google → directrate.dev comp set (source=chain_api). Key: DIRECTRATE_API_KEY secret on dev + public actor. Cap 25 credits/run.
- Dubai test 8 chains: 93% → 99%. Public smoke (hyatt/wyndham/hilton Dubai): 37/38 priced, 37 charged. Fix 0.1.15: one chain code per hotel.
- Credits: Free 250/month; daily reminder scheduled (9:36 Dubai) → subscribe Lite $10 when <50 left.

## 17 Dec — build 0.1.16 PUBLISHED (Ahmed OK): Rotana own engine (63 hotels) + Marriott public rate via directrate /shop. Smoke 2/2 priced+charged.

## 22 Dec — Riyadh / Cairo / London measured (dev)
- Before city filter: Riyadh 72/82 (88%), Cairo 40/49 (82%), London 145/157 (92%).
- Fix (published as public build 0.1.17 on 22 Dec, smoke test OK): chain mode now reads the hotel address from Google and skips hotels in another country than the searched city, plus brand/sales-office listings. New `address` field on summary rows.
- After: Riyadh 68/75 (91%, 96% of priceable), Cairo 42/47 (89%, 93%), London 140/147 (95%, 96%).
- Sources: almost all from Google's brand.com (official) offer; chain API filled 4 (Riyadh), 0 (Cairo), 7 (London).
- Remaining real gaps: Taj London (ihcl 0/2), Four Seasons, Oberoi/Kerzner Cairo, Rotana Palace Suites Cairo, a few Accor (Novotel/Mercure) without brand.com offer.
- Spend this step ≈ $0.21; total ≈ $2.3.

## 22 Dec — quality pass (branch claude/project-thread-38hk8y, dev build 0.1.39, NOT published)
Defects found in public 0.1.17 and fixed on dev:
- A brand or city alone ("Hilton", "Dubai") returned and charged a random hotel → refused as ambiguous, with suggestions.
- Chain mode let in hotels from other places (Cairo, Illinois; Shangri-La Jeddah under Riyadh) and look-alike names (Cairo Taj Tower, Ginger, an OYO listing) → distance check + brand proof by website or name (src/match.js).
- Rotana rows were all named "Members Rate" and the lowest direct price was the member price → real rate names, `memberRate`, separate `lowestDirect` / `lowestMember`.
- Past or impossible dates, empty input and duplicate inputs were handled badly → clear free message, default date = today + 30, one row per hotel.
- A run stopped by Google blocks looked successful and empty → a row per unread hotel and a status message "X of Y priced".
- `bookingUrl` now opens the hotel's own offer.
Price checks against the hotel's own site, 10-12 Feb 2027: Towers Rotana 720 AED (≈196.05 USD) vs 195.98; W Riyadh KAFD public rate 1,419 AED/night vs 1,416. Hyatt (429) and Hilton (403) refused our browser → not compared.
Checks: 26/26 unit tests; "Hilton" refused live; live chain run Hilton + Taj Cairo 7/7 priced, all in Cairo.
Open: Google blocked ~12-20 % of requests on 22 Dec (seen while the sister reviews actor was running too; shared proxy pool is a possible cause, not proven). Full Cairo runs stopped early, so full-city coverage on this build is not measured yet. Meaning of chain API prices (per night or per stay) is not confirmed against a chain site.

Re-check 22 Dec 11:40 Dubai: full Cairo on 0.1.39 stopped again (11 of 57 Google requests blocked, 0 priced). The old build 0.1.36 on the same input, one minute later: 9 of 50 blocked, 0 priced. So the blocks are not caused by the new code. Before 10:36 Dubai the same day: 0 blocks in about 1,800 requests. While this lasts, chain mode for a whole city gives no prices on the public build either. Cause not known (our own test volume or the shared datacenter proxies). Riyadh and London not run. Not published: Ahmed's OK was tied to a passed city check.

## 22 Dec 14:43-15:05 Dubai — city check PASSED, PUBLISHED as public build 0.1.18 (Ahmed's OK: publish after the check passes)
- Google blocks were gone (0 blocks in about 800 requests). Chain mode, 10 Feb 2027, 2 nights, chain API off, 28 chains, max 20 hotels per chain: Cairo 39/41 priced (old build 42/47), Riyadh 62/73 (65/75), London 131/145 (136/147). The old runs used the chain API, so the counts are not like for like.
- Removed correctly: Cairo Illinois, Cairo Taj Tower, two London Ontario hotels, Shangri-La Jeddah, an OYO listing. No price moved more than 10% except one (The Hari London 699 → 894 USD, not investigated).
- Public smoke test: names 2/2, "Hilton" refused, past date refused, Rotana public + member price, Hyatt Cairo 2/2; 5 hotel-stays charged, all priced.
- Open: Google's list varies between runs, so a real hotel can be missing from one run (Radisson Blu Hotel, Riyadh). When Google blocks, a whole-city run stops at 2% blocked. Chain API price meaning and the Hilton/Hyatt own-site comparison remain unconfirmed.
- Test cost of the whole quality pass ≈ $0.18.

## 22 Dec — 6 more cities measured (dev 0.1.41 = public 0.1.18 code; Feb 10, 2 nights, USD, max 40/chain, chain API cap 10 credits/run)
| City | Priced / hotels | % of priceable |
|---|---|---|
| Kuwait City | 20/26 (77%) | 87% |
| Doha | 65/71 (92%) | 93% |
| Paris | 136/145 (94%) | 96% |
| New York | 191/218 (88%) | 96% (19 with no rates on Google) |
| Miami | 107/117 (91%) | 93% |
| Las Vegas | 77/84 (92%) | 94% |
- Source: almost all from Google's brand.com offer; chain API 1 (Doha). The 10-credit cap left ~26 hotels "skipped" (NY 18) that the default 25 cap would try.
- US resort fees: Google official total = base x ~1.13 (LV/Miami room tax), consistent with base already including mandatory resort fees under the FTC total-price rule (inferred, not verified per hotel).
- Recurring misses: Millennium (Kuwait 2, Doha 2, NY 2; site bot-walled), Four Seasons, Taj (The Pierre), NH Collection.
- Spend ≈ $0.15 this step.
- Resort-fee check (22 Dec): Hilton LV via chain API (hilton.com engine) = our Google official total exactly (Conrad RW $259/$293.65 per night; LV Hilton RW $219/$248.30). After-tax = base × 1.1338 (LV room tax) → resort fee is inside base. Brand sites hilton/marriott/hyatt return 403 (not bypassed).
- directrate credits: 79.44/250 left on 22 Dec (resets 2027-01-16).

## 23 Dec — "keep working until 100%" (PUBLISHED as public build 0.1.19 on 23 Dec, 13:55 Dubai, Ahmed's OK; PR 2)
Ahmed 23 Dec: keep working until the quality is 100%. Working meaning: every hotel of the chain is found, each has the right official price, or a clear, checked, uncharged reason why not.
Found and fixed on dev:
- **Missing hotels.** Las Vegas had 28 Hilton hotels, the chain knows 42. All sub-brands are searched now (232 searches per city, `brandsPerChain` default 25), hotels linked from hotel pages are added, cap per chain 100 (was 30). Las Vegas: Hilton 40 of 42, all chains 116 hotels (was 84). A brand that fills a page is also searched by part of the city (north, south, east, west, airport): this found 17 more IHG and Best Western hotels in London, among them the 3 that one London run had missed.
- **Closed hotels** are recognised from Google's page (13 of the 92 unpriced hotels in the nine cities).
- **`noPriceReason`**: every hotel without a price says why.
- **Chain API asks with the hotel's own code**, read from its web address (Marriott, Hilton, Hyatt, IHG, Choice, Wyndham, Best Western, Radisson). No paid lookup, no name guessing, works for single hotels too. One bad code no longer loses a whole batch.
- **Tax meaning of chain API prices**: Radisson's "after tax" figure has no tax in it (4 of 4 hotels match Google's before-tax price within 5%), so it is now a before-tax price. Best Western has one figure, tax included in UK/EU. Hyatt and IHG give one tax-included figure.
- **Booking link** was lost for sites such as radissonhotels.com or millenniumhotels.com (mistaken for hotels.com). Fixed.
- Real hotels dropped by mistake: Crockfords (LXR Hotels & Resorts), W Las Vegas (partner-run). Fixed.
Price check of Google's official price against the chain's own booking system, 10-12 Feb 2027: Hilton Las Vegas 14/14 within 0.2%, Hilton Miami 7/7 exact, Marriott Miami 2/2, Hyatt 11/12 explained (9 within 0.5%, 2 are a different public rate). Andaz Miami Beach: Google showed 1,885 USD on 22 Dec, the chain and all big booking sites 2,392; on 23 Dec Google no longer shows the 1,885. So Google can hold an old price for a while.
Google blocks: they began 22 Dec 10:36 Dubai after about 40 minutes with up to 6 runs at once of this actor and the reviews actor, and lasted at least one hour after the load stopped. One run at a time: 0 blocks in over 3,500 requests (22 Dec afternoon and 23 Dec). Strong sign of load on the shared proxies, not proof.

City runs, all 28 chains, 10-12 Feb 2027, 2 nights, 0 blocks in about 3,100 requests:
| City | Hotels before | Hotels now | Closed | Priced (Google) | Checked with the chain API |
|---|---|---|---|---|---|
| Las Vegas | 84 | 116 | 0 | 106 | +2 priced, 4 sold out |
| Riyadh | 73 | 73 | 3 | 63 | +2 priced, 1 sold out |
| Cairo | 41 | 42 | 1 | 40 | not needed (Barcelo, not covered) |
| London | 145 | 271 | 2 | 233 | 22 asked: +5 priced, 8 sold out, 6 not on sale, 1 refuses this stay length, 2 without a code |
| New York (60 km) | 218 | 512 | 3 | 472 | 6 asked: +2 priced, 4 sold out |
Riyadh run twice: the same 63 priced hotels with exactly the same prices; only two unpriced listings came and went.
Run time: New York 12 minutes with 8 at once (new default, was 5). The public actor's default time limit is 1,800 s: raised to 3,600 at publishing.
What cannot be filled within the rules: chains with a bot wall and no chain API (Four Seasons, Taj, Millennium, NH/Minor, Barcelo, some Accor) when Google shows only booking sites. These hotels get a reason and are not charged.
Google shows a public rate that is not always the cheapest one on the hotel's site (Hyatt Place Heathrow: Google 211 GBP flexible, site also has 179 prepaid).
directrate credits: about 28 of 250 left, reset 16 Jan 2027. Test spend on 23 Dec about $0.55.

Public smoke test on 0.1.19 (23 Dec): names 3/3, "Hilton" refused, past date refused, all chains in Riyadh 62 of 71 priced in 5 minutes, 62 charged, every unpriced hotel has a reason, 0 Google blocks, 261 MB of 512 MB memory. One price came and went since the morning (ibis Riyadh Olaya Street).

## 23 Dec — fewer chain API credits (PUBLISHED as public build 0.1.20 on 23 Dec, 16:35 Dubai, Ahmed's OK; PR 3)
Ahmed 23 Dec: watch the directrate credit, avoid subscribing, tell him if it becomes necessary. 28.19 of 250 left on 23 Dec 16:30 Dubai (reset 16 Jan 2027). All use so far was our own tests; the public actor has no outside users yet.
- The chain API is no longer asked when Google shows no seller at all: 25 answers so far, 0 prices.
- No paid hotel lookup (1 credit per chain and city); hotels without a chain web address are not asked. No second try for hotels in error.
- Limit per run 10 credits (was 25), never above 25. With no credits left the run goes on with Google prices only.
- Estimate on today's five cities: about 13 credits instead of about 34. Such hotels no longer say "sold out at the chain", only that nobody sells them on Google.
- The daily check (9:36 Dubai) reads the usage page, which costs no credits.
- Do not spend credits on tests before 16 Jan: use `useChainApi: false`.

Public smoke test on 0.1.20: Hyatt Regency Cairo West 500 USD and W Riyadh KAFD 931 USD priced and charged, "Hilton" refused, Days Inn Bronx (no seller) not charged and the chain API not asked, past date refused, 0 Google blocks. 27.19 credits left.

### Can we top up instead of subscribing? (checked 23 Dec on directrate.dev pricing and terms)
- directrate has no one-time top-up on its pricing page or terms. Free stops at 250 a month; the smallest paid plan is Lite, $10 a month for 1,000 credits.
- Lite can be cancelled any time and stays active until the paid month ends. Unused credits do not carry over. First payment refundable within 14 days if under 25% of the credits were used. Tax may be added.
- Pay-as-you-go exists: directrate's own Apify actor `mu0i/hotel-rates-award-points`, $0.003 per quarter credit ($12 per 1,000 credits), no monthly fee. On an Apify Free plan it is limited to 5 credits a run and 50 a month. Using it needs a small code change; not built, and not checked whether Ahmed's Apify credit covers it.
- Ahmed's decision (23 Dec): avoid paying without need, but we can pay if it is necessary or important. The daily check tells him when and why, and he decides. Nothing needs paying now. Customer runs = the actor's total runs minus our own runs (45 and 45 on 23 Dec, so none yet).

## 23 Dec — no failures (PUBLISHED as public build 0.1.21 on 23 Dec, 20:11 Dubai, Ahmed's OK)
Ahmed 23 Dec: "have this actor be the best-performing actor. I don't want any failure."
What could break a run, and what happens now:
- **Google blocks (the main risk).** Three big cities at once on the old rule (stop above 2% blocked): Miami 0 of 179 and New York 0 of 329 priced, Paris 23 of 234. Slowing down alone did not help (Miami 0 of 109), because the old code took a new proxy address for every request and kept meeting blocked ones. Now: a fixed set of 20 datacenter addresses per run, a blocked one rests 4 to 16 minutes and is not replaced, waits of 10 to 60 s, half speed after a block, a 5 minute break when 8 of the last 40 are blocked, stop only at the third time. A blocked page is asked once more at the end (Ahmed's choice on the card, 23 Dec). No residential proxies, no stealth.
- **Restart or move to another server.** Progress is saved; the run goes on with no hotel twice. Doha was restarted by force at 27 hotels: 85 of 85 hotels, no duplicates.
- **Time limit.** The run stops in time and lists unread hotels as free `time_limit` rows. New York with a 7 minute limit ended well.
- **Network trouble** is retried twice; pages without prices are read once more.
- **Chain API down or out of credits:** left alone after 8 failures, at once when the quota is used up, or after 4 minutes. Google prices still come.
- Whole-run tests on a fake network (`test/run.test.js`) cover all of these. 52 tests pass.

Same three cities at the same time on 0.1.61 (10-12 Feb 2027, chain API off, 512 MB):
| City | Priced | Still blocked | Blocks on the way | Time |
|---|---|---|---|---|
| Paris | 217/242 | 2 | 31 of 630 | 36 min |
| Miami | 242/269 | 1 | 34 of 684 | 40 min |
| New York | 388/430 | 1 | 32 of 862 | 41 min |
Alone on 0.1.56: Kuwait City 23/29 (4 min), Doha 76/85 (6 min with the restart).
Public default time limit is now 7,200 s (was 3,600). Smoke test on 0.1.21: 6 of 7 hotel-stays priced and charged, "Hilton" refused, one blocked page read at the end.
Open: three cities at once are slow (about 40 minutes). A run in a customer's account uses that account's proxy addresses, so customers should not disturb each other; not proven.

## 24 Dec — shared speed (PUBLISHED as public build 0.1.23, Ahmed's OK; dev 0.1.63)
Runs of this actor in one Apify account share the proxy addresses, so they now share one Google speed: each run leaves a sign of life in the named storage `hotels-direct-rates-speed` and divides the speed by the number of runs alive (`src/share.js`). It cannot work across customers: a run sees only its own account's storage. On Apify's free plan (5 addresses) the address set is 5 instead of 20.
Same three cities at the same time:
| City | Priced | Still blocked | Blocks on the way | Time (before) |
|---|---|---|---|---|
| Paris | 219/240 | 0 | 0 of 607 | 13 min (36) |
| Miami | 249/275 | 0 | 6 of 669 | 20 min (40) |
| New York | 381/427 | 0 | 5 of 823 | 25 min (41) |
One measurement each, about an hour after the previous test, so part of the gain can come from rested addresses.

Found while publishing: on public build 0.1.22 the sharing silently did nothing, because with limited permissions an Actor cannot open a named storage that another Actor (our dev one) created. Now each Actor has its own storage, `hotels-direct-rates-speed-<actor id>`, and a run says in its log when it cannot share. Consequence: the dev and the public actor do not share speed with each other, so do not run big tests on both at once.
Smoke test on 0.1.23, two runs at once: Kuwait City 3/3, Doha 13/13 (Hilton), 16 charged, 0 blocks; the log shows the speed shared and then back to normal. The three-city test was done on dev 0.1.62, not repeated on the public build. 55 tests pass.
PR 3 merged 24 Dec.

## 28 Dec — study and improvement plan (no code changed)
Ten agents studied the actor, five others debated the plan in two rounds. The final plan waits for Ahmed's approval; it is kept in the project files (`plan-10/PLAN-FINAL.md`), not in this repository. Next after his OK: step 0, then release A1 (right hotel, charged once, true reasons).
