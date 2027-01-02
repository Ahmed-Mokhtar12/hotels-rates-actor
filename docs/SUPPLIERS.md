# Rate suppliers for Accor and independent hotels
30 Dec 2026. Source: the suppliers' own public pages. Nothing paid.
Coverage and price accuracy are the suppliers' claims, except the ScraperCompany test of 31 Dec below.

Decision, 31 Dec: the owner chose ScraperCompany for the hotels we cannot read; it is in use on the dev version only. StayAPI dropped by the owner on 30 Dec (too expensive). VistaLink: letter sent on 30 Dec, no answer yet; now only a backup.

## Result
| | 1. VistaLink (London) | 2. StayAPI (Singapore) |
|---|---|---|
| Independent hotels | Yes, 129 booking systems, SynXis among them | No (booking sites and Google only) |
| Accor | Yes: Accor is 19% of the comparisons in their own study | Yes, "every call hits Accor live" |
| Radisson, Wyndham | Wyndham yes; Radisson not seen on the pages read | Both, public and member prices |
| Price per 1,000 stays | Live $20 ($15 in batches of 1,000+ hotels); stored price up to 7 days old $2 | $14.90 ($149 a month, 10,000 requests); $32.70 ($49, 1,500); $4.50 ($450, 100,000) |
| Minimum | None, prepaid; charged only when a price is returned | Monthly plan |
| Free trial | $5 credit a month, no card; live test key 30 rows a day | 50 requests once, no card |
| Tax | Total with tax, tax and fees split | Radisson and Wyndham examples show total with tax; Accor to be checked |
| Right to use in our paid actor | NOT without a written agreement (terms 5.3) | Allowed inside own products (terms 4.2), but not a service whose main purpose is passing on their data. We are close to that line: written yes needed |

StayAPI: 1 request = 1 credit. The Accor search returns many hotels per request, so the real cost there can be lower.

## Recommendation
VistaLink first: the only one found that covers both gaps with the hotel's own price. StayAPI second, for Accor, Radisson and Wyndham only.

## Open points, both suppliers
- Neither shows a licence from Accor or the hotels. They give rights to their own output only.
- VistaLink does not say how it handles sites that block it. StayAPI says it uses public data without login and "does not circumvent paywalls or other paid access controls", which does not cover bot protection.
- VistaLink's terms also forbid benchmarking without written consent, so the test waits for their yes.
- VistaLink's own study has only 3,609 of 716,974 comparisons in the Middle East. Gulf coverage must be tested. Hotel lookup is free and tells whether a hotel can be priced.
- VistaLink is young (its v2 live prices opened 15 Oct 2026). No independent review found for either.

## Second look, 30 Dec evening: Bluedoor, ScraperCompany, HotelPricesAPI
Read from public pages only. No account, no key, nothing sent.

| | VistaLink | ScraperCompany (Canada) | Bluedoor (Seattle) |
|---|---|---|---|
| Offered today | Yes | Yes | No: all hotel, pricing and terms pages answer 404; the site now sells a public-records tool |
| Independent hotels | 129 booking systems, SynXis named | "Over 50" booking systems, list not published | Archive of 10 Aug 2026: 250k+, SynXis, SiteMinder, Cloudbeds, US listings |
| Accor | Yes | Not mentioned on the pages read | Not listed |
| Price per 1,000 stays | $20 live, $15 in batches, $2 stored | $8 pack ($20 one time), $4.90 / $3.17 / $2.39 on the $49 / $99 / $299 plans; "few" hotels cost 19 credits instead of 4 (about 5 times more) | Paid price never shown |
| Tax | Total with tax, split | Each rate says if tax is included; can be empty when the hotel's system does not say | Not stated |
| Public or member rate | Flagged | Flagged, kept apart | Not stated |
| Use in our paid actor | Written agreement needed (5.3) | Allowed "in your own products" (8), but not reselling access or a competing API service without written permission. It sells the same kind of Actor on Apify at $6, so ask in writing | Terms page gone |
| How prices are collected | Blocked sites: not said | Public booking page, no login; retries; a refusal gives an error, free. Says nothing on bot protection. Not a licence from hotels | Not stated |
| Free trial | $5 a month | 50 credits (about 12 stays), 500 more with a card | Gone |

- Bluedoor: closed, drop it.
- ScraperCompany: second candidate for independents, cheaper than VistaLink. It does not replace VistaLink for Accor. Tested on 31 Dec, see below.
- HotelPricesAPI: $0.08 to $0.20 per 1,000, but its prices look like booking sites' prices, not the hotel's own. Does not fit.

## ScraperCompany test, 31 Dec 2026
17 of the independent hotels we could not read, stay 10 to 12 March 2027, 2 adults, on the free credits. Not a random sample: chosen for a mix of cities and booking systems, so read the share as a rough guide.

- Coverage: 12 of 17 gave an answer, 11 of them usable (65%). First list of 12: 7. Gulf: 3 of 6. Our reader: 0 of these 17, and 10% of all 146 independents.
- Read: SynXis, D-EDGE, Mirai, Simple Booking and others. Not read: Arabian Courtyard, Majestic City Retreat, Sura Hagia Sophia, Riva Surya, Arthouse (no answer in 90 seconds).

| Hotel | Supplier, cheapest public, stay | Checked against | Result |
|---|---|---|---|
| Al Mashreq, Riyadh | SAR 1,779.68 with tax | booking page: 890 x 2 (Google showed 1,977) | Equal; better than Google |
| Hotel Artemide, Rome | EUR 599.45 with tax | booking page: 599.45 | Equal |
| The Ludlow, New York | USD 449 a night before tax | booking page: 449 | Equal |
| Triumph Plaza, Cairo | USD 80 a night before tax | booking page: 160 for 2 nights | Equal, but the rate is for Egyptians and residents only and is marked "public"; came in USD although EGP was asked |
| The Goring, London | GBP 1,415 | Google official: 1,411 | Equal |
| Lisboa Pessoa, Lisbon | EUR 401 | Google official: 401 | Equal (needed the booking link, not the home page) |
| Gevora, Dubai | AED 1,895; member 1,522 | Google official: 1,895; member 1,522 | Equal, both |
| Hotel Jazz, Barcelona | EUR 356.61 | Google official: 357 | Equal |
| Hotel Fabric, Paris | EUR 543.80 | Google official: 544 | Equal |
| Ohla Barcelona | EUR 532.50 | Google official: 585 | Stay total without city tax, and given as the price of one night: needs a correction from us |
| Al Khoory Atrium, Dubai | AED 2,295.96; member 0 | Google official: 882 | Wrong; it was not charged |
| Grand Excelsior Deira, Dubai | AED 1,230 | nothing to compare with | Not checked |

- So of 11 prices checked, 9 equal within 1% (one of them a residents-only rate marked public), 1 needs a correction, 1 wrong. Ohla and Al Khoory are the same booking system (bookcore.backhotelengine.com); its pages refused our browser (403), so they were not opened again. Leave that system out or test it apart.
- Credits: 48 of 50 used for 11 charged answers. The hotel that did not answer within our 90 seconds was charged 4 credits although the site says failed calls are free: ask them, and wait longer than 90 seconds.
- Before use: reject a price of 0, detect "residents only" rates by name, check currency, check price against total.
- Still open: they sell the same kind of Actor and their terms (8) forbid a competing API service without written permission; they do not say how they get past sites that refuse automated reading (SynXis, D-EDGE and Mirai refused us). Both need a written answer before any use in the paid Actor. Asked in writing on 31 Dec; answered the same evening: permission given for this one Actor, with conditions, accepted the same evening. On bot protection they gave no direct answer. Conditions are kept outside this repository.
- Data: /mnt/project-files/licensed-supplier/scrapercompany-test/ (results.json, google-reference.json).

## ScraperCompany on the dev version, 31 Dec 2026 evening
Built into the dev Actor (branch claude/project-thread-rilcel, build 0.1.147, tag `supplier-test`), asked last: only when our own readers have no price. Nothing published.

### Independent hotels, the full list of 146, stay 10 to 12 March 2027
- With a price: 79 of 146 (54%), before 14 (10%). 66 through the service, 13 read by ourselves. In the first run 68; 11 more after a second try with the hotel's booking link and better reading of the answers.
- First run, 40 service prices with the hotel's own price on Google beside them: 33 equal within 1.5%, 1 within 5%, 5 lower (a real cheaper prepaid rate or a price before tax), 1 much higher (Triumph Plaza: Google shows the residents-only rate, ours is the lowest for everyone). 15 had nothing to compare with.
- The 11 added later: 5 equal, 2 within 5%, 4 before tax and so lower.
- Not priced, 67: booking system not supported or no rates 26, refused 4, name not identified or two hotels with it 13, closed 4, no website on Google 5, about 9 belong to chains, the rest sold out or not proven.

### The same 146 on 2 Jan 2027 (dev build 0.1.166, same stay)
- With a price: 107 of 146 (73%): the 79 above and 28 more. 10 of the new ones by our own free readers, 12 through the service, 6 Marriott hotels through the chain service (member price only).
- Not priced, 39. Nothing to read, 23: closed 4 (Blakes, Coral Deira, Jane, Navalai); no room 3 (Electra Palace, which has prices in June, Plaka, G-Rough); no website on Google 6 (Carlton Palace, Dubai International, Al Khozama, Nobu Riyadh, Roger Smith, Executives Olaya); name not found or renamed 10 (Grands Boulevards, Nassima Royal, Copthorne Lakeview, Shaza, Warwick, Vault Karakoy, Ariyasom, Cairo Pyramids, Burj Rafal, Golden Sands Creek).
- Website refuses us and the service, 9: Rookery, Hazlitt's, Batty Langley's, Memmo Alfama, Hotel da Baixa (GuestCentric), Providence, Sofitel Obelisk, 10 Karakoy, Seven Hills.
- Not supported, 7: Regina Louvre (Namastay), Narcissus (RateGain), Empress Zoe (SabeeApp), XVA (ResAvenue, price not proven), Longchamps, Witt (no booking link found), Kempinski Nile (robots.txt closed). To ask the service for: Namastay, SabeeApp, RateGain, ResAvenue.
- The service names an amount after the currency asked for even when the page ignored it, and can say "tax included" when it is not. Both are checked now, see `readAnswer` in `src/booking-api.js`.

### Accor (their answer of 31 Dec 21:33: supported, same price)
- Two dates (10 March 2 nights, 18 May 3 nights), Gulf, Cairo, Paris, London, New York, Miami, Singapore: 41 of 48 hotels asked for came back with a price.
- 31 of 32 comparable prices equal the hotel's own price on Google within 1.5%, once the tax the site itself adds is counted. The other one had only a member price.
- Public Accor prices often come before tax and are labelled so; member prices have the tax.
- Not read: SLS, Delano, Mondrian (own booking sites), some Adagio and Movenpick where the tax is not stated and there is nothing to check against.

### What was learned
- On the same evening the service stopped naming the booking page in its answers, and one price (Riva Surya) came out twice too high in our test. Fixed: without a total for the stay, a price is given only when the hotel's own price elsewhere proves whether it is for a night or the stay.
- "No render worker available" is a busy service, not a refusal: we wait and ask again, up to 3 times.
- 588 credits used in all, 11,912 left. Most hotels 4 credits.

## Checked and not chosen
- Aggregate Intelligence: brand sites included, sold to travel technology firms; price and terms by quote only. Backup.
- Lighthouse: brand-site prices, but its terms forbid sharing without written consent; price by quote.
- Fornova, RateGain: no public API terms or prices.
- ScrapeGuys: no Accor, no independents, resale forbidden, advertises bot-protection bypass.
- Makcorps, HasData, Xotelo, Veetal: booking sites only. Duffel Stays: booking-site and agency sources.
- OPTIMAND: checked 29 Dec, did not fit. Accor and DirectBooker: not contacted (owner's decision).

## Test plan after a written yes
1. Free lookup: our 146 independent hotels plus Accor hotels in Dubai, Riyadh, Doha, Cairo.
2. About 30 live prices on two dates, compared with the hotel's own page.
3. Go on only if independents rise clearly above today's 10% (14 of 146) and prices match with the same tax.

## Sources
vistalink.com: /developers/pricing, /terms-of-use, /developers/docs/hotels, /developers/docs/changelog, /research/where-to-book
stayapi.com: /apis/accor, /apis/radisson, /apis/wyndham, /terms
scrapercompany.com: /hotel-direct-rates-api, /pricing, /terms (10 Dec 2026), /docs/reference/official, /docs/guides/official-site-rates
bluedoor.sh: / and the archived /apis/hotels of 10 Aug 2026 on web.archive.org
