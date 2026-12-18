import test from 'node:test';
import assert from 'node:assert/strict';

import { rangeUptime } from '../src/uptime.js';
import { UPTIME_SCORE } from '../src/config.js';

test('averages the per-day scores over the last N days only', () => {
  // 90 days: a major outage 10 days ago, then 7 clean days.
  const daily = 'g'.repeat(80) + 'r' + 'g'.repeat(9);
  assert.equal(rangeUptime(daily, 7, UPTIME_SCORE), 100);
  assert.equal(rangeUptime(daily, 30, UPTIME_SCORE), (29 * 100 + 95) / 30);
  assert.equal(rangeUptime(daily, 90, UPTIME_SCORE), (89 * 100 + 95) / 90);
});

test('scores each status letter with the scoreboard weights', () => {
  assert.equal(rangeUptime('gyorb', 5, UPTIME_SCORE), (100 + 99.5 + 98 + 95 + 99) / 5);
});

test('counts unknown letters as operational, like the scoreboard', () => {
  assert.equal(rangeUptime('gx', 2, UPTIME_SCORE), 100);
});

test('returns 100 for a missing history instead of NaN', () => {
  assert.equal(rangeUptime('', 7, UPTIME_SCORE), 100);
  assert.equal(rangeUptime(undefined, 7, UPTIME_SCORE), 100);
});
