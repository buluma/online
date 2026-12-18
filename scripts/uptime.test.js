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

import { minuteUptime, hasMinuteData } from '../src/uptime.js';

const DATES = ['12-15', '12-16', '12-17', '12-18'];

test('minuteUptime counts major minutes fully and partial minutes at 30%', () => {
  const details = { '12-17': { partialMinutes: 100, majorMinutes: 14 }, '12-15': { partialMinutes: 0, majorMinutes: 1440 } };
  // Last 2 days: (14 + 0.3 * 100) minutes down out of 2 * 1440.
  assert.equal(minuteUptime(details, DATES, 2), 100 * (1 - 44 / 2880));
  // All 4 days include the full-day outage on 12-15.
  assert.equal(minuteUptime(details, DATES, 4), 100 * (1 - (1440 + 44) / 5760));
});

test('minuteUptime ignores days outside the range and title-only entries', () => {
  assert.equal(minuteUptime({ '12-01': { partialMinutes: 0, majorMinutes: 600 }, '12-18': { titles: ['x'] } }, DATES, 4), 100);
});

test('hasMinuteData needs details for the service with minutes on every entry', () => {
  assert.equal(hasMinuteData(undefined), false);
  assert.equal(hasMinuteData({}), true);
  assert.equal(hasMinuteData({ '12-18': { partialMinutes: 0, majorMinutes: 5, titles: [] } }), true);
  assert.equal(hasMinuteData({ '12-18': { titles: ['older data without minutes'] } }), false);
});
