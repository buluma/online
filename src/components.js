// Provider component names and the services they feed. Shared by the fetch
// script, the smoke test and the browser's live refresh so they cannot drift.

// null marks a component that is known but deliberately not tracked.
/** @type {Record<string, string | null>} */
export const CLAUDE_COMPONENT_MAP = {
  "claude.ai": "claude.ai",
  // Old and new names for the same component; only one is listed at a time.
  "Claude Console (platform.claude.com)": "platform.claude.com",
  "platform.claude.com (formerly console.anthropic.com)": "platform.claude.com",
  "Claude API (api.anthropic.com)": "Claude API",
  "Claude Code": "Claude Code",
  "Claude Cowork": "Claude Cowork",
  "Claude for Government": "Claude for Government",
  // Third-party hosted. "Claude API" is first-party only, matching
  // "OpenAI APIs", which excludes Azure.
  "Claude Platform on AWS": null,
  "Claude in Microsoft Foundry": null,
  "Claude Models on Google Cloud (Anthropic managed)": null,
  "Claude on Cloud Platforms": null,
};

/** @type {Record<string, string | null>} */
export const GITHUB_COMPONENT_MAP = {
  "API Requests": "GitHub API",
  "Git Operations": "Git Operations",
  Actions: "Actions",
  Copilot: "Copilot",
  Webhooks: "Webhooks",
  Issues: "Issues",
  "Pull Requests": "Pull Requests",
  Packages: "Packages",
  Pages: "Pages",
  Codespaces: "Codespaces",
  "Copilot AI Model Providers": "Copilot AI Model Providers",
};

/** @type {Record<string, string[]>} */
export const OPENAI_COMPONENT_GROUPS = {
  'OpenAI APIs': [
    'Fine-tuning', 'Embeddings', 'Images', 'Batch', 'Audio', 'Moderations',
    'Compliance API', 'Codex API', 'Responses', 'Chat Completions', 'Realtime',
    'Audit Logs', 'Ads API', 'Ads Manager', 'Decisions', 'Live',
  ],
  'ChatGPT': [
    'Login', 'Conversations', 'Voice mode', 'GPTs', 'Image Generation',
    'Deep Research', 'Agent', 'Agents', 'Connectors/Apps', 'App', 'Apps', 'ChatGPT Atlas',
    'Search', 'File uploads', 'Files', 'Shopping Research', 'Feed',
    'Sites', 'ChatGPT Work',
  ],
  'Codex': [
    'Codex Web', 'CLI', 'VS Code extension', 'Codex in ChatGPT Desktop',
    'Codex Cloud', 'Codex Github', 'Codex',
  ],
  'Sora': ['Sora', 'Video viewing', 'Video generation', 'Sora API'],
  'FedRAMP': [],
};

export function liveOpenAIGroupStatus(components, groupName, statusMap, priority) {
  const relevant = groupName === 'FedRAMP'
    ? (components || []).filter(component => /fedramp/i.test(component.name || ''))
    : (components || []).filter(component => OPENAI_COMPONENT_GROUPS[groupName]?.includes(component.name));

  let worst = 'g';
  for (const component of relevant) {
    const code = statusMap[component.status] || 'g';
    if ((priority[code] || 0) > (priority[worst] || 0)) worst = code;
  }
  return worst;
}

/**
 * Services fed by more than one of the given component names. The history and
 * current-status loops keep the last source per service, so a shared service
 * shows one arbitrary component's data.
 * @param {string[]} componentNames
 * @param {Record<string, string | null>} map
 * @returns {string[]}
 */
export function findSharedServices(componentNames, map) {
  const counts = new Map();
  for (const name of new Set(componentNames)) {
    const service = map[name];
    if (service) counts.set(service, (counts.get(service) || 0) + 1);
  }
  return [...counts].filter(([, count]) => count > 1).map(([service]) => service);
}
