# Hotel Direct Rates Scraper: Prices from Hotel Websites

**Hotel Direct Rates** gives you the price a hotel asks on **its own website** for your dates: Marriott, Hilton, Hyatt, IHG, Choice, Premier Inn, Four Seasons, Mandarin Oriental, Best Western, Travelodge and more. Paste the web address of each hotel and choose the date, or pick a chain and a city to get every hotel of that chain there. If you want, the booking sites (Booking.com, Expedia, Agoda) come beside it with the **rate parity gap**.

No hotel codes, no login. Hotels without a price are free and come with the reason. Use it as a hotel rates API, on a schedule, or from an AI agent.

## What you get

```json
{
  "rowType": "hotelSummary",
  "hotelName": "Hilton London Hyde Park",
  "status": "priced",
  "priceFor": "everyone",
  "checkIn": "2027-01-20",
  "checkOut": "2027-01-21",
  "nights": 1,
  "currency": "GBP",
  "chainApiOfficial": 199.77,
  "lowestMember": 189.78,
  "chainApiBasis": "inclTax",
  "charged": true
}
```

`priceFor` says who can book the price: `everyone`, or `members` of the hotel group's free loyalty programme.

## Price

One hotel-stay is one hotel, one check-in date and one occupancy. You pay only for a hotel-stay with a price.

| What | Per 1,000 hotel-stays |
|---|---|
| Hotels whose website this Actor reads itself, and prices from Google | **$4** |
| Marriott, Hilton, Hyatt, IHG, Choice, Premier Inn (UK, Germany): 4 or more hotels of one chain for the same date in one run | **$8** |
| The same chains: 1 to 3 hotels of the chain | **$15** |
| Marriott's public rate beside the member rate (`chainPublicRate`), any number of hotels | $18 |
| Independent hotels and Accor hotels whose booking page this Actor cannot read itself | **$15** |

| Example | Most you pay |
|---|---|
| 1 Mandarin Oriental, 30 dates | $0.12 |
| 1 Hilton hotel, the next 7 nights one by one | $0.11 |
| 1 Hilton hotel, one stay of 7 nights | $0.02 |
| 6 Hilton hotels, 14 dates | $0.68 |
| 50 Marriott hotels, 1 date, member rate | $0.40 |
| 50 Marriott hotels, 1 date, public and member rate | $0.90 |
| 10 independent hotels, 7 dates | $1.05 |

The websites of these six chains do not answer automatic reading. Their prices come through a paid service that reads what the chain quotes online to guests who are not signed in. Turn them off with `"useChainApi": false`. Sold out, closed, not readable, not found and duplicate hotels are free. Set a maximum cost per run in Apify: the Actor does not ask for hotels it does not cover.

Independent hotels and Accor hotels work the same way: this Actor tries the hotel's own booking page first, for $4. Only when it cannot read it, a second paid service reads that page. Turn it off with `"useIndependentApi": false`.

Accounts on Apify's free plan get a few hotels of the six chains and a few independent hotels per run as a trial. The services have a limit shared by all users: when it is used up, these hotels come back as a free row that says so.

## Which hotels work

| Hotels | Source |
|---|---|
| Marriott, Hilton, Hyatt, IHG, Choice, Premier Inn (UK, Germany) | the chain's own online price, through the price service |
| Four Seasons, Mandarin Oriental, Rosewood, Aman, Langham and Cordis, Steigenberger, IntercityHotel, Best Western, Travelodge (UK), Rove, FIVE | the hotel's own booking page |
| Rotana | the hotel's own booking page, a few hotels per run |
| Independent hotels on Cloudbeds, SiteMinder (direct-book.com), WebHotelier, iHotelier, Pegasus, HotelRunner, Hotel Easy Reservations or istbooking | the hotel's own booking page |
| Other independent hotels | the hotel's own booking page, read by a price service. Most of them have a price |
| Accor (Sofitel, Pullman, Novotel, Mercure, ibis and more), by hotel address or name | the hotel's page on Accor's website, read by the price service. Not yet by chain and city |
| Radisson, Wyndham, Meliá, Kempinski, Jumeirah, Address | **not readable today.** You get a free row with the reason, or Google's price if you turn on `useGooglePrices` |

In our test of 146 independent hotels 107 came back with a price. Of the other 39, 23 were closed, sold out, without a website on Google or not found under the name we typed; 16 have a website that refuses automatic reading or a booking system that is not supported yet. We say so because a wrong or invented price is worse than none.

## Two ways to use it

**1. Your own list of hotel addresses** (one hotel or a comp set):

```json
{ "hotels": ["https://www.hilton.com/en/hotels/lonhitw-london-hilton-on-park-lane/", "https://www.mandarinoriental.com/en/london/hyde-park"], "checkIn": "2027-02-12", "nights": 2, "currency": "GBP" }
```

Copy the address of the hotel's page from your browser, on the hotel's own website or its chain's. Hotel names with the city work too: `"Rove Downtown Dubai"`.

**2. Every hotel of a chain in a city:**

```json
{ "chains": ["marriott", "hilton", "hyatt"], "locations": ["Dubai", "Riyadh"], "checkIn": "2027-02-10", "nights": 2 }
```

**Many dates in one run:** `checkInDates` (a list) or `dateFrom` + `dateTo` (every day in between), up to `maxDates`.

**The next 3 or 7 nights:** `stayMode` says what the price is for. `each_night` gives one price for every night, `whole_stay` (the default in code) gives one total for all nights together. Say how long with `nights` or with `checkOut`. This one gives the next 7 nights, one by one, from today:

```json
{ "hotels": ["Mandarin Oriental Hyde Park London", "Rove Downtown Dubai"], "nights": 7, "stayMode": "each_night" }
```

Each night with a price is one hotel-stay. Some hotels do not sell single nights on busy dates; the summary then says so, and `whole_stay` can still have a price.

**Dates that move with the run**, for daily or weekly schedules: `today`, `tomorrow`, `+30d`, `+2w` or `+1m` in any date field:

```json
{ "hotels": ["Hilton London Hyde Park", "Rove Downtown Dubai"], "dateFrom": "today", "dateTo": "+29d", "nights": 1 }
```

## With booking sites and the parity gap

Turn on `useGooglePrices`. Google Hotels is then read as well, and each hotel also gets:

| Field | Meaning |
|---|---|
| `otaMin`, `otaMinProvider` | The cheapest booking site |
| `parityDiff`, `gapPct` | The hotel's price minus the cheapest booking site. Above zero: a booking site is cheaper |
| `gapMajorSites`, `gapMajorSitesPct` | The same against the big sites only: Booking.com, Expedia, Hotels.com, Agoda, Trip.com, Priceline |
| `bookingPrice`, `expediaPrice`, `sellersFound` | The two biggest sites, and how many sellers have a price |
| `googleOfficial` | The price the hotel gives to Google, a second figure beside its own |
| `sameTermsGap`, `sameTermsGapPct` | Against a big site at the same terms: both can be cancelled free of charge, breakfast the same on both sides |
| `lowestRefundable`, `refundableUntil`, `lowestWithBreakfast` | From the room list Google shows for about half of the hotels |

The gap uses the price from the hotel's own website first. Only when there is none it uses the one the hotel gives to Google. `includeRooms` gives one row for each room rate, `includeAllOffers` one for each booking site.

To get only the Google figures at $4 per 1,000, use `"useGooglePrices": true, "useChainApi": false`. Then all 56 hotel groups are covered, Accor, Radisson and Wyndham too.

## Rows

| `rowType` | What it is | Charged |
|---|---|---|
| `hotelSummary` | One per hotel and date: prices, status and a message in plain words | No |
| `rate` | One per price: public rate, member rate, each room of the hotel's own booking page | A hotel-stay with at least one price is one charge |
| `error` | Why an input or a hotel gave nothing | No |

| Field | Meaning |
|---|---|
| `status` | `priced`, `only_booking_sites`, `no_price`, `check_name`, `not_read` or `duplicate` |
| `message` | The reason in plain words, with "did you mean" suggestions |
| `lowestDirect` | The lowest price everyone can book on the hotel's own booking page |
| `chainApiOfficial` | The lowest price everyone can book at one of the six chains |
| `lowestMember` | The price for members of the group's loyalty programme |
| `lowestDirectBasis`, `chainApiBasis` | `inclTax`, `beforeTax` when the site gives no total with tax (Hilton in the Gulf, Best Western in the US), or `taxNotStated` when the hotel's page does not say whether tax is in the price: the amount is then in `priceTaxNotStated` of the rate row |
| `lowestDirectCurrency`, `chainApiCurrency` | The currency the hotel itself asks. In the `rate` rows `priceTotalConverted` is the same price in your currency |
| `googleEntityKey` | The hotel's fixed ID. Use `google:KEY` in `hotels` to read the same hotel every day |

Prices are for the whole stay in one room.

## How accurate is it?

- **Compared with the official price.** On 30 December 2026 we asked for 828 hotel-stays of the six chains in 12 cities on 4 continents and got a price for 777; most of the others were sold out, closed or beyond that test's own limit. For 250 public prices we could look up what Google shows as the hotel's official price for the same stay: 222 were equal (within 1.5%), in 18 more Google showed the member price, which the Actor gives as `lowestMember`, 6 were within 5% and 4 were further off.
- **Independent hotels and Accor.** On 31 December 2026 we compared them with the hotel's own price on Google. Independent hotels: 41 of 51 equal or within 5%; most of the others were lower, a cheaper prepaid rate or a price before tax. Accor: 31 of 32 within 1.5%. A price before tax is marked `beforeTax`.
- **Chains that fail the check are left out.** Radisson, Wyndham and Meliá did not pass it, so the Actor gives no price for them instead of a doubtful one.
- **A member price is never shown as the public price.** Marriott comes with the member rate, marked as such, unless you ask for the public one.
- **Right hotel or no price.** A name that fits several hotels gets a free row that asks which one. 54 names with a wrong city: none got a price. When the hotel code in an address belongs to one hotel and the name in it to another, you get a free row that says so.
- **A price without a currency is not given.**
- **One charge per real hotel and date.** The same hotel written in two ways is charged once.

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
| `currency` | The currency for converted prices and for Google: USD, EUR, GBP, AED, SAR, KWD, QAR, BHD, OMR, EGP, JOD, TRY, INR, CHF, JPY, CNY |
| `useChainApi` | The six chains at $8 or $15 per 1,000. On by default |
| `useIndependentApi` | Independent hotels and Accor hotels at $15 per 1,000, when this Actor cannot read them itself. On by default |
| `chainPublicRate` | Marriott: also the public rate, $3 more per 1,000 |
| `useGooglePrices` | Also booking sites and the price the hotel gives to Google. Off by default |
| `includeRooms`, `includeAllOffers` | One row for each room rate, one for each booking site |
| `childrenAges` | Used by some booking pages only. Chains and Google are asked for adults |
| `maxHotelsPerChainLocation`, `maxDistanceKm`, `brandsPerChain` | Limits for chain mode |

A misspelled field such as `checkin` stops the run free of charge and names the right field.

## Use it from code or an AI agent

```bash
curl -X POST "https://api.apify.com/v2/acts/digitlab-dubai~hotels-direct-rates/run-sync-get-dataset-items?token=YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"hotels": ["Hilton London Hyde Park"], "nights": 1, "currency": "GBP"}'
```

The synchronous call waits up to 5 minutes, enough for a list of hotels. For whole cities start a normal run and read its dataset. AI agents can call it through the Apify MCP server; `status` and `message` tell them what to do next.

## Questions

**Do you use Google?** To find a hotel when you give only its name, and to list hotels of some chains in a city. A price from Google is given only when you turn on `useGooglePrices`, and then in its own fields.

**Why does my hotel have no price?** The `message` says it: sold out, a longer stay needed, or a website that refuses automatic reading. The Actor itself does not log in, solve CAPTCHAs or retry against a refusal. The price service for independent hotels and Accor does not log in either; when a website does not answer, it may ask again from another network.

**Why is Marriott marked `members`?** The group answer of Marriott holds the price for Marriott Bonvoy members; joining is free. Set `chainPublicRate` for the price everyone can book.

**How long does it take?** A few hotels take under a minute, a big city 3 to 25 minutes. When the time limit comes close, the run ends in time and lists what it did not read as free rows.

**What about Arabic names?** Names in Arabic or other scripts are not matched yet: use the English name.

Something wrong or missing? Open an issue on the Issues tab with the run link. A wrong price is the most useful report we can get.

Not affiliated with Google, any hotel chain or any booking site. Lists of chain hotels come partly from All the Places (CC0).

## Also from DigitLab
**Hotel Reviews Scraper**: guest reviews from Agoda, Booking.com, Trip.com and Hostelworld for the same hotels.
