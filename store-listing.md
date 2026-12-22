# Apify Store listing – Hotel Direct Rates

**Publisher:** DigitLab

## Title
Hotel Direct Rates – Official Site vs OTA Prices

## SEO title (≤60)
Hotel Official Site Price vs OTA – Rate Parity Checker

## SEO description (≤155)
Get a hotel's official-site price, cheapest OTA price and parity gap for your dates. Google Hotels + Cloudbeds + SiteMinder. $4 per 1,000 hotel-stays.

## Short description (≤200)
Official-site price vs cheapest OTA for any hotel and date: Google Hotels official price, Cloudbeds and SiteMinder direct rates, parity gap. Gulf-focused, pay only when a price is found.

## Categories
- Travel (primary)
- E-commerce
- Automation

## Pricing (pay per event)
- Event `hotel-stay`: $0.004 (= $4.00 / 1,000). Charged once per hotel × check-in × occupancy with ≥1 price.
- No start fee. Errors, sold out and summaries free.
- Measured platform cost: ~0.12 CU / 1,000 hotel-stays (P1, 15 Dec 2026). Margin far above 60% after Apify's 20%.

## Example inputs
1. Parity check for a competitor set (googleMode always) – see README.
2. Monitoring one hotel over many dates: `dateFrom` + `dateTo` in one run.
   Prefilled test input: Pulitzer Amsterdam + Atlantis The Palm Dubai, no date (= 30 days from today).
3. Direct engine: `["https://hotels.cloudbeds.com/en/reservation/02znt9"]`.

## Competitors (15 Dec 2026)
- scrapercompany/official-hotel-rates-scraper – $6/1K, claims 255+ engines (unverified).
- kestrel/google-hotels-prices – $4/1K, Google only, has official nightly.
Our angle: Gulf focus, parity gap in the same run, honest per-source status, bundle with Hotel Reviews Scraper.
