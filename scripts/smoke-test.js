#!/usr/bin/env node
// Smoke test: validates public/data/status.json against the providers'
// native historical uptime bars and live current-status summaries.
//
// --offline runs only the checks that need no network (structure and internal
// consistency), so CI results don't depend on live provider state.

import { readFileSync } from 'fs';
import { SEED_DATA } from '../src/data.js';
import {
  OPENAI_SERVICES,
  liveOpenAIGroupStatus,
  openAIComponentGroups,
} from './openai-groups.js';
import { CLAUDE_COMPONENT_MAP, findSharedServices } from '../src/components.js';
import { hasMinuteData, minuteUptime } from '../src/uptime.js';
import {
  extractClaudeHistory,
  extractUptimeComponentCodes,
  extractOpenAIHistory,
} from './provider-status.js';

const VALID_STATUS_CHARS = new Set(['g', 'y', 'o', 'r', 'b']);

const CLAUDE_SERVICES = [
  'Claude API',
  'claude.ai',
  'Claude Code',
  'platform.claude.com',
  'Claude Cowork',
  'Claude for Government',
];

const TRACKED_CLAUDE_SERVICES = ['Claude API', 'claude.ai', 'Claude Code'];
const TRACKED_OPENAI_SERVICES = ['OpenAI APIs', 'ChatGPT', 'Codex'];

const STATUS_MAP = {
  operational: 'g',
  degraded_performance: 'y',
  partial_outage: 'o',
  major_outage: 'r',
  under_maintenance: 'b',
};

const PRIORITY = { g: 0, b: 1, y: 2, o: 3, r: 4 };

const OFFLINE = process.argv.includes('--offline');

let passed = 0;
let failed = 0;

function assert(condition, label) {
  if (condition) {
    passed++;
  } else {
    failed++;
    console.error(`  FAIL: ${label}`);
  }
}

async function fetchText(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'thenines-smoketest/1.0' },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`${url} -> ${res.status}`);
  return res.text();
}

async function fetchJSON(url) {
  return JSON.parse(await fetchText(url));
}

function uniqueSorted(values) {
  return [...new Set(values)].sort();
}

function report() {
  console.log(`\n${'═'.repeat(40)}`);
  console.log(`  ${passed} passed, ${failed} failed`);
  console.log(`${'═'.repeat(40)}`);

  if (failed > 0) process.exit(1);
}

async function main() {
  console.log('Loading status.json...');
  const raw = readFileSync('public/data/status.json', 'utf8');
  const data = JSON.parse(raw);
  const days = data.dates?.length || 90;

  console.log('\n── Structure ──');
  assert(typeof data.updated === 'string' && data.updated.length > 0, 'updated is non-empty string');
  assert(typeof data.startDate === 'string' && /^\d{2}-\d{2}$/.test(data.startDate), 'startDate is MM-DD format');
  assert(Array.isArray(data.dates) && data.dates.length === days, 'dates is an array');
  assert(data.dates.every(date => /^\d{2}-\d{2}$/.test(date)), 'dates entries are MM-DD');
  assert(typeof data.currentStatus === 'object', 'currentStatus is object');
  assert(typeof data.claudeDaily === 'object', 'claudeDaily is object');
  assert(typeof data.openaiDaily === 'object', 'openaiDaily is object');
  assert(typeof data.uptime === 'object', 'uptime is object');
  // The page formats these with toFixed, which throws on anything but a number.
  assert(Object.values(data.uptime || {}).every(v => typeof v === 'number' && Number.isFinite(v)), 'uptime values are finite numbers');
  assert(typeof data.oaiIncidents === 'object', 'oaiIncidents is object');
  assert(typeof data.claudeMinutes === 'object', 'claudeMinutes is object');
  assert(typeof data.claudeDetails === 'object', 'claudeDetails is object');
  assert(typeof data.openaiDetails === 'object', 'openaiDetails is object');

  console.log('\n── Claude Services ──');
  for (const svc of CLAUDE_SERVICES) {
    const str = data.claudeDaily[svc];
    assert(typeof str === 'string', `${svc} exists in claudeDaily`);
    assert(str?.length === days, `${svc} has ${days} days (got ${str?.length})`);
    assert([...(str || '')].every(ch => VALID_STATUS_CHARS.has(ch)), `${svc} contains only valid status chars`);
  }

  console.log('\n── OpenAI Services ──');
  for (const svc of OPENAI_SERVICES) {
    const str = data.openaiDaily[svc];
    assert(typeof str === 'string', `${svc} exists in openaiDaily`);
    assert(str?.length === days, `${svc} has ${days} days (got ${str?.length})`);
    assert([...(str || '')].every(ch => VALID_STATUS_CHARS.has(ch)), `${svc} contains only valid status chars`);
  }

  console.log('\n── Fallback Seed ──');
  assert(Array.isArray(SEED_DATA.dates) && SEED_DATA.dates.length === days, `seed has ${days} dates`);
  for (const [group, rows] of [['claudeDaily', SEED_DATA.claudeDaily], ['openaiDaily', SEED_DATA.openaiDaily], ['githubDaily', SEED_DATA.githubDaily]]) {
    for (const [name, str] of Object.entries(rows)) {
      assert(str.length === SEED_DATA.dates.length, `seed ${group}["${name}"] length matches seed dates`);
    }
  }

  console.log('\n── Aggregate Detail Consistency ──');
  for (const [date, minutes] of Object.entries(data.claudeMinutes)) {
    const total = TRACKED_CLAUDE_SERVICES.reduce((sum, serviceName) => {
      const detail = data.claudeDetails?.[serviceName]?.[date];
      return sum + ((detail?.partialMinutes || 0) + (detail?.majorMinutes || 0));
    }, 0);
    assert(minutes === total, `claudeMinutes["${date}"] matches tracked Claude row details`);
  }

  for (const [date, titles] of Object.entries(data.oaiIncidents)) {
    const aggregate = uniqueSorted(TRACKED_OPENAI_SERVICES.flatMap(serviceName => data.openaiDetails?.[serviceName]?.[date]?.titles || []));
    assert(JSON.stringify(uniqueSorted(titles)) === JSON.stringify(aggregate), `oaiIncidents["${date}"] matches tracked OpenAI row details`);
  }

  // The page computes range uptime from stored outage minutes. Over the full
  // window that must reproduce each provider's published uptime; a mismatch
  // means the minute data (or the provider's format) has drifted.
  console.log('\n── Uptime From Outage Minutes ──');
  /** @type {[string, string[]][]} */
  const minuteSources = [
    ['claudeDetails', [...TRACKED_CLAUDE_SERVICES, 'Claude for Government']],
    ['openaiDetails', OPENAI_SERVICES],
    ['githubDetails', Object.keys(data.githubDetails || {})],
  ];
  for (const [group, services] of minuteSources) {
    for (const serviceName of services) {
      const details = data[group]?.[serviceName];
      if (!hasMinuteData(details)) {
        console.log(`  SKIP: ${group}.${serviceName} has no outage minutes (data fetched before they were stored)`);
        continue;
      }
      const computed = minuteUptime(details, data.dates, data.dates.length);
      assert(Math.abs(computed - data.uptime[serviceName]) <= 0.02,
        `${serviceName} outage minutes reproduce published uptime (${computed.toFixed(3)} vs ${data.uptime[serviceName]})`);
    }
  }

  if (OFFLINE) {
    report();
    return;
  }

  console.log('\n── Live Provider Data ──');
  console.log('Fetching official pages...');
  const [claudeSummary, openaiSummary, claudeHtml, openaiHtml] = await Promise.all([
    fetchJSON('https://status.claude.com/api/v2/summary.json'),
    fetchJSON('https://status.openai.com/api/v2/summary.json'),
    fetchText('https://status.claude.com/'),
    fetchText('https://status.openai.com/'),
  ]);

  const claudeUptimeCodes = extractUptimeComponentCodes(claudeHtml);
  const claudeShowcase = claudeUptimeCodes.length
    ? await fetchJSON(
        `https://status.claude.com/uptime_showcase?components=${encodeURIComponent(claudeUptimeCodes.join(','))}`,
      )
    : null;
  const claudeHistory = extractClaudeHistory(claudeHtml, claudeShowcase);
  const openaiHistory = extractOpenAIHistory(openaiHtml, days);

  console.log('\n── Date Range Alignment ──');
  assert(JSON.stringify(data.dates) === JSON.stringify(claudeHistory.dates), 'dates matches Claude provider history');
  assert(data.startDate === claudeHistory.dates[0], 'startDate matches first provider date');

  console.log('\n── Claude History Alignment ──');
  // Group provider components by mapped service name
  const componentsByService = new Map();
  const claudeComponentNames = (claudeSummary.components || []).map(component => component.name);
  assert(findSharedServices(claudeComponentNames, CLAUDE_COMPONENT_MAP).length === 0, 'each Claude service has one live source component');
  for (const componentName of claudeComponentNames) {
    // null in the map means known but deliberately untracked.
    assert(componentName in CLAUDE_COMPONENT_MAP, `Claude component "${componentName}" is mapped`);
    const serviceName = CLAUDE_COMPONENT_MAP[componentName];
    if (!serviceName) continue;
    if (!componentsByService.has(serviceName)) componentsByService.set(serviceName, []);
    componentsByService.get(serviceName).push(componentName);
  }

  for (const [serviceName, componentNames] of componentsByService) {
    let matched = false;
    for (const componentName of componentNames) {
      const providerService = claudeHistory.historyBySource[componentName];
      if (!providerService) continue;

      const expectedStatuses = providerService.days.map(day => day.status).join('');
      if (data.claudeDaily[serviceName] === expectedStatuses &&
          data.uptime[serviceName] === providerService.uptime) {
        matched = true;
        // Also verify current status matches at least one component
        const summaryComponent = (claudeSummary.components || []).find(c => c.name === componentName);
        const expectedCurrent = summaryComponent ? (STATUS_MAP[summaryComponent.status] || 'g') : 'g';
        assert(data.currentStatus[serviceName] === expectedCurrent,
          `${serviceName} current status matches Claude summary`);
        break;
      }
    }
    assert(matched, `${serviceName} historical bars match at least one Claude provider component`);
    assert(data.uptime[serviceName] !== undefined, `${serviceName} uptime is defined`);
  }

  console.log('\n── OpenAI History Alignment ──');
  for (const serviceName of OPENAI_SERVICES) {
    const providerService = openaiHistory[serviceName];
    if (!providerService) {
      assert(data.openaiDaily[serviceName] === 'g'.repeat(days), `${serviceName} uses fallback history when provider omits a history row`);
      assert(data.uptime[serviceName] === 100, `${serviceName} uses fallback uptime when provider omits a history row`);
      const expected = liveOpenAIGroupStatus(openaiSummary.components || [], serviceName, STATUS_MAP, PRIORITY);
      assert(data.currentStatus[serviceName] === expected, `${serviceName} current status matches OpenAI summary`);
      continue;
    }
    assert(data.openaiDaily[serviceName] === providerService.statuses, `${serviceName} historical bars match OpenAI`);
    assert(data.uptime[serviceName] === providerService.uptime, `${serviceName} uptime matches OpenAI (${providerService.uptime})`);
    const expected = liveOpenAIGroupStatus(openaiSummary.components || [], serviceName, STATUS_MAP, PRIORITY);
    assert(data.currentStatus[serviceName] === expected, `${serviceName} current status matches OpenAI summary`);
  }

  console.log('\n── OpenAI Component Coverage ──');
  for (const component of openaiSummary.components || []) {
    const groups = openAIComponentGroups(component.name || '');
    // Warn only: a new upstream component must not block data refreshes.
    // Add it to OPENAI_COMPONENT_GROUPS in scripts/openai-groups.js.
    if (groups.length === 0 && !/fedramp/i.test(component.name || '')) {
      console.warn(`  WARN: OpenAI component "${component.name}" is not assigned to a tracked group`);
    }
  }

  console.log('\n── Freshness ──');
  const age = Date.now() - new Date(data.updated).getTime();
  const ageHours = (age / 3600000).toFixed(1);
  if (age > 2 * 3600000) {
    console.warn(`  WARN: Data is ${ageHours}h old (> 2h)`);
  } else {
    passed++;
    console.log(`  OK: Data is ${ageHours}h old`);
  }

  report();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
