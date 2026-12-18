import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CLAUDE_COMPONENT_MAP,
  GITHUB_COMPONENT_MAP,
  findSharedServices,
  liveOpenAIGroupStatus,
} from '../src/components.js';

const STATUS_MAP = { operational: 'g', degraded_performance: 'y', partial_outage: 'o', major_outage: 'r', under_maintenance: 'b' };
const PRIORITY = { g: 0, b: 1, y: 2, o: 3, r: 4 };

// Components listed by status.claude.com and githubstatus.com on 2026-12-18.
const LIVE_CLAUDE_COMPONENTS = [
  'claude.ai',
  'Claude Platform on AWS',
  'Claude Console (platform.claude.com)',
  'Claude in Microsoft Foundry',
  'Claude API (api.anthropic.com)',
  'Claude Models on Google Cloud (Anthropic managed)',
  'Claude Code',
  'Claude Cowork',
  'Claude for Government',
  'Claude on Cloud Platforms',
];
const LIVE_GITHUB_COMPONENTS = [
  'Git Operations', 'Webhooks', 'API Requests', 'Issues', 'Pull Requests',
  'Actions', 'Packages', 'Pages', 'Copilot', 'Codespaces', 'Copilot AI Model Providers',
];

test('every live Claude component is mapped or deliberately untracked', () => {
  for (const name of LIVE_CLAUDE_COMPONENTS) {
    assert.ok(name in CLAUDE_COMPONENT_MAP, `${name} is in CLAUDE_COMPONENT_MAP`);
  }
});

// The history and current-status loops keep the last source per service, so a
// shared service silently shows one arbitrary component's data.
test('no two live Claude components feed the same service', () => {
  assert.deepEqual(findSharedServices(LIVE_CLAUDE_COMPONENTS, CLAUDE_COMPONENT_MAP), []);
});

test('Claude API comes from api.anthropic.com only', () => {
  const sources = Object.entries(CLAUDE_COMPONENT_MAP)
    .filter(([, service]) => service === 'Claude API')
    .map(([name]) => name);
  assert.deepEqual(sources, ['Claude API (api.anthropic.com)']);
});

test('no two live GitHub components feed the same service', () => {
  assert.deepEqual(findSharedServices(LIVE_GITHUB_COMPONENTS, GITHUB_COMPONENT_MAP), []);
});

test('findSharedServices reports a service fed by two present components', () => {
  const names = ['Claude Console (platform.claude.com)', 'platform.claude.com (formerly console.anthropic.com)', 'claude.ai'];
  assert.deepEqual(findSharedServices(names, CLAUDE_COMPONENT_MAP), ['platform.claude.com']);
});

test('findSharedServices ignores unmapped and untracked components', () => {
  const names = ['Claude Platform on AWS', 'Claude on Cloud Platforms', 'Something new'];
  assert.deepEqual(findSharedServices(names, CLAUDE_COMPONENT_MAP), []);
});

test('a Codex outage on its only live component marks Codex down', () => {
  const components = [
    { name: 'Codex in ChatGPT Desktop', status: 'major_outage' },
    { name: 'Chat Completions', status: 'operational' },
  ];
  assert.equal(liveOpenAIGroupStatus(components, 'Codex', STATUS_MAP, PRIORITY), 'r');
});
