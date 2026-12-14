# Step 1 — Booking-engine research (desk, 14 Dec 2026)

Status: desk research only. Nothing below is verified from Apify IPs yet (= Phase 0).
Confidence: H = documented public API/params, M = known URL pattern, endpoint unknown, L = guess.

| Engine | Detect on hotel site (link/iframe host) | Deep-link params (documented) | Price data path (hypothesis) | Conf. | Bot-wall risk |
|---|---|---|---|---|---|
| Mews | app.mews.com/distributor/<configId>, mews.li | StartUtc/EndUtc | Documented Booking Engine API `https://api.mews.com/api/distributor/v1/hotels/getAvailability` (HotelId, ConfigurationId, StartUtc, EndUtc, OccupancyData, CurrencyCode) + `hotels/get`. Needs `Client` string (public BE sends one) | H | Low |
| SynXis (Sabre) | be.synxis.com/?chain=&hotel= | Hotel, Chain, arrive, depart/Nights, adult, Child, Rooms, Currency | New BE = SPA calling JSON gateway on be.synxis.com; must capture in probe | M | Med-High (big chains, WAF) |
| Cloudbeds | hotels.cloudbeds.com/reservation/<code> | checkin/checkout in hash/query | BE page loads JSON from hotels.cloudbeds.com booking endpoints | M | Med (Cloudflare) |
| D-EDGE (Availpro) | www.secure-hotel-booking.com/<hotel>/<id>/ | arrivalDate, nights, adults (to confirm) | Server-rendered results page or JSON API | M | Med |
| iHotelier (Amadeus/TravelClick) | reservations.travelclick.com/<id>, bookings.ihotelier.com | DateIn, Length/DateOut, Adults | BE5 SPA JSON | M | Med |
| Profitroom | booking.profitroom.com/<lang>/<hotelSlug> | checkIn/checkOut (to confirm) | SPA JSON API | M | Med |
| Mirai | reservations.mirai.com / club.mirai.com, clientCode | checkin, nights, adults | JSON | L-M | Med |
| SiteMinder (TheBookingButton / direct-book) | direct-book.com/properties/<slug>, app.thebookingbutton.com | checkInDate/checkOutDate, items[..][adults] | SPA JSON | M | Med |
| Also common in GCC/MENA (Phase 0 detect only) | eZee (live.ipms247.com), Simplotel, HotelRunner, Bookassist, ReservHotel, WebHotelier, Omnibees, Roiback, Hotetec | — | — | L | — |

## Fallback: Google Hotels "official site" price
- Google shows hotel-own price via Free Booking Links / paid Hotel Ads, badge "Official site".
- Row `source=google_official`. Risk: Google `/sorry` CAPTCHA page from DC IPs → if blocked, mark "not supported yet" (no resi/CAPTCHA per rules).

## Competition (Apify Store, 14 Dec 2026)
- scrapercompany/official-hotel-rates-scraper — $6/1K hotel-stays, claims 255+ chains/engines (UNVERIFIED — spot-test in P0), 16 users. Direct competitor.
- kestrel/google-hotels-prices — $4/1K hotels, has `official_nightly`, `direct_vs_cheapest_diff`, 241 MAU.
- vittuhy/google-travel-hotel-prices — 445 MAU, $1/1K results.
- Implication: generic "direct price" is not new. Our edge must be: (1) GCC/MENA engine coverage + honest per-engine status, (2) direct vs OTA parity row in one run (Google fallback gives OTA list), (3) bundle with Reviews actor, (4) monitoring mode (onlyChanges).

## Phase 0 questions (to answer from Apify DC IPs, plain HTTP, no stealth)
1. Per engine: does the hotel's BE return price JSON/HTML to plain fetch? status, size, WAF markers.
2. Mews `Client` value + CORS-free call works from server?
3. Google Hotels entity page from DC IP: 200 vs /sorry?
4. Engine share in sample of ~60 GCC + EU hotel sites (detector hit rate).
