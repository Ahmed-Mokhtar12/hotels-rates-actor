# GitHub search for code that helps us read hotels' own prices (29 Dec 2026)

Asked by the owner on 29 Dec: "search in github for any repo could help us". About 70 repository searches on GitHub plus web search; 23 repositories downloaded, their README read and the relevant files looked at. Not a full code audit, and none of their code was run.
Rules used to judge: price from the hotel's own site, no getting past bot protection, no logins, a licence that allows use.

## Result
No repository opens a booking system or chain that refuses us today. Two things found on the way are worth more than the code: open hotel lists, and the hotel groups' own official channels for AI assistants.

## Worth using
| What | Gives us | Limits |
|---|---|---|
| `alltheplaces/alltheplaces` (code MIT, data CC0) | Weekly hotel lists of about 50 hotel brands, with the address of each hotel's own page. Could replace Google for finding chain hotels | No prices. Of the 6 groups checked, IHG, Accor and Hyatt are good, Marriott and Hilton partial, Best Western mostly US |
| `asherish/hotel-chain-map` (code MIT, data CC0) | The same lists, cleaned, for 6 groups: 31,943 hotels, all with a website address | Same data, weekly |
| `robortdog/agentlens` (MIT) | Address patterns of booking systems, to add to `src/detect.js` | Recognises systems, reads no prices |

Check against our own sample (1,620 hotels of the 6 groups, compared by name only, near-exact match): 1,165 found (72%). IHG 266 of 290, Accor 219 of 249, Hyatt 87 of 104, Marriott 392 of 493, Hilton 174 of 372, Best Western 27 of 112. Some of the rest are other spellings, some are missing from the list (no Hilton in Qatar). A name match was not checked by city, so read these as estimates.
Some of their spiders ignore robots.txt or use a proxy. We would only use the published open data; whether that is acceptable to us is an open point.

Independent hotels: `Overture Maps` places (open licences, website field) is the open source to look at next. Not downloaded or measured.

## Official channels for AI assistants (not GitHub code, found during the search)
| Channel | Seen | Permission |
|---|---|---|
| Accor, "ALL Accor" connector | Tested 29 Dec by 3 questions through the owner's connected account. One question returned 50 hotels (49 with a Dubai position, 1 Sharjah) for 10-11 Feb 2027 with the public price (and the member price where there is one), including all 5 Accor hotels of our Dubai sample. Room detail for Novotel Al Barsha: 10 room types, tax and fee listed apart ($45.75 + $10.29 tax + $4.08 fee) | Accor's legal notice forbids commercial use and repeated extraction of site content. The connector's own terms were not found. Needs Accor's written yes |
| DirectBooker | Not tested. Says it carries direct rates of independent hotels through SiteMinder, Mirai, Roiback, Cendyn, eviivo, Blastness, and of Best Western and Radisson: our biggest gap | Terms of service 5.3 and 5.5 forbid automated use and storing or reselling without a separate written licence. Request form: https://forms.gle/rpDntV8HeFx2ZkaJ9 |
| Wyndham connector | Not tested. Its page says real-time price and availability | Wyndham's terms forbid robots and commercial use. directrate already covers Wyndham |
| Direct Hotels (`Nicositter88/direct-hotels-plugin`) | Not tested. 425,000 hotels with the link to their own site, no prices | Terms allow automated access; no bulk export; some data comes from Google Places, reuse unclear |

Nothing of these is built in. They are not to be called from the Actor without a written yes.

## Looked at and not used
| Repository | Why not |
|---|---|
| `remybroun/marriott-mcp` (MIT) | Works by building up a browser profile that passes Marriott's bot protection. Against our rule |
| `markswendsen-code/mcp-ihg`, `mcp-hilton` | Browser automation with a login; no licence file |
| `melisamalala/tulia-pricing-api` | Reads one eZee hotel by plain request. No licence file, and outdated: see below |
| `latentlark/total-price-truth-auditor` | Reads Guestline and Net Affinity (UK, Ireland) in a browser, for hotels that authorise it. No licence file. The two systems are an idea for later |
| `lesleslie/synxis-crs-mcp`, `matesjara/xcale-mcp-server` | Need a key that the hotel or chain gives |
| `JellyNekoNeko/toyoko-tracker` (MIT) | Japanese chains (Toyoko, Dormy, Route Inn). Toyoko's booking page is closed by robots.txt |
| `iquota/iquota-mcp` | Small own list of contracted hotels |
| `hsusuwei/marriott-rates` | Copies a third-party price site |
| `Pablodd1/hotel-rate-intelligence` | Prices from TripAdvisor's data, not the hotel; disguises itself as Chrome |
| `nkanven/All-Accor-Hotels-Scraper`, `prajwalpoojary/price-parity`, `acarras92/*`, `fredsun02/hyatt-room-calendar`, `PEDROVC9/rate-parity-check`, `f20230125-sudo/rate-truth`, `valentin-nocodefactory/*` | Hotel info only, paid scraping service, runs inside a visitor's browser, comparison logic only, invented prices, or one hotel's own site |
| `morluto/rea`, `gryszzz/reverse-engineer-everything` | Checked earlier on 29 Dec, see COMPETITORS-brand-direct.md |

## Side finding for the eZee reader
eZee addresses (`live.ipms247.com/booking/book-rooms-…`) of 2 hotels now lead to `letsbook.me/booking/…`. A plain request from Apify gets the page (200, on 15 Dec it was 403). It is an empty page that loads prices later, so a price has not been read yet. Runs: 2 probe runs, about $0.001.

## Next
1. Licence requests. The owner said on 29 Dec to ask both, and to see the texts before anything is sent. Texts are ready, not sent.
   - DirectBooker: only route is its Commercial Use Inquiry form. The form says commercial use is not offered today and that it registers interest, so a yes is uncertain.
   - Accor: `accor.openapi.support@accor.com`, the address in the terms of service of developer.accor.com. Use in production needs a contract with Accor.
2. Try the open hotel lists on dev for Accor, IHG and Hyatt instead of Google's list.
3. eZee reader on the new `letsbook.me` address (thread "Get prices from hotel brand websites").
