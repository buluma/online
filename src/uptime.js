/**
 * Estimated uptime over the last `days` entries of a daily status string,
 * scoring each day by its status letter. Shared by the scoreboard and the
 * comparison cards so both follow the selected range the same way.
 * @param {string | undefined} daily one status letter per day, oldest first
 * @param {number} days
 * @param {Record<string, number>} scores percent per status letter
 * @returns {number}
 */
export function rangeUptime(daily, days, scores) {
  const slice = (daily || "").slice(-days);
  if (!slice.length) return 100;
  let total = 0;
  for (let i = 0; i < slice.length; i++) total += scores[slice[i]] || 100;
  return total / slice.length;
}

// Claude, OpenAI and GitHub all publish uptime as major-outage minutes plus
// 30% of partial-outage minutes; degraded performance does not count.
export const PARTIAL_OUTAGE_WEIGHT = 0.3;
const MINUTES_PER_DAY = 1440;

/**
 * Uptime over the last `days` dates from per-day outage minutes, using the
 * providers' own formula, so the 90-day figure matches their published one.
 * @param {Record<string, { partialMinutes?: number, majorMinutes?: number, titles?: string[], events?: string[] }> | undefined} details by "MM-DD"
 * @param {string[]} dates "MM-DD" per day, oldest first
 * @param {number} days
 * @returns {number}
 */
export function minuteUptime(details, dates, days) {
  const range = dates.slice(-days);
  let down = 0;
  for (const date of range) {
    const day = details && details[date];
    if (!day) continue;
    down += (day.majorMinutes || 0) + PARTIAL_OUTAGE_WEIGHT * (day.partialMinutes || 0);
  }
  return 100 * (1 - down / (range.length * MINUTES_PER_DAY));
}

/**
 * Whether a service's details carry outage minutes. The bundled fallback has
 * no details at all, and status data cached before minutes were stored has
 * OpenAI entries with titles only; both must use the per-day estimate instead.
 * @param {Record<string, object> | undefined} details
 * @returns {boolean}
 */
export function hasMinuteData(details) {
  if (!details) return false;
  return Object.values(details).every(function (day) {
    return typeof (/** @type {any} */ (day).partialMinutes) === "number";
  });
}
