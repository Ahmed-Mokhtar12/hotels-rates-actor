# Changelog

## Not published yet: more independent hotels
- Four more booking systems read directly, at the normal price of $4 per 1,000: Pegasus, HotelRunner, Hotel Easy Reservations and istbooking. iHotelier now works for any hotel, also under the hotel's own name (reservations.hotel.com).
- The booking link is found on the hotel's own website in many more cases, also when only a script writes it.
- `lowestDirectBasis: taxNotStated` and `priceTaxNotStated`: the hotel's page does not say whether tax is in the price. Such prices were left out before.
- Fixed: some booking pages ignore the currency asked for, and a price in the hotel's own currency could come back named as US dollars. Every such price is now compared with what other sites ask for the same stay: it gets its right currency, or it is not given.
- Fixed: "tax included" is no longer repeated when the hotel's own full price elsewhere is clearly higher. The price then says that the page does not state the tax.
- SiteMinder's second address (book-directonline.com) is read too.
- Fixed: a hotel that was found could end as "not read" when a second Google page did not finish. Hotels whose address carries their own name ("Pyramisa Suites Hotel, Cairo") are no longer refused as unclear.

## 0.1.32, 2 January 2027: independent hotels and Accor
- Independent hotels and Accor hotels that this Actor cannot read itself now come through a paid price service: $15 per 1,000 hotel-stays, only for hotels with a price. **They were free rows without a price before.** Off with `useIndependentApi: false`.
- In our test 79 of 146 independent hotels had a price (14 before), and 41 of 48 Accor hotels.
- Accor works by hotel address or name, not yet by chain and city.

## 0.1.31, 2 January 2027: prices from hotel websites
- **Saved tasks and schedules give other results from this version on.** Without `useGooglePrices: true` there is no Google price and no gap; hotels of the six chains below cost $8 or $15 instead of $4 per 1,000, and `useChainApi: false` leaves them out.
- The price now comes from the hotel's own website, not from Google. Google's prices, the booking sites and the parity gap are an option: `useGooglePrices`. **If you use the gap, turn it on in your saved input.**
- Marriott, Hilton, Hyatt, IHG, Choice and Premier Inn come through a paid price service: $8 per 1,000 hotel-stays for 4 or more hotels of one chain on the same date, $15 for fewer, off with `useChainApi: false`. Marriott's public rate beside the member rate: `chainPublicRate`, $18.
- `chargedEvent` says which price a hotel-stay was charged at.
- Read directly: Four Seasons, Mandarin Oriental, Rosewood, Aman, Langham, Steigenberger, IntercityHotel, Best Western, Travelodge (UK), Rove, FIVE, and hotels on WebHotelier and iHotelier.
- `priceFor` says who can book the price: everyone, or members of the group's free programme.

## 0.1.29, 30 December 2026
- New input page: hotel URLs first, then the dates with a calendar. Everything else is optional, in sections below. Field names did not change, so saved tasks, schedules and API calls keep working.
- Check-out date (`checkOut`) or number of nights, right below the check-in date, and a choice (`stayMode`): a price for each night, for example the next 7 nights, or one price for the whole stay. Without the new fields everything works as before.
- An address whose hotel code belongs to another hotel than the name in it gives a free row that says so, never a price.
- More addresses are understood: Four Seasons, Premier Inn, Accor and page titles such as "Claridge's: Luxury Hotel".
- A name Google does not answer ("JW Marriott Hotel Riyadh") is asked once more without the word "hotel".

## 0.1.28, 30 December 2026
- Correct names that were refused are accepted, for example "The Bowery Hotel, New York" and "Hotel de Russie, Rome". Long lists need far less memory.

## 0.1.27, 29 December 2026
- FIVE and Central Hotels: every hotel of the group is found, not only those on Google's first list.

## 0.1.26, 29 December 2026
- Faster: all dates of a hotel list are read side by side. 5 hotels on 7 dates take about 75 seconds instead of 4 to 7 minutes; a big city takes about half the time.
- A slow page is asked once more over another address.
- A run that is moved to another server goes on without reading or charging a hotel twice, also in the middle of saving.

## 0.1.25, 28 December 2026
- Dates that move with the run: `today`, `tomorrow`, `+30d`, `+2w`, `+1m` in `checkIn`, `checkInDates`, `dateFrom` and `dateTo`. A daily or weekly schedule no longer goes stale.
- 28 more hotel groups in chain mode, 56 in all, among them Premier Inn, Golden Tulip, FIVE, JA, Citymax, Motel One, Travelodge UK, MGM Resorts and Caesars.
- The hotel's own room list: cheapest refundable rate with its last free day, cheapest rate with breakfast, and every room as a row with `includeRooms`. No extra charge.
- Three gaps: against every seller, against the big booking sites, and at the same terms. Also in percent. Booking.com and Expedia have their own fields.
- Booking.com is no longer missed when it keeps a lower price for its members.
- Accounts on the free Apify plan ask Google more slowly, so that Google does not block big cities (tested: 410 requests with 5 addresses, no block).
- Less memory: big cities use less than half of the default 512 MB.
- A date in the past no longer stops the other dates.
- A run that was cut by its time limit searches the city again when it is started again.

## 0.1.24, 28 December 2026
- The right hotel or no price: another city, another sub-brand or a similar name is refused, with suggestions.
- One charge per real hotel and date, also when it is written in two ways.
- `status` and `message` on every summary row; member and conditional prices are marked.
