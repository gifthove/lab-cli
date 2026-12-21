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
    networkPreset: null,
    anthropicKeyStored: null,
  };
  if (!list.found) return facts;
  return {
    ...facts,
    signedIn: Array.isArray(readJson(list)),
    networkPreset: readPreset(await sbx(run, ['policy', 'ls', '--json'])),
    // -q lists names only, so no secret value ever reaches lab-cli.
    anthropicKeyStored: readStoredKey(await sbx(run, ['secret', 'ls', '--service', 'anthropic', '-q'])),
  };
}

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

    async create({ name, agent, folders }) {
      const { code } = await run('sbx', ['create', '--no-input', '--name', name, agent, ...folders]);
      if (code !== 0) throw failure(`Could not create sandbox ${name}`, 'run "sbx diagnose", then rerun this command');
    },

    // Hands the terminal to the agent and returns its exit code.
    async start({ name, agent }) {
      const { code } = await run('sbx', ['run', agent, '--name', name], { interactive: true });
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
  if (code !== 0) return null;
  try {
    return JSON.parse(stdout);
  } catch {
    return null;
  }
}

// Returns the network and file rules, or null if the output is not recognized.
function readRules(result) {
  const rules = readJson(result)?.rules;
  return Array.isArray(rules) && rules.every((rule) => isTextList(rule?.resources)) ? rules : null;
}

function isTextList(value) {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

// sbx does not name the preset, so work it out from the machine-wide network rules. Locked Down looks
// the same as having no preset, as far as we know, so it is reported as unknown.
function readPreset(result) {
  const rules = readRules(result);
  if (!rules) return null;

  const machineWide = rules.filter((rule) => rule.resource_type === 'network' && rule.applies_to === 'all');
  const allows = machineWide.filter((rule) => rule.decision === 'allow');
  if (allows.some((rule) => rule.resources.some(isEffectivelyOpen))) return 'open';

  const deniesByDefault = machineWide.some(
    (rule) => rule.decision === 'deny' && rule.status === 'active' && rule.resources.includes('**'),
  );
  // Rules that a person added do not show that a preset was chosen.
  const addsPresetRules = allows.some((rule) => rule.status === 'active' && rule.provenance?.created_via === 'default');
  return deniesByDefault && addsPresetRules ? 'balanced' : null;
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
