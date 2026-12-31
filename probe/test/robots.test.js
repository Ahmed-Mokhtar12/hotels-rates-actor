import test from 'node:test'; import assert from 'node:assert/strict'; import { robotsAllows } from '../src/robots.js';
test('wildcards, longest match, other agents ignored', () => {
    const t = 'User-agent: BadBot\nDisallow: /\n\nUser-agent: *\nDisallow: /*/book/\nAllow: /*/book/hotel-rooms/\nDisallow: /booking/\nDisallow: /x$';
    assert.equal(robotsAllows(t, 'https://a.com/en-us/book/rooms/76941?x=1').allowed, false);
    assert.equal(robotsAllows(t, 'https://a.com/en-us/book/hotel-rooms/1').allowed, true);
    assert.equal(robotsAllows(t, 'https://a.com/booking/en/1').allowed, false);
    assert.equal(robotsAllows(t, 'https://a.com/x?y').allowed, true);
    assert.equal(robotsAllows(t, 'https://a.com/hotels/').allowed, true);
    assert.equal(robotsAllows('', 'https://a.com/').allowed, true);
});
