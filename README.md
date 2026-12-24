# Hotel Direct Rates – Official Site vs OTA Prices

Get the price a hotel charges **on its own website** for your dates, next to the **cheapest OTA price** for the same stay, and the **parity gap** between them. Built by **DigitLab** for revenue managers, hotel groups and travel analysts, with a focus on the UAE, Saudi Arabia, Qatar, Oman and Bahrain.

## What does it do?

You give it hotels as plain names, hotel website URLs or booking-engine URLs, plus a check-in date. For each hotel it tries two sources:

| Source | How it is read | Status |
|---|---|---|
| Google Hotels "Official site" price | Google Hotels page for your exact dates | Supported (default) |
| Cloudbeds booking engine | The hotel's public Cloudbeds booking page | Supported, may be blocked for some hotels |
| SiteMinder (direct-book.com) | The hotel's public SiteMinder booking page | Supported, may be blocked for some hotels |
| SynXis, D-EDGE, iHotelier/TravelClick, Profitroom, eZee, Mews | – | Not supported yet |
| Big chains (Marriott, Hilton, IHG, Hyatt, Accor, Jumeirah, Rotana, Four Seasons, Wyndham, Radisson, Kempinski, Shangri-La, Emaar, Meliá… 28 chains) | Chain's own brand.com price as shown on Google Hotels ("Official Site") | Supported: **chain mode** |

The Actor never logs in, never solves CAPTCHAs and never guesses. If a source blocks the request or the hotel is not on it, you get a free `error` row that says why.

## Features

- **Official-site price and OTA minimum side by side**, both for your exact check-in and check-out dates. Pages with other dates are rejected.
- **Rotana own booking engine**: for Rotana hotels (63 properties mapped) the actor reads the full rate list from Rotana's own booking site — every rate plan, member rates marked. Used for Rotana website URLs, and in chain mode when Google has no brand.com price.
- **Brand-direct fallback** (chain mode, and single hotels whose web address is on the chain's site): when Google has no brand.com price for a Marriott, Hilton, Hyatt, IHG, Radisson, Wyndham, Best Western, Meliá or Choice hotel, the actor reads the chain's own lowest rate. It asks only when booking sites still sell rooms at that hotel and its web address on Google is the chain's own page. Rows have `source: "chain_api"`; where the chain returns only its member rate, `ratePlan` says so. When the chain gives no total with taxes (Radisson, Best Western in the US, Hilton in some countries), only `priceBeforeTax` is filled, and `chainApiBasis` on the summary row says `beforeTax`.
- **URL auto-detect**: paste any hotel website URL. The actor reads the hotel name, city and brand from the page or URL and confirms the exact hotel on Google (same website or name) before taking a price.
- **Parity gap** (`parityDiff`): official price minus cheapest OTA, calculated only when both are tax-inclusive and in the same currency.
- **Three row types** marked by `rowType`:
  - `rate`: one per room/rate (direct engines) or per official-site offer (Google).
  - `hotelSummary`: free. Lowest direct price, Google official price, cheapest OTA and its name, parity gap, status of each source.
  - `error`: free. Explains why a hotel or source produced nothing.
- **Hotel matching check.** The Google hotel must match the name you gave; if not, you get `hotel_mismatch` and no price. `matchConfidence` (`exact`, `high`, `medium`) tells you how close the match is. A name that fits many hotels (for example only `Hilton`) is refused with suggestions, not guessed.
- **Public and member prices kept apart.** Rate rows carry `memberRate`; the summary has `lowestDirect` (public price) and `lowestMember`. `lowestDirectBasis` says whether the price includes tax.
- **Link to the hotel's own offer.** `bookingUrl` on official rows opens the hotel's own booking page when Google gives that link; `sourceUrl` is the page the price was read from.
- **Currency of your choice** (USD, EUR, GBP, AED, SAR, KWD, QAR, EGP and more). Google prices come natively in that currency at scrape time. When a direct booking engine returns another currency, the row keeps the original and adds `priceTotalConverted`, `fxRate`, `fxDate` and `fxSource`.

## Chain mode: every hotel of a chain in a city

Pick chains (or **All**) and locations. The Actor finds every hotel of those chains on Google Hotels in each location (it searches each sub-brand, e.g. Marriott → JW Marriott, Ritz-Carlton, St. Regis, W, Westin, Sheraton…) and returns each hotel's **brand.com price** for your dates, plus the cheapest OTA and the parity gap. Each row has `chain`, `chainName` and `location`.

```json
{ "chains": ["marriott", "hilton", "jumeirah", "rotana"], "locations": ["Dubai", "Riyadh"], "checkIn": "2027-02-10", "nights": 2 }
```

Supported chains: Marriott, Hilton, IHG, Hyatt, Accor, Jumeirah, Rotana, Four Seasons, Wyndham, Radisson, Minor (Anantara, Avani, NH), Kempinski, Shangri-La, Millennium, Mandarin Oriental, Rosewood, Emaar (Address, Vida, Rove), Meliá, Best Western, Choice, IHCL (Taj), Kerzner (Atlantis, One&Only), Langham, Dusit, Oberoi, Aman, Peninsula, Barceló.

Notes: the price is the chain's public (non-member) price as listed on Google; some hotels show only OTA prices on Google (`no_official_price`). Chain sites themselves are not scraped. Only hotels in and around the location are returned (`distanceKm` shows the distance from its centre), and the brand is checked against the hotel's website or name (`chainVerifiedBy`), so look-alike names are left out. Hotels not on Google, or a chain with no hotel in a location, give a free row that says so. A hotel without an official price has a plain reason in `noPriceReason`: closed (`permanently_closed`, `temporarily_closed`), sold out at the chain, only booking sites on Google, and so on. It is never charged unless you asked for all offers.

## Date sweeps, every booking site, stable hotel IDs

- **Many dates in one run:** `checkInDates` (list) or `dateFrom` + `dateTo` (every check-in day in between), up to `maxDates` (default 60). Each hotel is found on Google once, then priced for every date.
- **Every booking site:** `includeAllOffers: true` adds one `rate` row per site (`source: "google_ota"`, e.g. Booking.com, Expedia, Agoda) with stay total, nightly price and `refundable` when the site shows free cancellation.
- **Same hotel every run:** put a Google Hotels entity URL (`https://www.google.com/travel/hotels/entity/Ch…`) or `google:Ch…` in `hotels`. The `googleEntityKey` of every summary row can be reused this way for scheduled monitoring.

```json
{ "hotels": ["Atlantis The Palm Dubai"], "dateFrom": "2027-02-10", "dateTo": "2027-02-16", "nights": 1, "includeAllOffers": true }
```

## Pricing

Pay per event: **$4.00 per 1,000 hotel-stays with a price.** One hotel-stay = one hotel × one check-in date × one occupancy. You are charged only when at least one price is found for that stay (the official price, or any booking-site price when `includeAllOffers` is on). Sold out, blocked, not found and summary rows are free. Reading Google and a booking engine for the same hotel is still one event.

## Input

| Field | Description |
|---|---|
| `chains` / `locations` | Chain mode (see above). `maxHotelsPerChainLocation` (default 100) and `brandsPerChain` (default 25, which covers every sub-brand) control how wide the search is. `maxDistanceKm` leaves out hotels farther from the centre than you want (automatic: usually 60 km). |
| `hotels` | Hotel names (`"Atlantis The Palm Dubai"`), hotel website URLs or Cloudbeds / direct-book.com URLs. Best accuracy: URL plus name, `"https://www.hotel.com | Hotel Name Dubai"`. |
| `checkIn` | `YYYY-MM-DD`, today or later. Empty = 30 days from today. Wrong or past dates stop the run with a clear message, free of charge. |
| `nights` | Default 1. |
| `adults` | Default 2. |
| `childrenAges` | e.g. `[8]`. Used by direct engines only; Google prices are for adults. |
| `currency` | Output currency, default `USD` (USD, EUR, GBP, AED, SAR, KWD, QAR, BHD, OMR, EGP, JOD, TRY, INR, CHF, JPY, CNY). |
| `includeGoogle` | Default `true`. |
| `googleMode` | `fallback` (default: Google only when no direct price) or `always` (needed for parity gap on every hotel). |
| `googleCountry` | Google point of sale, default `ae`. |

### Example: parity check for a competitor set
```json
{
  "hotels": ["Atlantis The Palm Dubai", "FIVE Palm Jumeirah Dubai", "Rove Downtown Dubai"],
  "checkIn": "2027-02-12",
  "nights": 2,
  "adults": 2,
  "currency": "USD",
  "googleMode": "always"
}
```

## Output example (`hotelSummary`)
```json
{
  "rowType": "hotelSummary",
  "hotelName": "Atlantis The Palm Dubai",
  "googleStatus": "ok",
  "googleOfficial": 1688,
  "otaMin": 1552,
  "otaMinProvider": "Super.com",
  "parityDiff": 136,
  "checkIn": "2027-02-12",
  "checkOut": "2027-02-14",
  "charged": true
}
```

## Limits and honest notes

- Google shows an official-site price only when the hotel advertises it there. In our test of 30 Gulf hotels, 11 had one and 21 had an OTA minimum. Some hotels show no prices on Google at all (`no_rates_on_google`).
- Google's official price is the hotel's public rate (not the member rate). Google can hold it for some hours, so it can differ from the hotel's site after a price change.
- Cloudbeds prices are the engine's room rate before taxes, in the hotel's currency.
- Google sometimes blocks part of the requests. The Actor then waits, asks more slowly and goes on, so a run can take longer. A blocked page is asked once more at the end. Hotels it still could not read get a free `google_blocked` row. It gives up only when blocks stay widespread after long breaks.
- Runs that work at the same time in one Apify account share one Google speed, so they do not block each other. Each one takes longer. For this the Actor keeps a small named storage, whose name starts with `hotels-direct-rates-speed`, in your account.
- A big city takes 5 to 15 minutes, and up to an hour when Google is slow. When the run's time limit comes close, the Actor stops in time and lists the hotels it did not read as free `time_limit` rows. Raise the timeout for more.
- If the platform restarts a run, it goes on where it stopped. No hotel is delivered or charged twice.
- Booking engines sometimes block cloud IPs. Blocked = free error row, no retries loop.

## Works well with
**Hotel Reviews Scraper** by DigitLab: reviews from Agoda, Booking.com, Trip.com and Hostelworld for the same hotels.
