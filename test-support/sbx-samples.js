// Shortened, anonymous copies of real sbx output, recorded on Windows on 2026-12-21.

export const sandboxes = [
  {
    name: 'demo',
    id: '00000000-0000-0000-0000-000000000001',
    agent: 'claude',
    status: 'running',
    mounts: ['C:\\work\\app:/c/work/app', 'C:\\state\\agent-skills:/home/agent/.claude/skills:ro'],
    workspaces: ['C:\\work\\app'],
  },
];

export function networkRule(changes) {
  return {
    id: 'default-ai-services',
    scope: 'global',
    applies_to: 'all',
    resource_type: 'network',
    decision: 'allow',
    resources: ['api.anthropic.com:443', '**.openai.com:443'],
    origin: 'local',
    status: 'active',
    provenance: { created_via: 'default' },
    actions: ['net:connect:tcp'],
    ...changes,
  };
}

// sbx's own fallback. It does not show that a preset was chosen.
export const denyByDefault = networkRule({
  id: 'default-deny-all',
  decision: 'deny',
  resources: ['**'],
  provenance: undefined,
  actions: ['net:connect:tcp', 'net:connect:udp'],
});

const allFiles = networkRule({ id: 'default-fs-read-allow-all', resource_type: 'filesystem:read', resources: ['**'] });

export const addedRule = networkRule({
  id: '00000000-0000-0000-0000-000000000002',
  scope: 'sandbox:demo',
  applies_to: 'sandbox:demo',
  resources: ['example.com'],
  origin: 'scoped',
  provenance: { created_via: 'added' },
});

export const balancedPolicy = { rules: [networkRule(), allFiles, addedRule, denyByDefault] };
// Not recorded from a real sbx: what is left when no preset rule for the network exists.
export const fallbackOnlyPolicy = { rules: [allFiles, addedRule, denyByDefault] };
