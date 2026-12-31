// Tools for the owner's private development Actor. The published Actor never runs them, whatever its input says.
import { Actor, log } from 'apify';
import { createDirectrate } from './directrate.js';
import { createBookingApi } from './booking-api.js';

const DEV_ACTOR = '4C0aS4mEYkCKIFHd3';
// Outside the platform (tests, a developer's computer) there is no Actor id
export const isOwnerActor = () => !Actor.isAtHome() || Actor.getEnv().actorId === DEV_ACTOR;

export async function recordUsage(client, runCredits) {
    const u = (await client.usage()).json || {};
    const store = await Actor.openKeyValueStore('directrate-usage');
    await store.setValue('LATEST', { at: new Date().toISOString(), plan: u.plan, used: u.credits_used, limit: u.credits_limit, remaining: u.credits_remaining, resetsOn: u.resets_on, runCredits });
    log.info(`directrate: ${u.credits_remaining} of ${u.credits_limit} credits left (plan ${u.plan}, resets ${u.resets_on})`);
}

// Input { chainApiUsageOnly: true }: record how many chain API credits are left, then end. The check is free.
// Input { bookingApiAccountOnly: true }: the same for the booking service of independent hotels, also free
export async function runOwnerTool(input) {
    if (isOwnerActor() && process.env.SCRAPERCOMPANY_API_KEY && input.bookingApiAccountOnly) {
        const account = await createBookingApi(process.env.SCRAPERCOMPANY_API_KEY, { log }).account();
        await Actor.setValue('BOOKING_ACCOUNT', account); log.info(`booking service: ${account.available} credits left (plan ${account.plan}, bought ${account.topup ?? 0})`);
        return true;
    }
    if (!isOwnerActor() || !process.env.DIRECTRATE_API_KEY || !input.chainApiUsageOnly) return false;
    await recordUsage(createDirectrate(process.env.DIRECTRATE_API_KEY, { log }));
    return true;
}
