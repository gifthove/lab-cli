import { evaluateChecks } from '../domain/checks.js';
import { VARIABLES } from '../domain/config.js';
import { BAD_INPUT, failure, printable } from '../domain/failure.js';
import {
  contextFolders, describeProblems, locationProblems, overlapProblems, sameAccess, sameFolders, scanProblems,
} from '../domain/folder-safety.js';
import { GITHUB_SSH_ADDRESS, layoutOf, repositoryProblems, RULES, unprotectedData } from '../domain/git-protection.js';
import { planSetup, scriptsWithWindowsEndings, SUPPORTED_AGENT } from '../domain/speckit.js';

const UNEXPECTED_SBX = 'run "sbx diagnose". If it finds nothing, ask your platform team to check this sbx version';

const READ_ONLY_ON_PURPOSE = [
  "lab-cli made the project's Git data and GitHub read-only in this sandbox on purpose.",
  'The engineer commits, switches branches, pulls and pushes on their own machine. When that is needed, say what to run there.',
  'Do not suggest ways around these blocks, such as removing sbx rules, adding a GitHub token or using a sandbox made with --clone.',
].join(' ');

// Each command returns an exit code. Everything it needs from outside is passed in.

export async function doctor({ inspectMachine, print }) {
  return (await runChecks({ inspectMachine, print })) ? 0 : 1;
}

export async function create({ args, context, settings, specKit, print, inspectMachine, files, sandboxes, platform }) {
  printOverrides(settings, ['allowedHosts', 'agent'], print);
  if (specKit && settings.agent !== SUPPORTED_AGENT) {
    throw failure(
      `lab-cli cannot set up Spec Kit for the agent ${printable(settings.agent)}`,
      `add --no-speckit to this command, or set the agent to ${SUPPORTED_AGENT}`,
      BAD_INPUT,
    );
  }
  if (!(await runChecks({ inspectMachine, print }))) return 1;

  const [name, ...paths] = args;
  const home = files.resolveHome();
  const wanted = { name, agent: settings.agent, ...safeFolders(paths, context, { files, home, platform }) };
  const existing = await sandboxes.find(name);
  let shared = [];
  if (existing) {
    stopOnConflict(existing, wanted, platform);
    shared = await confirmFolders(wanted, { sandboxes, platform, isNew: false });
  }
  const setup = specKit ? prepareSpecKit(wanted.folders[0], files, existing) : null;
  if (existing) {
    print(`Sandbox ${name} already exists`);
  } else {
    print(`Creating sandbox ${name}. The first time can take a few minutes...`);
    await sandboxes.create(wanted);
    shared = await confirmFolders(wanted, { sandboxes, platform, isNew: true });
  }
  await protectGitHub(name, sandboxes);
  print(`GitHub is read-only in ${name}. Pushes, pull requests, other API changes and SSH are blocked`);
  if (wanted.readOnly.length > 0) {
    print('Git history is read-only in the sandbox. Commit, switch branches and pull on your own machine');
  }
  for (const { host, target } of shared) print(`The agent can read ${printable(host)} at ${printable(target)}, but not change it`);
  if (wanted.readOnly.length + shared.length > 0) {
    print('NOTE  An agent that uses sudo may be able to make read-only folders writable. It would still not be able to change GitHub');
  }
  for (const folder of wanted.withoutGit) {
    print(`NOTE  ${printable(folder)} has no Git repository. If one is added later, this sandbox will not start again`);
  }

  // Rules come last, so an interrupted setup leaves the sandbox with less access, never more.
  const allowed = await sandboxes.allowedHosts(name);
  for (const host of settings.allowedHosts.filter((host) => !allowed.includes(host))) {
    await sandboxes.allowHost(name, host);
    print(`Allowed ${host} for ${name}`);
  }
  if (setup) addSpecKit(name, setup, { files, print });
  else print('Skipped Spec Kit setup');
  print(`Sandbox ${name} is ready. Start it with "lab run ${name}"`);
  print('On first run, type /login inside Claude Code to sign in with your Claude subscription');
  return 0;
}

// Does not repeat the doctor checks. Confirms the protection every time, and never changes it.
export async function run({ args: [name], settings, print, files, sandboxes, platform }) {
  printOverrides(settings, ['agent'], print);
  const existing = await sandboxes.find(name);
  if (!existing) throw failure(`There is no sandbox named ${name}`, `run "lab create ${name} <folder>" first`);
  stopOnOtherAgent(existing, settings.agent);
  const state = await sandboxes.inspect(name);
  const folders = state.mounts.filter((mount) => !mount.readOnly).map((mount) => mount.host);
  stopOnUnprotected(name, state, currentRepositories(name, folders, { files, platform }), platform);
  if ((await rulesNotInEffect(name, sandboxes)).length > 0) {
    throw failure(`Sandbox ${name} was not started, because a GitHub rule is missing`, 'run "lab create" again with the same name and folders');
  }
  await stopOnOpenSsh(name, sandboxes);
  const shared = contextFolders(state.mounts, platform);
  stopOnMissingContext(name, shared, files);
  return sandboxes.start({ ...existing, instructions: instructionsFor(existing.agent, shared, print) });
}

function stopOnMissingContext(name, shared, files) {
  const missing = shared.filter(({ host }) => !files.canOpenFolder(host)).map(({ host }) => printable(host));
  if (missing.length > 0) {
    throw failure(
      `Sandbox ${name} was not started, because these folders cannot be opened: ${missing.join(', ')}`,
      `put ${missing.join(' and ')} back, or run "lab create" with a new sandbox name`,
    );
  }
}

// Returns what to tell the agent at every start, or null. Only Claude Code has an option for this. It is guidance: sbx does the blocking.
function instructionsFor(agent, shared, print) {
  const targets = shared.map(({ target }) => printable(target)).join('; ');
  if (agent !== SUPPORTED_AGENT) {
    if (shared.length > 0) print(`NOTE  ${printable(agent)} was not told about these folders: ${targets}`);
    return null;
  }
  if (shared.length === 0) return READ_ONLY_ON_PURPOSE;
  return `${READ_ONLY_ON_PURPOSE} The engineer shared these folders with you for context. Read them when they help. You cannot change them: ${targets}`;
}

function printOverrides({ overridden }, used, print) {
  for (const name of used.filter((name) => overridden.includes(name))) {
    print(`NOTE  ${name} overridden by ${VARIABLES[name]}`);
  }
}

// Returns the real path of each project and context folder and of the Git data, or stops with every problem found.
function safeFolders(paths, contextPaths, { files, home, platform }) {
  const folders = new Set();
  const context = new Set();
  const readOnly = [];
  const withoutGit = [];
  const problems = [];
  const given = [...paths.map((path) => [path, folders]), ...contextPaths.map((path) => [path, context])];
  for (const [path, group] of given) {
    const folder = files.resolveFolder(path);
    if (folder === null) {
      problems.push({ kind: 'not-a-folder', path });
      continue;
    }
    if (group.has(folder)) continue;
    group.add(folder);
    const location = locationProblems(folder, { home, platform });
    if (location.length === 0 && files.holdsHome(folder, home)) location.push({ kind: 'home', path: folder });
    problems.push(...location);
    // Scanning a whole drive or home folder would be slow and pointless.
    if (location.length > 0) continue;
    const found = files.scanFolder(folder);
    const inside = scanProblems(found);
    // Git in a context folder needs no protection, because the agent cannot change anything there.
    if (group === folders) {
      const data = rootData(found.repositories, folder, platform);
      readOnly.push(...data);
      if (data.length === 0) withoutGit.push(folder);
      inside.push(...repositoryProblems(found.repositories, folder, platform));
    }
    problems.push(...inside.map(({ kind, path: file }) => ({ kind, path: `${folder}: ${file}` })));
  }
  problems.push(...overlapProblems([...context], [...folders], platform));
  if (problems.length > 0) {
    const { lines, fix } = describeProblems(problems);
    throw failure(['Refused. Nothing was changed:', ...lines.map((line) => `  ${line}`)].join('\n'), fix);
  }
  return { folders: [...folders], context: [...context], readOnly, withoutGit };
}

function rootData(repositories, folder, platform) {
  return repositories.filter((repository) => layoutOf(repository, folder, platform) === 'root').map(({ data }) => data);
}

// Finds the Git data again, because the agent can add or replace repositories in its folders.
function currentRepositories(name, folders, { files, platform }) {
  const readOnly = [];
  const problems = [];
  for (const folder of folders) {
    const { repositories, unreadable } = files.scanFolder(folder);
    readOnly.push(...rootData(repositories, folder, platform));
    const inside = [...unreadable.map((path) => ({ kind: 'unreadable', path })), ...repositoryProblems(repositories, folder, platform)];
    problems.push(...inside.map(({ kind, path }) => ({ kind, path: `${folder}: ${path}` })));
  }
  if (problems.length > 0) {
    const { lines, fix } = describeProblems(problems);
    throw failure(
      [
        `Sandbox ${name} was not started. Do not run Git in these places on your machine until you have checked them,`,
        'because settings that the agent wrote can start programs:',
        ...lines.map((line) => `  ${line}`),
      ].join('\n'),
      fix,
    );
  }
  return readOnly;
}

// Confirms what the agent can read and change. Returns the context folders as sbx reports them.
async function confirmFolders(wanted, { sandboxes, platform, isNew }) {
  const { name } = wanted;
  const state = await sandboxes.inspect(name);
  stopOnUnprotected(name, state, wanted.readOnly, platform, { isNew });
  if (sameAccess(state.mounts, wanted, platform)) return contextFolders(state.mounts, platform);
  if (isNew) {
    throw failure(`Sandbox ${name} exists, but sbx did not share its folders as requested. Do not use it`, UNEXPECTED_SBX);
  }
  throw failure(
    `Sandbox ${name} already exists, but its agent can read or change other folders than you gave. Nothing was changed`,
    'use another sandbox name, or give exactly the same folders',
  );
}

// Stops if something that is fixed when a sandbox is created is missing. lab-cli never deletes a sandbox.
function stopOnUnprotected(name, { mounts, fixedTools, toolServers }, readOnly, platform, { isNew = false } = {}) {
  const missing = unprotectedData(readOnly, mounts, platform).map((data) => `${printable(data)} can be changed from the sandbox`);
  if (!fixedTools) missing.push('the agent can attach tool servers, which could change GitHub');
  if (missing.length > 0) {
    const lines = missing.map((reason) => `  ${reason}`);
    if (isNew) {
      throw failure(
        [`Sandbox ${name} exists, but sbx did not protect it as requested. Do not use it:`, ...lines].join('\n'),
        UNEXPECTED_SBX,
      );
    }
    throw failure(
      [`Sandbox ${name} exists, but it cannot be protected. Nothing was changed:`, ...lines].join('\n'),
      'copy any files you need out with "sbx cp", then run "lab create" with a new sandbox name',
    );
  }
  if (toolServers.length > 0) {
    const names = toolServers.map(printable);
    throw failure(
      `Sandbox ${name} exists, but these tool servers are attached to it and could change GitHub: ${names.join(', ')}`,
      `run ${names.map((server) => `"sbx mcp unload ${server} --sandbox ${name}"`).join(' and ')}, then rerun this command`,
    );
  }
}

// Adds the rules that are not in effect, then confirms all of them.
async function protectGitHub(name, sandboxes) {
  const missing = await rulesNotInEffect(name, sandboxes);
  for (const rule of missing) await sandboxes.addRule(name, rule);
  if (missing.length > 0 && (await rulesNotInEffect(name, sandboxes)).length > 0) {
    throw failure(
      `Sandbox ${name} exists, but its GitHub rules have no effect. Do not use it`,
      `look for a conflicting rule in "sbx policy ls ${name}", then rerun this command`,
    );
  }
  await stopOnOpenSsh(name, sandboxes);
}

async function stopOnOpenSsh(name, sandboxes) {
  if ((await sandboxes.decide(name, { address: GITHUB_SSH_ADDRESS })) === 'allow') {
    throw failure(
      `Sandbox ${name} exists, but a rule lets it reach GitHub's addresses over SSH`,
      `find the rule that allows port 22 in "sbx policy ls ${name}" and remove it, then rerun this command`,
    );
  }
}

async function rulesNotInEffect(name, sandboxes) {
  const inEffect = await Promise.all(
    RULES.map(async ({ decision, requests }) => {
      const decisions = await Promise.all(requests.map((request) => sandboxes.decide(name, request)));
      return decisions.every((actual) => actual === decision);
    }),
  );
  return RULES.filter((_, index) => !inEffect[index]);
}

// Works out what to add to the project, without changing it.
function prepareSpecKit(folder, files, sandbox) {
  const provided = files.loadSpecKit();
  const state = files.readSetup(folder, [...provided.keys()]);
  const plan = planSetup(provided, state);
  if (plan.blocked.length > 0) {
    throw failure(
      [
        ...(sandbox ? [`Sandbox ${sandbox.name} exists, but its Spec Kit setup cannot continue.`] : []),
        `Cannot set up Spec Kit in ${printable(folder)}. Nothing was changed. These paths cannot be read,`,
        'lead outside the project, or mix up a file and a folder:',
        ...plan.blocked.map((path) => `  ${path}`),
      ].join('\n'),
      'correct those paths, or add --no-speckit to this command',
    );
  }
  const { existing, notRunnable } = state;
  return { folder, provided, plan, notRunnable, windowsEndings: scriptsWithWindowsEndings(existing) };
}

function addSpecKit(name, { folder, provided, plan, notRunnable, windowsEndings }, { files, print }) {
  const { version, otherVersion, missing, kept } = plan;
  const place = printable(folder);
  if (windowsEndings.length > 0) {
    print(`WARN  Windows line endings stop these Spec Kit scripts working in the sandbox: ${windowsEndings.join(', ')}`);
    print('      Fix: convert them to LF line endings, and add "*.sh text eol=lf" to .gitattributes so that Git keeps them');
  }
  if (notRunnable.length > 0) {
    print(`WARN  These Spec Kit scripts do not have permission to run: ${notRunnable.join(', ')}`);
    print('      Fix: run "chmod +x .specify/scripts/bash/*.sh" in the project, then commit the change so that others get it');
  }
  if (otherVersion !== null) {
    const found = otherVersion === 'unknown' ? '(unknown version)' : printable(otherVersion);
    print(`Left Spec Kit ${found} in ${place} unchanged. lab-cli provides ${version}`);
    return;
  }
  files.removeLeftovers(folder, [...provided.keys()]);
  for (const path of missing) {
    try {
      files.addFile(folder, path, provided.get(path));
    } catch {
      throw failure(
        `Sandbox ${name} exists, but Spec Kit setup stopped because ${path} could not be added`,
        `check that you can write to ${place} and that the disk is not full, then rerun the same command`,
      );
    }
    print(`Added ${path}`);
  }
  for (const path of kept) print(`Kept your own ${path}`);
  print(`Spec Kit ${version} is ${missing.length > 0 ? 'set up' : 'already complete'} in ${place}`);
}

function stopOnConflict(existing, wanted, platform) {
  if (!sameFolders(existing.folders, [...wanted.folders, ...wanted.context], platform)) {
    throw failure(
      `Sandbox ${existing.name} already exists with other folders: ${printable(existing.folders.join(', '))}`,
      'use another sandbox name, or give exactly those folders, with --read for the ones it can only read',
    );
  }
  stopOnOtherAgent(existing, wanted.agent);
}

function stopOnOtherAgent({ name, agent }, wantedAgent) {
  if (agent !== wantedAgent) {
    const actual = printable(agent);
    throw failure(`Sandbox ${name} exists with another agent: ${actual}`, `use another sandbox, or set the agent to ${actual}`);
  }
}

// Prints every result and returns true if all checks passed.
async function runChecks({ inspectMachine, print }) {
  const { ok, checks, advisories } = evaluateChecks(await inspectMachine());
  for (const check of checks) {
    print(`${check.ok ? 'OK  ' : 'FAIL'}  ${check.name}`);
    if (!check.ok) print(`      Fix: ${check.fix}`);
  }
  for (const advisory of advisories) {
    print(`WARN  ${advisory.message}`);
    print(`      Fix: ${advisory.fix}`);
  }
  return ok;
}
