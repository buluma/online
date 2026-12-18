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
