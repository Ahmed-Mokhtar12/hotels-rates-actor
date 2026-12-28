# Changelog

## 0.1, January 2027
- Dates that move with the run: `today`, `tomorrow`, `+30d`, `+2w`, `+1m` in `checkIn`, `checkInDates`, `dateFrom` and `dateTo`. A daily or weekly schedule no longer goes stale.
- 31 more hotel groups in chain mode, among them Premier Inn, Golden Tulip, Citadines, FIVE, JA, Citymax, Motel One, Travelodge UK, MGM Resorts and Caesars.
- Accounts on the free Apify plan ask Google more slowly, so big cities no longer get blocked.
- A date in the past no longer stops the other dates.
- A run that was cut by its time limit searches the city again when it is started again.

## 0.1.24, 28 December 2026
- The right hotel or no price: another city, another sub-brand or a similar name is refused, with suggestions.
- One charge per real hotel and date, also when it is written in two ways.
- `status` and `message` on every summary row; member and conditional prices are marked.
