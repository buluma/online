import { OPENAI_COMPONENT_GROUPS, liveOpenAIGroupStatus } from '../src/components.js';

export { OPENAI_COMPONENT_GROUPS, liveOpenAIGroupStatus };

export const OPENAI_SERVICES = ['OpenAI APIs', 'ChatGPT', 'Codex', 'Sora', 'FedRAMP'];
export const TRACKED_OPENAI_COMPONENT_NAMES = Object.values(OPENAI_COMPONENT_GROUPS).flat();

// Fallback for entries whose components match no known group. Patterns are
// deliberately specific: bare "responses" or "images" would misfile support
// delays as API incidents and image generation as API.
const OPENAI_TITLE_GROUP_RULES = [
  { group: 'OpenAI APIs', pattern: /\b(api|endpoint|realtime|embeddings?|fine[- ]tuning|batch|audio|moderations?|compliance|completions?|audit logs)\b|\/v\d\/responses\b|responses api|images api/i },
  { group: 'ChatGPT', pattern: /\b(chatgpt|conversations?|gpts|voice|deep research|agent|connectors?|apps|atlas|dictation|workspace|sso|login|web|search|files?|uploads?|shopping|artifact)\b/i },
  { group: 'Codex', pattern: /\b(codex|cli|vs code|vscode|extension)\b/i },
  { group: 'Sora', pattern: /\b(sora|video viewing|video generation|video)\b/i },
  { group: 'FedRAMP', pattern: /\bfedramp\b/i },
];

export function openAIComponentGroups(name) {
  const groups = [];
  for (const [groupName, components] of Object.entries(OPENAI_COMPONENT_GROUPS)) {
    if (components.includes(name)) groups.push(groupName);
  }
  if (/fedramp/i.test(name || '')) groups.push('FedRAMP');
  return groups;
}

export function inferOpenAIIncidentGroups(incident) {
  const groups = new Set();

  for (const component of incident.components || []) {
    for (const groupName of openAIComponentGroups(component.name || '')) {
      groups.add(groupName);
    }
  }
  if (groups.size > 0) return groups;

  const text = [
    incident.name || '',
    ...(incident.components || []).map(component => component.name || ''),
  ].join(' ');

  for (const rule of OPENAI_TITLE_GROUP_RULES) {
    if (rule.pattern.test(text)) groups.add(rule.group);
  }

  return groups;
}
