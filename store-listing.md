# Apify Store listing – Hotel Direct Rates (2 Jan 2027)

**Publisher:** DigitLab

## Title
Hotel Direct Rates Scraper: Prices from Hotel Websites

## Description
Get the price hotels ask on their own websites: Marriott, Hilton, Hyatt, IHG, Accor, Four Seasons, Best Western and independent hotels. One hotel, a comp set or a chain in a city, for many dates. Optional: Booking.com, Expedia and Agoda prices with the rate parity gap. Pay only for priced stays.

## SEO title
Hotel Rates API: Prices from Hotels' Own Websites

## SEO description
Hotel direct rates for any dates: Marriott, Hilton, Hyatt, IHG and more, public and member prices, with an optional rate parity check against OTAs.

## Prices (events, per 1,000)
| Event | Title | Price |
|---|---|---|
| `hotel-stay` | Hotel-stay with a price | $4 |
| `chain-stay` | Hotel-stay of Marriott, Hilton, Hyatt, IHG, Choice or Premier Inn, price of the chain itself | $15 |
| `chain-group-stay` | The same, 4 or more hotels of the chain for the same date | $8 |
| `chain-public-rate` | Marriott: public rate beside the member rate | $3 |
| `independent-stay` | Independent or Accor hotel, through a price service (from 0.1.32) | $15 |

In force since 1 Jan 2027, 19:58 UTC.

## Example input
`{"hotels": ["https://www.hilton.com/en/hotels/lonhitw-london-hilton-on-park-lane/", "https://www.mandarinoriental.com/en/london/hyde-park"], "nights": 3, "stayMode": "each_night", "currency": "GBP"}`

## Categories
Travel, E-commerce, Automation

## Icon
Hotel building with a price tag, navy and amber, 512 x 512 (kept in the project files, plan-10/build/icon.png).
