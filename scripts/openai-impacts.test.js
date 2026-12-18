import test from "node:test";
import assert from "node:assert/strict";

import { extractOpenAIImpactMinutes } from "./provider-status.js";

// Builds a page the way status.openai.com ships it: the data rides in
// Next.js flight chunks, JSON-string-encoded inside self.__next_f.push calls.
function page(payload) {
  const text = JSON.stringify(payload);
  const half = Math.floor(text.length / 2);
  const chunk = (s) => `<script>self.__next_f.push([1,${JSON.stringify(s)}])</script>`;
  return `<html><body>${chunk("0:[]\n4c:" + text.slice(0, half))}${chunk(text.slice(half))}</body></html>`;
}

const structure = {
  id: "s",
  items: [
    { component: "$undefined", group: { id: "g-api", name: "APIs", components: [{ component_id: "A", name: "Responses" }, { component_id: "B", name: "Batch" }] } },
    { component: "$undefined", group: { id: "g-chat", name: "ChatGPT", components: [{ component_id: "C", name: "Login" }] } },
    { component: "$undefined", group: { id: "g-x", name: "Ads Platform", components: [{ component_id: "D", name: "Ads API" }] } },
  ],
};

const impact = (component_id, status, start_at, end_at) => ({ component_id, status, start_at, end_at, id: start_at, status_page_incident_id: "i" });

test("merges a group's overlapping impacts at the worst status per moment", () => {
  const html = page({
    data: {
      component_impacts: [
        impact("A", "partial_outage", "2026-12-10T10:00:00Z", "2026-12-10T11:00:00Z"),
        impact("B", "full_outage", "2026-12-10T10:30:00Z", "2026-12-10T10:45:00Z"),
        impact("A", "degraded_performance", "2026-12-10T12:00:00Z", "2026-12-10T13:00:00Z"),
      ],
      structure,
    },
  });
  const minutes = extractOpenAIImpactMinutes(html, ["12-09", "12-10"]);
  // 10:00-10:30 partial, 10:30-10:45 full (B wins), 10:45-11:00 partial; degraded is not downtime.
  assert.deepEqual(minutes["OpenAI APIs"], { "12-10": { partialMinutes: 45, majorMinutes: 15 } });
  assert.deepEqual(minutes.ChatGPT, {});
});

test("splits an impact across UTC midnight and ignores days outside the range", () => {
  const html = page({
    data: {
      component_impacts: [
        impact("C", "full_outage", "2026-12-09T23:30:00Z", "2026-12-10T00:20:00Z"),
        impact("C", "partial_outage", "2026-09-01T00:00:00Z", "2026-09-01T01:00:00Z"),
      ],
      structure,
    },
  });
  const minutes = extractOpenAIImpactMinutes(html, ["12-09", "12-10"]);
  assert.deepEqual(minutes.ChatGPT, {
    "12-09": { partialMinutes: 0, majorMinutes: 30 },
    "12-10": { partialMinutes: 0, majorMinutes: 20 },
  });
});

test("only reports groups the site tracks", () => {
  const html = page({ data: { component_impacts: [impact("D", "full_outage", "2026-12-10T00:00:00Z", "2026-12-10T01:00:00Z")], structure } });
  assert.deepEqual(Object.keys(extractOpenAIImpactMinutes(html, ["12-10"])).sort(), ["ChatGPT", "OpenAI APIs"]);
});

test("fails loudly when the page no longer carries impact data", () => {
  assert.throws(() => extractOpenAIImpactMinutes("<html></html>", ["12-10"]), /component_impacts/);
});
