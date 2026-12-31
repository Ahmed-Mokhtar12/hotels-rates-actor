# Operations: watch, roll back, repair (28 Dec 2026)

## Watch
- **Canary** (`canary/`, private Actor `hotels-rates-canary`): reads 6 well-known hotels 30 days ahead with the published Actor, 4 times a day.
  From the brand-price release on it also asks one Hilton hotel through the price service once a day (1 credit), with its own count of bad checks.
  Two bad checks in a row make its run fail, and the schedule sends an email. State: key-value store `hotels-rates-canary`.
- **Inside a run:** 10 unreadable hotel pages and none readable → two reference hotels are read; if they fail too, the run ends as FAILED and says why. Nothing is charged for unread hotels.
- **Weekly look:** outside users, returning users, paid stays, open issues, Apify cost.

## Roll back (about 3 minutes)
1. Find the last good build of the published Actor in its Builds tab.
2. Tag it `latest` again (`PUT /v2/acts/{actor}` with `taggedBuilds: { latest: { buildId } }`), or rebuild the source of its git tag.
3. Run the canary once by hand and check that it says OK.
For anything older than 0.1.24, rebuild the source from git instead of tagging the old build.

## When prices were wrong
1. Roll back, or stop the damage with a new build that refuses the bad case (a free row is better than a wrong price).
2. Put a notice on the Store page: what was wrong, from when to when, which inputs.
3. Add the page or input that caused it to the tests before the repair is published.
4. Customers report on the Issues tab with the run link. First answer within one working day. Apify handles refunds of a run on request; confirm the claim there.

## Publish
1. All tests pass; the dev Actor passes the name check (300 inputs) and one whole city.
2. The owner approves. Every publish needs its own approval.
3. Deploy, run the canary, check that `latest` is the new build, tag the commit `v0.1.<build>`.
