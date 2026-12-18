import { inferOpenAIIncidentGroups } from "./openai-groups.js";

const OPENAI_HISTORY_LABEL_TO_SERVICE = {
  APIs: "OpenAI APIs",
  ChatGPT: "ChatGPT",
  Codex: "Codex",
  Sora: "Sora",
  FedRAMP: "FedRAMP",
};

const OPENAI_PILL_TO_STATUS = {
  Operational: "g",
  DegradedPerformance: "y",
  PartialOutage: "o",
  FullOutage: "r",
};

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stripCdata(value) {
  return value
    .replace(/^<!\[CDATA\[/, "")
    .replace(/\]\]>$/, "")
    .trim();
}

function extractJsonObjectAfter(text, marker) {
  const markerIndex = text.indexOf(marker);
  if (markerIndex === -1) throw new Error(`Missing marker: ${marker}`);

  const start = markerIndex + marker.length;
  let index = start;
  let depth = 0;
  let inString = false;
  let escape = false;
  let started = false;

  for (; index < text.length; index++) {
    const ch = text[index];
    if (!started) {
      if (ch === "{") {
        started = true;
        depth = 1;
      }
      continue;
    }

    if (inString) {
      if (escape) escape = false;
      else if (ch === "\\") escape = true;
      else if (ch === '"') inString = false;
      continue;
    }

    if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        index++;
        break;
      }
    }
  }

  return text.slice(start, index);
}

function dateKeyFromIso(isoDate) {
  const date = new Date(isoDate);
  return `${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

export function buildUtcDateRange(days, endDate = new Date()) {
  const today = new Date(
    Date.UTC(
      endDate.getUTCFullYear(),
      endDate.getUTCMonth(),
      endDate.getUTCDate(),
    ),
  );
  const dates = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() - i);
    dates.push(d);
  }
  return dates;
}

export function extractUptimeComponentCodes(html) {
  return [
    ...new Set(
      [...html.matchAll(/data-uptime-lazy="([a-z0-9]+)"/g)].map(
        (match) => match[1],
      ),
    ),
  ];
}

/** @param {any} [showcase] */
export function extractClaudeHistory(html, showcase = null) {
  let uptimeData;
  let uptimeHtml = html;

  if (showcase) {
    uptimeData = showcase.timelines || {};
    uptimeHtml += `\n${Object.values(showcase.components || {}).join("\n")}`;
  } else {
    const raw = extractJsonObjectAfter(html, "window.uptimeData = ");
    uptimeData = JSON.parse(raw);
  }

  if (Object.keys(uptimeData).length === 0) {
    throw new Error("Claude uptime history is empty");
  }

  const dates = Object.values(uptimeData)[0].days.map((day) =>
    dateKeyFromIso(day.date),
  );
  const historyBySource = {};

  for (const value of Object.values(uptimeData)) {
    const code = value.component.code;
    const uptimeMatch = uptimeHtml.match(
      new RegExp(
        `id="uptime-percent-${escapeRegExp(code)}"[\\s\\S]*?<var data-var="uptime-percent">([\\d.]+)</var>`,
      ),
    );
    historyBySource[value.component.name] = {
      uptime: uptimeMatch ? Number(uptimeMatch[1]) : null,
      days: value.days.map((day) => ({
        date: dateKeyFromIso(day.date),
        status: day.outages.m
          ? "r"
          : day.outages.p
            ? "o"
            : day.related_events?.length
              ? "y"
              : "g",
        partialMinutes: Math.round((day.outages.p || 0) / 60),
        majorMinutes: Math.round((day.outages.m || 0) / 60),
        relatedEvents: (day.related_events || []).map((event) => event.name),
      })),
    };
  }

  return { dates, historyBySource };
}

export function extractOpenAIHistory(html, targetDays) {
  const sectionRe =
    /<h3 class="font-medium(?:[^"]*)">([^<]+)<\/h3>[\s\S]*?<var percentage>([\d.]+)<\/var>% uptime[\s\S]*?<svg width="100%" height="16" viewBox="0 0 668 16"[^>]*>([\s\S]*?)<\/svg>/g;
  const historyByService = {};

  for (const match of html.matchAll(sectionRe)) {
    const rawName = match[1];
    const service = OPENAI_HISTORY_LABEL_TO_SERVICE[rawName];
    if (!service) continue;

    const statuses = [...match[3].matchAll(/pill([A-Za-z]+)/g)].map(
      (item) => OPENAI_PILL_TO_STATUS[item[1]] || "g",
    );

    const normalized =
      targetDays && statuses.length > targetDays
        ? statuses.slice(-targetDays)
        : statuses;

    historyByService[service] = {
      uptime: Number(match[2]),
      statuses: normalized.join(""),
      rawLength: statuses.length,
    };
  }

  return historyByService;
}

// status.openai.com is a Next.js page; its data ships as JSON-string chunks
// pushed onto self.__next_f. Joined and decoded, they form the flight payload.
function decodeNextFlight(html) {
  const chunks = [...html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)];
  return chunks.map((match) => JSON.parse(match[1])).join("");
}

// The JSON value (object or array) that follows `"key":` in the payload.
function extractJsonValueAfter(text, key) {
  const marker = `"${key}":`;
  const markerIndex = text.indexOf(marker);
  if (markerIndex === -1) throw new Error(`OpenAI status page has no ${key} data`);
  const start = markerIndex + marker.length;
  const open = text[start];
  const close = open === "[" ? "]" : "}";
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let index = start; index < text.length; index++) {
    const ch = text[index];
    if (inString) {
      if (escape) escape = false;
      else if (ch === "\\") escape = true;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === open) depth++;
    else if (ch === close && --depth === 0) return JSON.parse(text.slice(start, index + 1));
  }
  throw new Error(`OpenAI status page has truncated ${key} data`);
}

const OPENAI_IMPACT_RANK = { partial_outage: 1, full_outage: 2 };
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Daily outage minutes per tracked OpenAI group, from the per-component impact
 * windows embedded in the status page. Within a group the worst status at each
 * moment counts, matching how OpenAI computes its published group uptime.
 * Degraded performance is not downtime and is skipped.
 * @param {string | undefined} html
 * @param {string[]} dates "MM-DD" keys to keep
 * @returns {Record<string, Record<string, { partialMinutes: number, majorMinutes: number }>>}
 */
export function extractOpenAIImpactMinutes(html, dates) {
  const payload = decodeNextFlight(html || "");
  const impacts = extractJsonValueAfter(payload, "component_impacts");
  const structure = extractJsonValueAfter(payload, "structure");
  const dateSet = new Set(dates);
  const result = {};

  for (const item of structure.items || []) {
    const group = item && typeof item.group === "object" ? item.group : null;
    const service = group && OPENAI_HISTORY_LABEL_TO_SERVICE[group.name];
    if (!service) continue;
    const componentIds = new Set((group.components || []).map((c) => c.component_id));

    const windows = impacts
      .filter((impact) => componentIds.has(impact.component_id) && OPENAI_IMPACT_RANK[impact.status])
      .map((impact) => ({
        start: Date.parse(impact.start_at),
        end: Date.parse(impact.end_at),
        rank: OPENAI_IMPACT_RANK[impact.status],
      }))
      .filter((w) => w.end > w.start);

    // Cut at every window edge and UTC midnight, then charge each segment
    // to its day at the worst status covering it.
    const cuts = new Set();
    for (const w of windows) {
      cuts.add(w.start);
      cuts.add(w.end);
      for (let t = Math.floor(w.start / DAY_MS + 1) * DAY_MS; t < w.end; t += DAY_MS) cuts.add(t);
    }
    const points = [...cuts].sort((a, b) => a - b);
    const days = {};
    for (let i = 0; i + 1 < points.length; i++) {
      const from = points[i];
      const to = points[i + 1];
      let rank = 0;
      for (const w of windows) if (w.start <= from && w.end >= to && w.rank > rank) rank = w.rank;
      if (!rank) continue;
      const date = dateKeyFromIso(new Date(from).toISOString());
      if (!dateSet.has(date)) continue;
      const day = (days[date] = days[date] || { partialMinutes: 0, majorMinutes: 0 });
      day[rank === 2 ? "majorMinutes" : "partialMinutes"] += (to - from) / 60000;
    }
    for (const day of Object.values(days)) {
      day.partialMinutes = Math.round(day.partialMinutes);
      day.majorMinutes = Math.round(day.majorMinutes);
    }
    result[service] = days;
  }
  return result;
}

export function parseOpenAIFeed(xml) {
  const entries = [];
  for (const match of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const body = match[1];
    const title = stripCdata(
      (body.match(/<title[^>]*>([\s\S]*?)<\/title>/) || [])[1] || "",
    );
    const updated = (body.match(/<updated>([^<]+)<\/updated>/) || [])[1];
    const content = stripCdata(
      (body.match(/<content[^>]*>([\s\S]*?)<\/content>/) || [])[1] || "",
    );
    const components = [
      ...content.matchAll(/<li>([^<(]+)\s*\([^)]*\)<\/li>/g),
    ].map((item) => item[1].trim());
    if (!title || !updated) continue;
    entries.push({ title, updated, date: dateKeyFromIso(updated), components });
  }
  return entries;
}

/** @param {any} [showcase] */
export function extractGitHubHistory(html, showcase = null) {
  let uptimeData;
  let uptimeHtml = html;

  if (showcase) {
    uptimeData = showcase.timelines || {};
    uptimeHtml += `\n${Object.values(showcase.components || {}).join("\n")}`;
  } else {
    const raw = extractJsonObjectAfter(html, "window.uptimeData = ");
    uptimeData = JSON.parse(raw);
  }

  if (Object.keys(uptimeData).length === 0) {
    throw new Error("GitHub uptime history is empty");
  }

  const dates = Object.values(uptimeData)[0].days.map((day) =>
    dateKeyFromIso(day.date),
  );
  const historyBySource = {};

  for (const value of Object.values(uptimeData)) {
    const code = value.component.code;
    const uptimeMatch = uptimeHtml.match(
      new RegExp(
        `id="uptime-percent-${escapeRegExp(code)}"[\\s\\S]*?<var data-var="uptime-percent">([\\d.]+)</var>`,
      ),
    );
    historyBySource[value.component.name] = {
      id: code,
      uptime: uptimeMatch ? Number(uptimeMatch[1]) : null,
      days: value.days.map((day) => ({
        date: dateKeyFromIso(day.date),
        status: day.outages.m
          ? "r"
          : day.outages.p
            ? "o"
            : day.related_events?.length
              ? "y"
              : "g",
        partialMinutes: Math.round((day.outages.p || 0) / 60),
        majorMinutes: Math.round((day.outages.m || 0) / 60),
        relatedEvents: (day.related_events || []).map((event) => event.name),
      })),
    };
  }

  return { dates, historyBySource };
}

export function openAIFeedGroups(entry) {
  return inferOpenAIIncidentGroups({
    name: entry.title,
    components: (entry.components || []).map((name) => ({ name })),
  });
}
