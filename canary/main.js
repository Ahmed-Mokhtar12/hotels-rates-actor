// Private check of the published Actor: 6 well-known hotels, 30 days ahead, with the prices of Google (free of the price service). It fails (and Apify sends an email)
// when two checks in a row are bad, so one slow hour at Google does not raise an alarm. The paid price service is checked once a day and counted apart.
import { Actor, log } from 'apify';
import { judge, judgeService } from './judge.js';

await Actor.init();
const { actorId, build, timeoutSecs = 900, service = false } = (await Actor.getInput()) || {};
if (!actorId) await Actor.fail('Input "actorId" is missing.');
const HOTELS = {
    'Atlantis The Palm Dubai': 'Atlantis', 'JW Marriott Marquis Hotel Dubai': 'JW Marriott Marquis', 'London Hilton on Park Lane': 'Park Lane',
    'New York Marriott Marquis': 'Marriott Marquis', 'https://www.hilton.com/en/hotels/lonhitw-london-hilton-on-park-lane/': 'Park Lane', 'Pulitzer Amsterdam': 'Pulitzer',
};
const SERVICE_HOTEL = 'https://www.hilton.com/en/hotels/lonhitw-london-hilton-on-park-lane/';
const checkIn = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
const store = await Actor.openKeyValueStore('hotels-rates-canary');
const key = `STATE-${actorId}`; const before = (await store.getValue(key)) || {};
let serviceBad = before.serviceBad || 0; // bad service checks in a row
let verdict;
try {
    const run = await Actor.call(actorId, { hotels: Object.keys(HOTELS), checkIn, nights: 1, currency: 'USD', useGooglePrices: true, useChainApi: false }, { ...(build ? { build } : {}), memory: 512, timeout: timeoutSecs });
    const { items } = await Actor.apifyClient.dataset(run.defaultDatasetId).listItems();
    verdict = { runId: run.id, ...judge(HOTELS, items, { runStatus: run.status, checkIn }) };
    // one credit a day (about 30 of the 1,000 a month), only in the first check of the day; after a bad one in every check until it is good again
    if (service || serviceBad || new Date().getUTCHours() === 22) {
        const one = await Actor.call(actorId, { hotels: [SERVICE_HOTEL], checkIn, nights: 1, currency: 'GBP' }, { ...(build ? { build } : {}), memory: 512, timeout: timeoutSecs });
        const problems = judgeService((await Actor.apifyClient.dataset(one.defaultDatasetId).listItems()).items, { runStatus: one.status, checkIn });
        verdict.service = problems.length ? 'bad' : 'ok'; verdict.serviceProblems = problems; serviceBad = problems.length ? serviceBad + 1 : 0;
    }
} catch (e) { verdict = { ok: false, problems: [`the check itself failed: ${e.message}`] }; }
const badInARow = verdict.ok ? 0 : (before.badInARow || 0) + 1;
const now = { at: new Date().toISOString(), checkIn, badInARow, serviceBad, ...verdict };
await store.setValue(key, now); await Actor.pushData(now);
log.info(JSON.stringify(now));
if (serviceBad >= 2) await Actor.fail(`The price service failed ${serviceBad} checks in a row: ${(verdict.serviceProblems || []).join('; ') || 'not checked this time'}`);
if (badInARow >= 2) await Actor.fail(`${badInARow} bad checks in a row: ${verdict.problems.join('; ')}`);
await Actor.exit(verdict.ok ? `OK: ${verdict.official} of ${Object.keys(HOTELS).length} hotels with an official price` : `First bad check: ${verdict.problems.join('; ')}`);
