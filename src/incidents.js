// Active incidents and upcoming maintenance from the providers' public APIs,
// normalized for the banner at the top of the page.

const MAINTENANCE_LOOKAHEAD_MS = 7 * 24 * 60 * 60 * 1000;
const CLOSED_INCIDENT = new Set(["resolved", "postmortem"]);
const ACTIVE_MAINTENANCE = new Set(["in_progress", "verifying"]);
const IMPACT_RANK = { critical: 3, major: 2, minor: 1, none: 0, maintenance: 0 };

/**
 * @typedef {object} Notice
 * @property {"Claude" | "OpenAI" | "GitHub"} provider
 * @property {"incident" | "maintenance"} kind
 * @property {string} title
 * @property {string} status human-readable, e.g. "investigating" or "in progress"
 * @property {string} impact
 * @property {string} url
 * @property {string | null} startsAt ISO time for maintenance that has not started yet
 */

// Links come from provider data; anything but http(s) falls back to the status page.
function safeUrl(url, fallback) {
  return /^https?:\/\//i.test(String(url || "")) ? url : fallback;
}

function readable(status) {
  return String(status || "").replace(/_/g, " ");
}

// Statuspage summaries (Claude, GitHub): unresolved incidents and scheduled maintenance.
function fromStatuspage(provider, summary, fallbackUrl, now) {
  if (!summary) return [];
  const base = safeUrl(summary.page && summary.page.url, fallbackUrl).replace(/\/$/, "");
  /** @type {Notice[]} */
  const notices = [];
  for (const incident of summary.incidents || []) {
    if (CLOSED_INCIDENT.has(incident.status)) continue;
    notices.push({
      provider,
      kind: "incident",
      title: incident.name,
      status: readable(incident.status),
      impact: incident.impact || "none",
      url: safeUrl(incident.shortlink || `${base}/incidents/${incident.id}`, base),
      startsAt: null,
    });
  }
  for (const maintenance of summary.scheduled_maintenances || []) {
    const active = ACTIVE_MAINTENANCE.has(maintenance.status);
    const startsIn = Date.parse(maintenance.scheduled_for) - now;
    const soon = maintenance.status === "scheduled" && startsIn <= MAINTENANCE_LOOKAHEAD_MS;
    if (!active && !soon) continue;
    notices.push({
      provider,
      kind: "maintenance",
      title: maintenance.name,
      status: readable(maintenance.status),
      impact: "maintenance",
      url: safeUrl(maintenance.shortlink || `${base}/incidents/${maintenance.id}`, base),
      startsAt: active ? null : maintenance.scheduled_for,
    });
  }
  return notices;
}

// OpenAI's incidents.json (incident.io) has no shortlink and no maintenance feed.
function fromOpenAI(feed) {
  /** @type {Notice[]} */
  const notices = [];
  for (const incident of (feed && feed.incidents) || []) {
    if (CLOSED_INCIDENT.has(incident.status)) continue;
    notices.push({
      provider: "OpenAI",
      kind: "incident",
      title: incident.name,
      status: readable(incident.status),
      impact: incident.impact || "none",
      url: "https://status.openai.com",
      startsAt: null,
    });
  }
  return notices;
}

/**
 * @param {{ claude?: any, openaiIncidents?: any, github?: any }} sources raw API responses; null when a fetch failed
 * @param {number} [now]
 * @returns {Notice[]} incidents first, worst impact first; maintenance last
 */
export function collectNotices(sources, now = Date.now()) {
  const notices = [
    ...fromStatuspage("Claude", sources.claude, "https://status.claude.com", now),
    ...fromOpenAI(sources.openaiIncidents),
    ...fromStatuspage("GitHub", sources.github, "https://www.githubstatus.com", now),
  ];
  const rank = (n) => (n.kind === "incident" ? 10 : 0) + (IMPACT_RANK[n.impact] || 0);
  // Array.prototype.sort is stable, so equal ranks keep provider order.
  return notices.sort((a, b) => rank(b) - rank(a));
}
