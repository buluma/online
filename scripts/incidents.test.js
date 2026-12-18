import test from 'node:test';
import assert from 'node:assert/strict';

import { collectNotices } from '../src/incidents.js';

const NOW = Date.parse('2026-12-18T12:00:00Z');
const page = url => ({ name: 'x', url });

test('lists unresolved Claude and GitHub incidents from their summaries', () => {
  const notices = collectNotices({
    claude: {
      page: page('https://status.claude.com'),
      incidents: [{ id: 'a', name: 'Elevated errors on the API', status: 'investigating', impact: 'major', shortlink: 'https://stspg.io/a', started_at: '2026-12-18T11:00:00Z' }],
      scheduled_maintenances: [],
    },
    github: {
      page: page('https://www.githubstatus.com'),
      incidents: [{ id: 'b', name: 'Actions delays', status: 'monitoring', impact: 'minor', shortlink: null, started_at: '2026-12-18T10:00:00Z' }],
      scheduled_maintenances: [],
    },
  }, NOW);

  assert.deepEqual(notices.map(n => [n.provider, n.kind, n.title, n.status, n.url]), [
    ['Claude', 'incident', 'Elevated errors on the API', 'investigating', 'https://stspg.io/a'],
    ['GitHub', 'incident', 'Actions delays', 'monitoring', 'https://www.githubstatus.com/incidents/b'],
  ]);
});

test('drops resolved incidents even if a summary still lists them', () => {
  const notices = collectNotices({
    claude: { page: page('https://status.claude.com'), incidents: [{ id: 'a', name: 'Old', status: 'resolved', impact: 'minor' }], scheduled_maintenances: [] },
  }, NOW);
  assert.deepEqual(notices, []);
});

test('lists unresolved OpenAI incidents from incidents.json, which has no shortlink', () => {
  const notices = collectNotices({
    openaiIncidents: {
      incidents: [
        { id: 'o1', name: 'Increased latency for ChatGPT', status: 'identified', impact: 'minor', created_at: '2026-12-18T09:00:00Z' },
        { id: 'o2', name: 'Fixed yesterday', status: 'resolved', impact: 'major', created_at: '2026-12-17T09:00:00Z' },
      ],
    },
  }, NOW);
  assert.deepEqual(notices.map(n => [n.provider, n.title, n.url]), [
    ['OpenAI', 'Increased latency for ChatGPT', 'https://status.openai.com'],
  ]);
});

test('includes maintenance in progress or starting within 7 days only', () => {
  const notices = collectNotices({
    github: {
      page: page('https://www.githubstatus.com'),
      incidents: [],
      scheduled_maintenances: [
        { id: 'm1', name: 'Database upgrade', status: 'in_progress', impact: 'maintenance', scheduled_for: '2026-12-18T11:00:00Z' },
        { id: 'm2', name: 'Network work', status: 'scheduled', impact: 'maintenance', scheduled_for: '2026-12-20T02:00:00Z' },
        { id: 'm3', name: 'Far future', status: 'scheduled', impact: 'maintenance', scheduled_for: '2027-01-15T02:00:00Z' },
        { id: 'm4', name: 'Done', status: 'completed', impact: 'maintenance', scheduled_for: '2026-12-17T02:00:00Z' },
      ],
    },
  }, NOW);
  assert.deepEqual(notices.map(n => [n.title, n.status, n.startsAt]), [
    ['Database upgrade', 'in progress', null],
    ['Network work', 'scheduled', '2026-12-20T02:00:00Z'],
  ]);
});

test('orders incidents before maintenance and worse impact first', () => {
  const notices = collectNotices({
    claude: {
      page: page('https://status.claude.com'),
      incidents: [
        { id: 'minor', name: 'Minor one', status: 'investigating', impact: 'minor' },
        { id: 'crit', name: 'Critical one', status: 'investigating', impact: 'critical' },
      ],
      scheduled_maintenances: [{ id: 'm', name: 'Maint', status: 'in_progress', impact: 'maintenance', scheduled_for: '2026-12-18T11:00:00Z' }],
    },
    openaiIncidents: { incidents: [{ id: 'o', name: 'Major one', status: 'investigating', impact: 'major' }] },
  }, NOW);
  assert.deepEqual(notices.map(n => n.title), ['Critical one', 'Major one', 'Minor one', 'Maint']);
});

test('tolerates missing or failed sources', () => {
  assert.deepEqual(collectNotices({ claude: null, openaiIncidents: undefined, github: {} }, NOW), []);
});

test('replaces non-http links with the provider status page', () => {
  const notices = collectNotices({
    claude: {
      page: page('https://status.claude.com'),
      incidents: [{ id: 'a', name: 'x', status: 'investigating', impact: 'minor', shortlink: 'javascript:alert(1)' }],
      scheduled_maintenances: [],
    },
  }, NOW);
  assert.equal(notices[0].url, 'https://status.claude.com');
});
