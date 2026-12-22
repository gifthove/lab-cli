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

// sbx's own fallback. It is there with every preset, and does not show which one was chosen.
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
// Not recorded from a real sbx: what Locked Down, or no preset, is expected to leave.
export const fallbackOnlyPolicy = { rules: [allFiles, addedRule, denyByDefault] };

// From "sbx inspect demo --json" (sbx v0.57.0), without the fields that lab-cli does not read.
export const inspected = {
  name: 'demo',
  agent: 'claude',
  network_policy: { scope: 'global' },
  mcp_gateway: true,
  mcp_mode: 'dynamic',
  mcp_servers: [],
  runtime_mounts: [],
  host_mounts: [
    { container_target: '/c/work/app', host_path: 'C:\\work\\app', read_only: false },
    { container_target: '/home/agent/.claude/skills', host_path: 'C:\\state\\agent-skills', read_only: true },
  ],
};
// Recorded from a sandbox that lab-cli created with --static-mcp none.
export const FIXED_TOOLS = 'static';

// From "sbx policy check http --sandbox demo --json --method POST https://api.github.com/graphql".
export const allowedAnswer = {
  action: 'net:connect:tcp',
  allowed: true,
  context: 'sandbox:demo',
  governance: { active: false },
  method: 'POST',
  resource_type: 'net:domain',
  resource_value: 'api.github.com:443',
  rule: 'default-code-and-containers',
  target: 'https://api.github.com:443/graphql',
  type: 'http',
};
// From "sbx policy check network --sandbox demo --json github.com:22".
export const defaultDenial = {
  action: 'net:connect:tcp',
  allowed: false,
  context: 'sandbox:demo',
  deny_kind: 'implicit',
  governance: { active: false },
  reason: 'No matching allow rule (default deny)',
  resource_type: 'net:domain',
  resource_value: 'github.com:22',
  target: 'github.com:22',
  type: 'network',
};
// From the same command, after lab-cli added its rules.
export const ruleDenial = {
  ...defaultDenial,
  deny_kind: 'explicit',
  origin: 'local',
  reason: 'Denied by local rule',
  rule: 'local:00000000-0000-0000-0000-000000000003',
};

// From "sbx inspect" on Windows, for a sandbox that lab-cli created from a folder with a repository.
// The same output also has this field. It is absent when the sandbox has one folder.
export const additionalWorkspaces = [{ dir: 'C:\\work\\app\\.git', read_only: true }];
export const protectedMounts = [
  { container_target: '/c/work/app', host_path: 'C:\\work\\app', read_only: false },
  { container_target: '/c/work/app/.git', host_path: 'C:\\work\\app\\.git', read_only: true },
  { container_target: '/home/agent/.claude/skills', host_path: 'C:\\state\\agent-skills', read_only: true },
];
