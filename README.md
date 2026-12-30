# Hotel Direct Rates Scraper & Rate Parity Checker

**Hotel Direct Rates** gives you the price a hotel offers on its **official site**, the **cheapest OTA price** (Booking.com, Expedia, Agoda and others) and the **rate parity gap** for the same dates, side by side. Where Google shows the hotel's own room list, you also get its cheapest refundable rate, its cheapest rate with breakfast and every room rate. Paste the web address of each hotel and choose the date, or pick a chain and a city to get every Marriott, Hilton, IHG, Hyatt, Accor, Rotana or Jumeirah hotel there. Official-site prices come mainly from the "Official site" offer on Google Hotels, so you need no hotel codes and no login.

You pay **$4 per 1,000 priced hotel-stays**. Hotels without a price are free and come with the reason. Use it as a hotel rates API, on a schedule, or from an AI agent.

## What you get

```json
{
  "rowType": "hotelSummary",
  "hotelName": "Atlantis The Palm Dubai",
  "status": "priced",
  "checkIn": "2027-02-12",
  "checkOut": "2027-02-14",
  "nights": 2,
  "currency": "USD",
  "googleOfficial": 1688,
  "officialCondition": "public",
  "otaMin": 1552,
  "otaMinProvider": "Super.com",
  "parityDiff": 136,
  "charged": true
}
```

`parityDiff` is the hotel's price minus the cheapest booking site, both with taxes and in the same currency. Above zero: a booking site is cheaper. Below zero: the hotel is cheaper.

## Two ways to use it

**1. Your own list of hotel addresses** (one hotel or a comp set):

```json
{ "hotels": ["https://www.atlantis.com/dubai/atlantis-the-palm", "https://www.marriott.com/en-us/hotels/dxbjw-jw-marriott-marquis-hotel-dubai/overview/"], "checkIn": "2027-02-12", "nights": 2 }
```

Copy the address of the hotel's page from your browser, on the hotel's own website or its chain's. Hotel names with the city work too: `"Rove Downtown Dubai"`.

**2. Every hotel of a chain in a city:**

```json
{ "chains": ["marriott", "hilton", "jumeirah", "rotana"], "locations": ["Dubai", "Riyadh"], "checkIn": "2027-02-10", "nights": 2 }
```

56 hotel groups:

- **Worldwide:** Marriott, Hilton, IHG, Hyatt, Accor, Wyndham, Radisson, Best Western, Choice, Minor (Anantara, Avani, NH), Meliá, Louvre (Golden Tulip, Campanile), Steigenberger, Barceló, RIU, Iberostar, Pan Pacific.
- **Luxury:** Four Seasons, Kempinski, Shangri-La, Mandarin Oriental, Rosewood, Langham, Dusit, IHCL (Taj), Oberoi, Aman, Peninsula, Kerzner (Atlantis, One&Only), Nobu.
- **Gulf:** Jumeirah, Rotana, Emaar (Address, Vida, Rove), Millennium, FIVE, JA, Citymax, Central, TIME.
- **UK and Europe:** Premier Inn, Travelodge UK, Motel One, Leonardo, Dalata (Clayton, Maldron), Scandic.
- **USA:** MGM Resorts, Caesars, Omni, Loews, Sonesta, Extended Stay America, Motel 6, Red Roof, Drury.
- **Japan:** Okura Nikko, Toyoko INN.

All their brands are searched. Hotels without a price of their own on Google come with the booking-site price only, free of charge. Only hotels in and around the place are returned, and the brand is checked against the hotel's website or name.

**The next 3 or 7 nights:** `stayMode` says what the price is for. `each_night` gives one price for every night, `whole_stay` (the default in code) gives one total for all nights together. Say how long with `nights` or with `checkOut`. This one gives the next 7 nights, one by one, from today:

```json
{ "hotels": ["Atlantis The Palm Dubai", "Rove Downtown Dubai"], "nights": 7, "stayMode": "each_night" }
```

Each night with a price is one hotel-stay. Some hotels do not sell single nights on busy dates; the summary then says so, and `whole_stay` can still have a price.

**Many dates in one run:** `checkInDates` (a list) or `dateFrom` + `dateTo` (every day in between), up to `maxDates`. The hotel is looked up once and stays the same for every date.

**Dates that move with the run**, for daily or weekly schedules: `today`, `tomorrow`, `+30d`, `+2w` or `+1m` in any date field. This one always reads the next 30 days:

```json
{ "hotels": ["Atlantis The Palm Dubai", "Rove Downtown Dubai"], "dateFrom": "today", "dateTo": "+29d", "nights": 1 }
```

## Rows

| `rowType` | What it is | Charged |
|---|---|---|
| `hotelSummary` | One per hotel and date: official price, cheapest booking site, gap, status and a message in plain words | No |
| `rate` | One per price: the official price, the member price when Google shows both, each room of the hotel's own booking engine, every room of the hotel's own list with `includeRooms`, and each booking site with `includeAllOffers` | A hotel-stay with at least one price is one charge |
| `error` | Why an input or a hotel gave nothing | No |

Useful fields in the summary:

| Field | Meaning |
|---|---|
| `status` | `priced`, `only_booking_sites`, `no_price`, `check_name`, `not_read` or `duplicate` |
| `message` | The reason in plain words, with "did you mean" suggestions |
| `officialCondition` | `public`: anyone can book it. `condition_unknown`: the price may need a membership or be for some countries only, so no gap is calculated |
| `memberPrice` | The price for members, when Google shows it next to the public one |
| `visitorCountry` | The country of the visitor the official price is for, when the hotel's link says so |
| `matchConfidence` | How close the name is: `exact`, `high` or `medium` |
| `googleEntityKey` | The hotel's fixed ID. Use `google:KEY` in `hotels` to read the same hotel every day |
| `parityDiff`, `gapPct` | Against the cheapest seller of all, however small |
| `gapMajorSites`, `gapMajorSitesPct` | Against the cheapest of the big sites: Booking.com, Expedia, Hotels.com, Agoda, Trip.com, Priceline |
| `sameTermsGap`, `sameTermsGapPct` | Against a big site **at the same terms**: both prices can be cancelled free of charge, and breakfast is either not required or included on both sides (`sameTermsBasis` says which). Not always the same room. Empty when the terms of one side are not shown, or contradict what the hotel shows for the same price |
| `bookingPrice`, `expediaPrice`, `sellersFound` | The two biggest sites, and how many sellers have a price |
| `lowestRefundable`, `refundableUntil`, `lowestWithBreakfast` | From the hotel's own room list: cheapest rate with free cancellation and its last free day, cheapest rate with breakfast. Google shows this list for about half of the hotels with an official price |
| `roomList`, `roomRatesFound` | `public`: the room list was read. `member_prices`: Google shows only what members pay, so it sets no public price. `not_shown`: Google has no list for this hotel today |
| `lowestDirect`, `lowestMember` | Prices from the hotel's own booking engine, when it is one of the supported ones |

Prices are for the whole stay in one room.

## How accurate is it?

- **Right hotel or no price.** All listed hotels are compared before one is accepted. A name that fits several hotels gets a free row that asks which one, with suggestions.
- **Right dates or no price.** A page that is for other dates, or does not say its dates, is not used.
- **One charge per real hotel and date.** The same hotel written in two ways is charged once.
- **Names tested live.** 28 Dec 2026: 317 hotel names and addresses, no price for a wrong hotel in the final version. 20 names with a wrong city: none got a price.
- **Prices compared.** 98 of 98 official prices equal the total inside the hotel's own booking link. 6 of 6 Rotana hotels equal the public price on rotana.com.
- **Room list checked.** 28 Dec 2026: 1,772 room rates of 51 hotels compared with Google's own page: the same room every time, the same price in 95%, and at most $2 apart in the rest (Singapore prices in USD, read half an hour later).
- **Coverage.** Riyadh, the first 28 chains, 28 Dec 2026 for 10 Feb 2027: an official price for 66 of 75 hotels. The others were closed, or only booking sites had a price. The 28 newer groups in 12 cities: 356 of 399 hotels. Independent hotels are lower, because many show no official offer on Google.
- **Addresses.** When the hotel code in an address belongs to one hotel and the name in it to another, you get a free row that says so instead of a guess. Some hotel addresses hold only a code. Then add the name: `address | hotel name, city`.

## Price

**$4.00 per 1,000 hotel-stays with a price.** One hotel-stay is one hotel, one check-in date and one occupancy.

| Example | Most you pay |
|---|---|
| 1 hotel, 30 dates | $0.12 |
| 2 hotels, the next 7 nights one by one | $0.06 |
| 2 hotels, one stay of 7 nights | $0.01 |
| 6 hotels, 14 dates | $0.34 |
| 116 chain hotels in Las Vegas, 1 date | $0.46 |

Sold out, closed, blocked, not found and duplicate hotels are free. Set a maximum cost per run in Apify and the run stops there.

## Input

| Field | Description |
|---|---|
| `hotels` | The hotel's page on its own website or its chain's, a hotel name with its city, or `google:KEY`. Surest: `"https://www.hotel.com \| Hotel Name City"`. Links to booking sites and maps are refused |
| `chains`, `locations` | Chain mode, at most 5 locations per run |
| `checkIn` | `YYYY-MM-DD`, or a moving date such as `30 days` or `+30d` (counted in UTC). Empty means today with `each_night` or a check-out date, otherwise 30 days from today |
| `checkOut` or `nights` | The day the guest leaves, or the number of nights (default 1, at most 30). When both are given, `checkOut` counts |
| `stayMode` | `each_night`: a price for every night. `whole_stay` (default): one price for all nights together |
| `adults` | Default 2 |
| `checkInDates`, `dateFrom`, `dateTo`, `maxDates` | Many dates |
| `currency` | USD, EUR, GBP, AED, SAR, KWD, QAR, BHD, OMR, EGP, JOD, TRY, INR, CHF, JPY, CNY |
| `includeRooms` | One row for each room rate of the hotel itself: room, bed, breakfast, last day of free cancellation, price. No extra charge |
| `includeAllOffers` | One row for each booking site |
| `googleMode` | `always` also reads Google when the hotel's own engine gave a price, so every hotel gets a gap |
| `googleCountry` | Country the prices are asked from, default `ae` |
| `childrenAges` | Used by booking engines only. Google prices are for adults |
| `maxHotelsPerChainLocation`, `maxDistanceKm`, `brandsPerChain` | Limits for chain mode |

A misspelled field such as `checkin` stops the run free of charge and names the right field, because ignoring it would give prices for the wrong stay.

## Use it from code or an AI agent

```bash
curl -X POST "https://api.apify.com/v2/acts/digitlab-dubai~hotels-direct-rates/run-sync-get-dataset-items?token=YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"hotels": ["Atlantis The Palm Dubai"], "nights": 1, "currency": "USD"}'
```

The synchronous call waits up to 5 minutes, enough for a list of hotels. For whole cities start a normal run and read its dataset. For daily tracking, save the input with moving dates as a task and add a schedule. AI agents can call it through the Apify MCP server; `status` and `message` tell them what to do next.

## Questions

**Is this the price on the hotel's own website?** It is the "Official site" offer that the hotel sends to Google Hotels. Google can hold it for some hours, so it can differ after a price change. For Rotana hotels, and hotels on Cloudbeds or SiteMinder (direct-book.com), the hotel's own booking engine is read as well.

**Why is the gap so big for some hotels?** `parityDiff` compares with the cheapest seller on Google, often a small reseller, and that price may be for another room or without cancellation. Use `gapMajorSitesPct` for the big sites and `sameTermsGapPct` for a like-for-like view.

**Why does a hotel have no official price?** Many hotels do not advertise their own price on Google; then you see `only_booking_sites`. Others are closed, or sell only longer stays; the message says so.

**How long does it take?** A few hotels take under a minute, a big city 5 to 25 minutes. When the time limit comes close, the run ends in time and lists what it did not read as free rows.

**What if Google blocks requests?** The run waits, asks more slowly and tries each blocked page once more at the end. Hotels it still could not read are free. Runs in your account share one speed through a small named storage that starts with `hotels-direct-rates-speed`.

**What does it not do?** It does not log in, solve CAPTCHAs or guess. Other booking engines (SynXis, D-EDGE, iHotelier, Profitroom, eZee, Mews) are not read directly. Names in Arabic or other scripts are not matched yet: use the English name.

Something wrong or missing? Open an issue on the Issues tab with the run link. A wrong price is the most useful report we can get.

Not affiliated with Google, any hotel chain or any booking site.

## Also from DigitLab
**Hotel Reviews Scraper**: guest reviews from Agoda, Booking.com, Trip.com and Hostelworld for the same hotels.
