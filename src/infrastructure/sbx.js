import { failure } from '../domain/failure.js';

// Turns sbx output into lab-cli's own terms. Output that is not recognized is never guessed at:
// checks receive null or false, and sandbox operations stop with a failure.

// Finds out what evaluateChecks needs to know, apart from the Node version.
export async function inspectMachine(run) {
  const git = await run('git', ['--version']);
  const list = await sbx(run, ['ls', '--json']);
  const facts = {
    gitInstalled: git.found && git.code === 0,
    sbxInstalled: list.found,
    signedIn: null,
    networkDefault: null,
    anthropicKeyStored: null,
  };
  if (!list.found) return facts;
  return {
    ...facts,
    signedIn: Array.isArray(readJson(list)),
    networkDefault: readNetworkDefault(await sbx(run, ['policy', 'ls', '--json'])),
    // -q lists names only, so no secret value ever reaches lab-cli.
    anthropicKeyStored: readStoredKey(await sbx(run, ['secret', 'ls', '--service', 'anthropic', '-q'])),
  };
}

const UNRECOGNIZED = 'run "sbx diagnose". If it finds nothing, ask your platform team to check this sbx version';

// sbx needs a preset, and cannot ask for one here.
const CANNOT_CREATE =
  'if no network preset is chosen, run "sbx policy init deny-all"; otherwise run "sbx diagnose". Then rerun this command';

// The sandbox operations that create and run need.
export function createSandboxes(run) {
  return {
    // Returns { name, agent, folders }, or null if there is no such sandbox.
    async find(name) {
      const result = await sbx(run, ['ls', '--json']);
      if (!result.found) throw failure('sbx is not installed', 'run "lab doctor" and follow its fixes');
      const list = readJson(result);
      const recognized = Array.isArray(list) && list.every((item) => typeof item?.name === 'string');
      const found = recognized ? list.find((item) => item.name === name) : undefined;
      if (recognized && !found) return null;
      if (typeof found?.agent !== 'string' || !isTextList(found.workspaces)) {
        throw failure('Could not read the list of sandboxes', 'check that "sbx ls --json" works, and update lab-cli if it does');
      }
      return { name, agent: found.agent, folders: found.workspaces };
    },

    // Without a fixed tool set, the agent could find and attach any tool server registered with sbx.
    async create({ name, agent, folders, readOnly, context }) {
      const paths = [...folders, ...[...readOnly, ...context].map((path) => `${path}:ro`)];
      const { code } = await run('sbx', ['create', '--no-input', '--name', name, '--static-mcp', 'none', agent, ...paths]);
      if (code !== 0) throw failure(`Could not create sandbox ${name}`, CANNOT_CREATE);
    },

    // Returns { mounts, fixedTools, toolServers }: what can only be set when a sandbox is created.
    async inspect(name) {
      const found = readSandbox(readJson(await sbx(run, ['inspect', name, '--json'])), name);
      if (!found) throw failure(`Sandbox ${name} exists, but its mounts and tools could not be read`, UNRECOGNIZED);
      return found;
    },

    // Asks what sbx would do with a request, without sending it: 'allow', 'deny' or 'default-deny'.
    // The last one means that no rule matches, so approving the host later would open it.
    async decide(name, { method, url, address }) {
      const request = address ? ['network', '--sandbox', name, '--json', address] : ['http', '--sandbox', name, '--json', '--method', method, url];
      const decision = readDecision(await sbx(run, ['policy', 'check', ...request]), name);
      if (!decision) throw failure(`Sandbox ${name} exists, but its access to GitHub could not be checked`, UNRECOGNIZED);
      return decision;
    },

    async addRule(name, { decision, host, methods, path, query }) {
      const limits = Object.entries({ '--method': methods, '--path': path, '--query': query }).filter(([, value]) => value);
      const { code } = await sbx(run, ['policy', decision, 'network', '--sandbox', name, host, ...limits.flat()]);
      if (code !== 0) {
        throw failure(
          `Sandbox ${name} exists, but sbx refused the GitHub rule "${[decision, host, ...limits.flat()].join(' ')}"`,
          `look for a conflicting rule in "sbx policy ls ${name}", then rerun this command`,
        );
      }
    },

    // Hands the terminal to the agent and returns its exit code.
    // sbx adds what follows "--" to the agent's own options, but only if it starts with an option.
    async start({ name, agent, instructions }) {
      const extra = instructions ? ['--', '--append-system-prompt', instructions] : [];
      const { code } = await run('sbx', ['run', agent, '--name', name, ...extra], { interactive: true });
      if (code === null) throw failure(`The session in ${name} ended unexpectedly`, 'run "lab doctor", then try again');
      return code;
    },

    // Hosts allowed by rules that belong to this sandbox alone.
    async allowedHosts(name) {
      const rules = readRules(await sbx(run, ['policy', 'ls', name, '--json']));
      if (!rules) {
        throw failure(
          `Sandbox ${name} exists, but its network rules could not be read`,
          `check that "sbx policy ls ${name}" works, then rerun this command to finish the setup`,
        );
      }
      return rules
        .filter((rule) => rule.resource_type === 'network' && rule.applies_to === `sandbox:${name}`)
        .filter((rule) => rule.decision === 'allow' && rule.status === 'active')
        .filter((rule) => rule.actions?.includes('net:connect:tcp'))
        .flatMap((rule) => rule.resources);
    },

    async allowHost(name, host) {
      const { code } = await sbx(run, ['policy', 'allow', 'network', '--sandbox', name, host]);
      if (code !== 0) {
        throw failure(
          `Sandbox ${name} exists, but ${host} could not be allowed`,
          `look for a conflicting rule in "sbx policy ls ${name}", then rerun this command to finish the setup`,
        );
      }
    },
  };
}

// --no-input makes sbx fail instead of waiting for an answer.
function sbx(run, args) {
  return run('sbx', [...args, '--no-input']);
}

function readJson({ code, stdout }) {
  return code === 0 ? parse(stdout) : null;
}

function parse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// Returns null if any part is not recognized. Mounts added after creation have an unknown format, so they count too.
function readSandbox(box, name) {
  const mounts = box?.host_mounts;
  // sbx leaves this out when there is one folder. Its own mounts are not listed.
  const added = box?.additional_workspaces ?? [];
  const recognized =
    box?.name === name &&
    ['static', 'dynamic'].includes(box.mcp_mode) &&
    Array.isArray(box.mcp_servers) &&
    Array.isArray(box.runtime_mounts) &&
    box.runtime_mounts.length === 0 &&
    Array.isArray(mounts) &&
    mounts.every((mount) => isTextList([mount?.host_path, mount?.container_target]) && typeof mount.read_only === 'boolean') &&
    Array.isArray(added) &&
    added.every((folder) => mounts.some((mount) => mount.host_path === folder?.dir));
  if (!recognized) return null;
  return {
    mounts: mounts.map((mount) => ({
      host: mount.host_path,
      target: mount.container_target,
      readOnly: mount.read_only,
      added: added.some((folder) => folder.dir === mount.host_path),
    })),
    fixedTools: box.mcp_mode === 'static',
    toolServers: box.mcp_servers.map((server) => [server, server?.name].find((name) => typeof name === 'string') ?? '<server>'),
  };
}

// The exit code for a denied request is not documented, so only the answer counts.
function readDecision({ stdout }, name) {
  const answer = parse(stdout);
  if (answer?.context !== `sandbox:${name}`) return null;
  if (answer.allowed === true) return 'allow';
  if (answer.allowed !== false) return null;
  if (answer.deny_kind === 'implicit') return 'default-deny';
  return typeof answer.deny_kind === 'string' || typeof answer.rule === 'string' ? 'deny' : null;
}

// Returns the network and file rules, or null if the output is not recognized.
function readRules(result) {
  const rules = readJson(result)?.rules;
  return Array.isArray(rules) && rules.every((rule) => isTextList(rule?.resources)) ? rules : null;
}

function isTextList(value) {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

// Returns what happens to a host that has no rule: 'open', 'deny' or null if that is unclear. sbx does not name
// the preset, and it does not matter: Balanced, Locked Down and no preset all deny by default.
function readNetworkDefault(result) {
  const rules = readRules(result);
  if (!rules) return null;

  const machineWide = rules.filter((rule) => rule.resource_type === 'network' && rule.applies_to === 'all');
  if (machineWide.some((rule) => rule.decision === 'allow' && rule.resources.some(isEffectivelyOpen))) return 'open';

  // A denial can be limited, for example to UDP. Only one that covers TCP connections stops web traffic.
  const denials = machineWide.filter((rule) => rule.decision === 'deny' && rule.status === 'active' && rule.resources.includes('**'));
  return denials.some((rule) => isTextList(rule.actions) && rule.actions.includes('net:connect:tcp')) ? 'deny' : null;
}

// True for address ranges such as 0.0.0.0/0, and for wildcards not followed by a full domain: *.com
function isEffectivelyOpen(resource) {
  if (/\/[0-7](:|$)/.test(resource)) return true;
  if (!resource.includes('*')) return false;
  const host = resource.replace(/:[^:]*$/, '');
  const afterWildcard = host.slice(host.lastIndexOf('*') + 1).split('.').slice(1);
  return afterWildcard.length < 2;
}

function readStoredKey({ code, stdout }) {
  if (code !== 0) return null;
  const names = stdout.split('\n').map((line) => line.trim()).filter(Boolean);
  if (names.length === 0) return false;
  return names.every((name) => name === 'anthropic') ? true : null;
}
