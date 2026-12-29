# How other Apify actors read hotel brand prices (study, 29 Dec 2026)

Sources: Store search (20 queries, 330 actors, 65 kept), documentation and run counts of 25 actors via the Apify API. All 25 hide their source code, so a method is "stated" (written in their documentation) or "guess" (from memory size, wording). No competitor actor was run or bought.

## Two groups
1. Google Hotels readers: most of the 65, including the most used ones (vittuhy, kestrel). Not brand sites.
2. Brand readers: about 20 small actors, 0 to 19 users a month each.

## Brand readers
| Actor | Runs in 30 days (ok/all) | Price per 1,000 | Method | Usable under our rules |
|---|---|---|---|---|
| mu0i hotel-rates-award-points | 5,396/5,401 | $12 single, about $3 in a batch | Stated: directrate's own API, 11 chains | Yes, the paid service the owner chose |
| scrapercompany official-hotel-rates | 1,442/1,854 (78%) | $6 | Stated: finds the booking engine from the hotel's site, 50+ engines. Guess: calls its own server (256 MB) | Idea yes, method not public |
| boncross Marriott | 693/693 | about $3.65 | Stated: no login, no proxy charge. Guess: data call, no browser (512 MB). How it gets past the refusal we see is not stated | Unknown |
| boncross Hilton | 235/240 | about $3.20 | Same | Unknown |
| boncross Accor | 1/2 | about $3.20 | Same | Unknown, no track record |
| axlymxp IHG | 57/57 | $5 | Stated: IHG's own JSON API, no proxy needed | Not tested by us. IHG closes its booking page in robots.txt; the API host's robots.txt was not read |
| superslowsloth Hilton | 26/26 | not noted | Stated: public location pages. "From" price without a date, cached | Reads fine, but not a price for a date |
| mrdoe Hilton, Hyatt, Marriott, Accor, Wyndham | 62/63 together | $0.5 to 0.7 (Accor, Wyndham) | Stated (Hilton, Hyatt): real browser, new connection after a block, otherwise a row without a price | No: retrying past a block. "Succeeded" does not mean priced |
| nextgensda Hyatt | 12/16 | $2 + $5 a search | Stated: residential addresses against Kasada | No |
| stealth_mode Marriott | 7/8 | not noted | Stated: residential addresses advised | No |
| rl1987 Hilton, Accor, Radisson | 17/17 together | not noted | Stated: residential addresses; Accor and Radisson through the phone app's API | No |

## What we take from them
The light actors do not read the page a guest sees. They read the data call behind it, which returns the prices as JSON.
We looked for the same calls in the traffic our own probe had already saved, then asked nine of them once, directly (run t7V51wmtLbYSX8keW, under one cent, no proxy):

| Site | Plain request, no browser | Chrome opening only the data address |
|---|---|---|
| Rosewood (2 hotels) | 200, prices, 1.2 and 2.4 s | 200 |
| Aman (1 hotel) | 200, prices, 0.5 s | 200 |
| SiteMinder direct-book (2 hotels) | 202, bot check page | 200, prices |
| Four Seasons calendar (1 hotel) | 403 | 200, 27 KB calendar |
| iHotelier/TravelClick (2 hotels) | 401, needs a token the page creates | 401 |
| FIVE (exchange-rate call only) | 401, same token | 401 |

Reading: Rosewood and Aman need no browser at all. SiteMinder and the Four Seasons calendar need Chrome but not the whole page. iHotelier and FIVE keep the full page visit. This lowers cost and time; by how much was not measured.
Mandarin, Peninsula, Shangri-La, Langham, Jumeirah and Taj also use data calls, but by POST; not tested. Kempinski's price call is closed by robots.txt (`Disallow: */booking/`), its page is not.
robots.txt allows the calls at Rosewood, direct-book, Four Seasons, Mandarin, Shangri-La, Langham, Jumeirah. Aman's and TravelClick's data hosts have no robots.txt (404).
Small sample: one or two hotels per site, one date.

It does not open the sites that refuse us. For Marriott, Hilton and Hyatt the owner chose the paid service on 29 Dec.

## "Reverse Engineer Everything"
- No single certain match. The exact name is `gryszzz/reverse-engineer-everything` (REE, 47 stars): by its own README a user interface on top of `morluto/rea`. The well-known one is `morluto/rea` (REA, Reverse Engineer Anything, 514,563 stars on 29 Dec).
- Both downloaded and partly read: README, disclaimer, install hooks, network calls, web guides. Not a full code audit.
- REA 7.2.0 installed from npm in its own folder, install scripts off, its `setup` not run (that would change agent settings). The npm package is published by GitHub Actions with an attestation; the signature check could not finish because its key server is not reachable here.
- It works: it read a saved Rosewood visit (27 requests) in 1.3 s and listed the price call.
- It is for understanding a program, website or recording you already have. It does not fetch prices. Its rules exclude getting past bot protection, and it cannot show competitors' code, because that code is hidden.
- Again in a new session: `mkdir -p ~/ext/rea && cd ~/ext/rea && npm init -y && npm install --ignore-scripts --omit=optional rea-agents@7.2.0`, then `npx --no-install rea inspect-web-network-capture FILE.har har --detail complete --no-retain --json`.

## Tried ourselves, 29 Dec afternoon
- IHG data address, one plain request without a key: 403. Not repeated. axlymxp must send something we do not (not known what).
- Accor data address, one plain request: 401, authentication required. Not repeated.
- Mandarin, Langham, H World and Best Western data addresses: open, readers built (STATUS.md).
