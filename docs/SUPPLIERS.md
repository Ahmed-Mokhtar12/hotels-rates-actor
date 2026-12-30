# Rate suppliers for Accor and independent hotels
30 Dec 2026. Source: the suppliers' own public pages. No supplier API was called, nothing paid.
Coverage and price accuracy are therefore the suppliers' claims, not our measurements.

Decision, 30 Dec: the owner dropped StayAPI as too expensive. Only VistaLink stays open; its letter was sent on 30 Dec with the owner's OK, waiting for the answer.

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
