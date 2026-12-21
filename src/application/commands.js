import { evaluateChecks } from '../domain/checks.js';
import { VARIABLES } from '../domain/config.js';
import { BAD_INPUT, failure, printable } from '../domain/failure.js';
import { describeProblems, locationProblems, sameFolders, scanProblems } from '../domain/folder-safety.js';
import { planSetup, scriptsWithWindowsEndings, SUPPORTED_AGENT } from '../domain/speckit.js';

// Each command returns an exit code. Everything it needs from outside is passed in.

export async function doctor({ inspectMachine, print }) {
  return (await runChecks({ inspectMachine, print })) ? 0 : 1;
}

export async function create({ args, settings, specKit, print, inspectMachine, files, sandboxes, platform }) {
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
  const wanted = { name, agent: settings.agent, folders: safeFolders(paths, { files, home, platform }) };
  const existing = await sandboxes.find(name);
  if (existing) stopOnConflict(existing, wanted, platform);
  const setup = specKit ? prepareSpecKit(wanted.folders[0], files, existing) : null;
  if (existing) {
    print(`Sandbox ${name} already exists`);
  } else {
    print(`Creating sandbox ${name}. The first time can take a few minutes...`);
    await sandboxes.create(wanted);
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

// Does not repeat the checks that create made.
export async function run({ args: [name], settings, print, sandboxes }) {
  printOverrides(settings, ['agent'], print);
  const existing = await sandboxes.find(name);
  if (!existing) throw failure(`There is no sandbox named ${name}`, `run "lab create ${name} <folder>" first`);
  stopOnOtherAgent(existing, settings.agent);
  return sandboxes.start(existing);
}

function printOverrides({ overridden }, used, print) {
  for (const name of used.filter((name) => overridden.includes(name))) {
    print(`NOTE  ${name} overridden by ${VARIABLES[name]}`);
  }
}

// Returns the real path of each folder, or stops with every problem found in any of them.
function safeFolders(paths, { files, home, platform }) {
  const folders = new Set();
  const problems = [];
  for (const path of paths) {
    const folder = files.resolveFolder(path);
    if (folder === null) {
      problems.push({ kind: 'not-a-folder', path });
      continue;
    }
    if (folders.has(folder)) continue;
    folders.add(folder);
    const location = locationProblems(folder, { home, platform });
    if (location.length === 0 && files.holdsHome(folder, home)) location.push({ kind: 'home', path: folder });
    problems.push(...location);
    // Scanning a whole drive or home folder would be slow and pointless.
    if (location.length > 0) continue;
    const inside = scanProblems(files.scanFolder(folder));
    problems.push(...inside.map(({ kind, path: file }) => ({ kind, path: `${folder}: ${file}` })));
  }
  if (problems.length > 0) {
    const { lines, fix } = describeProblems(problems);
    throw failure(['Refused. Nothing was changed:', ...lines.map((line) => `  ${line}`)].join('\n'), fix);
  }
  return [...folders];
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
  if (!sameFolders(existing.folders, wanted.folders, platform)) {
    throw failure(
      `Sandbox ${existing.name} already exists with other folders: ${printable(existing.folders.join(', '))}`,
      'use another sandbox name, or give exactly those folders',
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
