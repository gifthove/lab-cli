// PROTOTYPE for probe E. Not product code.
// A tool server that runs on the host and lets an agent fast-forward one fixed branch, in two steps.
// It never writes to the project folder. The agent updates the files itself, inside the sandbox.
//
//   node pull-tool.mjs setup <project folder> <settings file>   the engineer runs this once
//   node pull-tool.mjs serve <settings file>                    sbx starts this
//
// Keep the settings file and this script outside every folder that a sandbox can write to.

import { execFile } from 'node:child_process';
import { existsSync, lstatSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { devNull, tmpdir } from 'node:os';
import { delimiter, isAbsolute, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';

const TIMEOUT = 120_000;

// The only repository settings accepted. Anything else could make Git run a program or look elsewhere.
const HARMLESS = [
  /^core\.(repositoryformatversion|filemode|bare|logallrefupdates|symlinks|ignorecase|precomposeunicode|autocrlf|eol|longpaths)$/,
  /^remote\..+\.(url|fetch|pushurl|prune|tagopt)$/,
  /^branch\..+\.(remote|merge|rebase|description|vscode-merge-base)$/,
  /^submodule\..+\.(url|active)$/,
  /^user\.(name|email)$/,
  /^(pull\.(ff|rebase)|push\.default)$/,
];
const IN_PROGRESS = [
  'MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'BISECT_LOG', 'rebase-merge', 'rebase-apply', 'sequencer', 'index.lock',
];

class Refused extends Error {}
const refuse = (message) => {
  throw new Refused(message);
};

// Runs Git without a shell. `personal` adds the engineer's own settings, which only the fetch needs.
function createGit({ git, dir, folder, protocol }) {
  const noHooks = mkdtempSync(join(tmpdir(), 'lab-pull-'));
  const fixed = [
    'core.hooksPath=' + noHooks,
    'core.fsmonitor=false',
    'maintenance.auto=false',
    'gc.auto=0',
    'submodule.recurse=false',
    'protocol.allow=never',
    `protocol.${protocol}.allow=always`,
  ].flatMap((setting) => ['-c', setting]);
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^GIT_/i.test(name)));

  // `repository: false` keeps Git from loading the repository's settings, which have to be checked first.
  const run = (args, { index, personal = false, settings = [], repository = true } = {}) =>
    new Promise((done) => {
      const env = { ...inherited, GIT_TERMINAL_PROMPT: '0', GIT_NO_REPLACE_OBJECTS: '1', GIT_OPTIONAL_LOCKS: '0', LC_ALL: 'C' };
      if (!personal) Object.assign(env, { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: devNull });
      if (index) env.GIT_INDEX_FILE = index;
      if (!repository) env.GIT_CEILING_DIRECTORIES = tmpdir();
      const where = repository ? ['--git-dir', dir, '--work-tree', folder] : [];
      const extra = settings.flatMap((setting) => ['-c', setting]);
      execFile(git, [...where, ...fixed, ...extra, ...args], { cwd: repository ? folder : noHooks, env, timeout: TIMEOUT, maxBuffer: 2 ** 26 }, (error, stdout) =>
        done({ ok: !error, code: error?.code ?? 0, stdout }));
    });
  // For commands that must work. Never passes on Git's text, which can hold the remote address.
  const must = async (args, options) => {
    const { ok, stdout } = await run(args, options);
    return ok ? stdout : refuse(`git ${args[0]} failed`);
  };
  return { run, must, close: () => rmSync(noHooks, { recursive: true, force: true }) };
}

// Refuses any setting that is not known to be harmless. Returns a function that reads one setting.
async function readSettings({ run, must }, data) {
  const file = ['config', '--file', join(data, 'config'), '--no-includes'];
  const names = (await must([...file, '--name-only', '--list', '-z'], { repository: false })).split('\0');
  const strange = names.filter(Boolean).find((name) => !HARMLESS.some((pattern) => pattern.test(name)));
  if (strange) refuse(`The repository has a setting that is not allowed: ${strange.replace(/[^\w.-]/g, '?')}`);
  return async (key) => (await run([...file, '--get-all', key], { repository: false })).stdout.trimEnd();
}

// ---- Setup, by the engineer ----

function findGit() {
  const names = process.platform === 'win32' ? ['git.exe'] : ['git'];
  for (const folder of (process.env.PATH ?? '').split(delimiter).filter(isAbsolute)) {
    for (const name of names) if (existsSync(join(folder, name))) return realpathSync(join(folder, name));
  }
  return refuse('git was not found');
}

const readPointer = (folder) => {
  const path = join(folder, '.git');
  const kind = lstatSync(path, { throwIfNoEntry: false });
  if (kind?.isDirectory()) return null;
  if (kind?.isFile()) return readFileSync(path, 'utf8');
  return refuse('The .git of the project is missing or is a link');
};

async function setup(path, settingsFile) {
  const folder = realpathSync.native(path);
  const pointer = readPointer(folder);
  const dir = pointer === null ? join(folder, '.git') : realpathSync.native(resolve(folder, pointer.replace(/^gitdir: /, '').trim()));
  const commonFile = join(dir, 'commondir');
  const data = existsSync(commonFile) ? realpathSync.native(resolve(dir, readFileSync(commonFile, 'utf8').trim())) : dir;
  const git = findGit();
  const { run, must, close } = createGit({ git, dir, folder, protocol: 'https' });
  try {
    const get = await readSettings({ run, must }, data);
    const value = async (key) => (await get(key)) || refuse(`The setting ${key} is missing`);
    const personal = async (args) => (await run(['config', ...args], { personal: true })).stdout.trim();
    const branch = (await must(['symbolic-ref', 'HEAD'])).trim();
    const name = branch.replace(/^refs\/heads\//, '');
    const remote = await value(`branch.${name}.remote`);
    const upstream = await value(`branch.${name}.merge`);
    const url = await value(`remote.${remote}.url`);
    const protocol = /^https:\/\//.test(url) ? 'https' : /^(ssh:\/\/|[^/:]+@[^/:]+:)/.test(url) ? 'ssh' : 'file';
    if (protocol === 'file' && !process.env.PROBE_ALLOW_FILE) refuse('The remote must use https or ssh');
    // Line endings and ignored files must be judged as the engineer's own Git does.
    const compare = [];
    for (const key of ['core.autocrlf', 'core.eol']) {
      const found = await personal(['--get', key]);
      if (found) compare.push(`${key}=${found}`);
    }
    const excludes = await personal(['--type=path', '--get', 'core.excludesFile']);
    if (excludes) compare.push(`core.excludesFile=${excludes}`);
    const settings = { git, folder, dir, data, pointer, branch, remote, upstream, url, protocol, compare };
    writeFileSync(settingsFile, JSON.stringify(settings, null, 2), { flag: 'wx', mode: 0o600 });
    console.log(`Ready to pull ${name}`);
  } finally {
    close();
  }
}

// ---- The two tools ----

export function createPull(fixed) {
  const { folder, dir, data, branch, remote, upstream, url } = fixed;
  const { run, must, close } = createGit(fixed);
  const tracking = `refs/remotes/${remote}/${upstream.replace(/^refs\/heads\//, '')}`;
  let started = null;

  // Uses a private index, so nothing in the project or repository changes.
  async function withIndex(commit, action) {
    const temp = mkdtempSync(join(tmpdir(), 'lab-index-'));
    try {
      const options = { index: join(temp, 'index'), settings: fixed.compare };
      await must(['read-tree', commit], options);
      await run(['update-index', '-q', '--refresh'], options);
      return await action(options);
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
  }

  const filesMatch = (commit) =>
    withIndex(commit, async (options) => {
      const changed = await run(['diff-files', '--quiet', '--no-ext-diff', '--no-textconv'], options);
      const untracked = await must(['ls-files', '--others', '--exclude-standard', '-z'], options);
      return changed.ok && untracked === '';
    });

  async function checkRepository() {
    if (readPointer(folder) !== fixed.pointer) refuse('The .git pointer of the project has changed');
    const busy = IN_PROGRESS.find((name) => existsSync(join(dir, name)));
    if (busy) refuse(`Another Git operation is in progress (${busy})`);
    const get = await readSettings({ run, must }, data);
    const name = branch.replace(/^refs\/heads\//, '');
    if ((await run(['symbolic-ref', '-q', 'HEAD'])).stdout.trim() !== branch) refuse('Another branch is checked out');
    if ((await get(`branch.${name}.remote`)) !== remote || (await get(`branch.${name}.merge`)) !== upstream) {
      refuse('The upstream of the branch has changed');
    }
    if ((await get(`remote.${remote}.url`)) !== url) refuse('The address of the remote has changed');
    return (await must(['rev-parse', '--verify', `${branch}^{commit}`])).trim();
  }

  async function start() {
    started = null;
    const old = await checkRepository();
    const fetch = ['fetch', '--quiet', '--no-tags', '--no-recurse-submodules', '--no-write-fetch-head'];
    // The address, not the name of the remote, so that settings for that remote are not used.
    const fetched = await run([...fetch, url, `+${upstream}:${tracking}`], { personal: true });
    if (!fetched.ok) refuse('Could not fetch from the remote');
    const target = (await must(['rev-parse', '--verify', `${tracking}^{commit}`])).trim();
    if (!(await run(['merge-base', '--is-ancestor', old, target])).ok) refuse('The branches have diverged. The engineer must merge them');
    if (!(await run(['diff-index', '--cached', '--quiet', branch])).ok) refuse('The project has staged changes');
    if (!(await filesMatch(old))) {
      if (old === target || !(await filesMatch(target))) refuse('The project is not clean. Commit or undo the changes first');
      started = { old, target };
      return 'The files are already updated. Call pull_finish';
    }
    if (old === target) return 'Already up to date';

    const changes = await must(['diff-tree', '-r', '-z', '--raw', '--no-renames', old, target]);
    if (/(^|\0):(160000 |\d{6} 160000)/.test(changes)) refuse('Upstream changes a submodule. The engineer must pull');
    const added = await must(['diff-tree', '-r', '-z', '--name-only', '--no-renames', '--diff-filter=A', old, target]);
    // Git would overwrite an ignored file without a warning.
    const inTheWay = added.split('\0').filter(Boolean).find((path) => lstatSync(join(folder, path), { throwIfNoEntry: false }));
    if (inTheWay) refuse('Upstream adds a file that already exists here as an ignored file');
    started = { old, target };
    return [
      `Ready to move from ${old} to ${target}. Nothing has changed yet.`,
      'Run this in the project folder, then call pull_finish:',
      `(export GIT_INDEX_FILE="$(mktemp -d)/index" && git read-tree ${old} && git update-index -q --refresh && git read-tree -m -u ${old} ${target})`,
      'To undo it before pull_finish, run it again with the two commits swapped.',
    ].join('\n');
  }

  async function finish() {
    if (!started) refuse('Call pull_start first');
    const { old, target } = started;
    const now = await checkRepository();
    if (now !== old) refuse('The branch has moved. Call pull_start again');
    if (!(await run(['diff-index', '--cached', '--quiet', branch])).ok) refuse('The project has staged changes');
    if (!(await filesMatch(target))) refuse('The files do not match the upstream commit. Nothing was changed');
    // Git moves the branch only if it still points to the old commit.
    await must(['update-ref', '-m', 'pull: fast-forward', branch, target, old]);
    started = null;
    await must(['read-tree', target]);
    return `Moved from ${old} to ${target}`;
  }

  return { tools: { pull_start: start, pull_finish: finish }, close };
}

// ---- Tool server: one JSON message for each line, answered in order ----

async function serve(settingsFile) {
  const { tools, close } = createPull(JSON.parse(readFileSync(settingsFile, 'utf8')));
  const descriptions = {
    pull_start: 'Step 1 of updating the current branch from its upstream. Returns a command to run in the project folder.',
    pull_finish: 'Step 2. Checks that the files match the upstream commit, then moves the branch.',
  };
  const list = Object.entries(descriptions).map(([name, description]) => ({
    name,
    description,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  }));
  const text = (value, isError = false) => ({ content: [{ type: 'text', text: value }], isError });

  async function call(params) {
    if (!Object.hasOwn(tools, params?.name ?? '')) return text('Refused: there is no such tool', true);
    const given = params.arguments ?? {};
    if (typeof given !== 'object' || Array.isArray(given) || Object.keys(given).length > 0) {
      return text('Refused: this tool takes no arguments', true);
    }
    try {
      return text(await tools[params.name]());
    } catch (error) {
      return text(error instanceof Refused ? `Refused: ${error.message}` : 'Refused: unexpected error', true);
    }
  }

  for await (const line of createInterface({ input: process.stdin })) {
    if (line.trim() === '') continue;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      message = null;
    }
    const send = (reply) => console.log(JSON.stringify({ jsonrpc: '2.0', id: message?.id ?? null, ...reply }));
    if (message === null || typeof message !== 'object') send({ error: { code: -32700, message: 'Not a valid message' } });
    else if (message.id === undefined) continue;
    else if (message.method === 'initialize') {
      const serverInfo = { name: 'lab-pull-prototype', version: '0.0.0' };
      send({ result: { protocolVersion: message.params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo } });
    } else if (message.method === 'ping') send({ result: {} });
    else if (message.method === 'tools/list') send({ result: { tools: list } });
    else if (message.method === 'tools/call') send({ result: await call(message.params) });
    else send({ error: { code: -32601, message: 'Method not found' } });
  }
  close();
}

const [mode, ...rest] = process.argv.slice(2);
if (mode === 'setup' && rest.length === 2) {
  await setup(...rest).catch((error) => {
    console.error(error instanceof Refused ? error.message : `Setup failed: ${error.code ?? 'unexpected error'}`);
    process.exitCode = 1;
  });
} else if (mode === 'serve' && rest.length === 1) await serve(rest[0]);
else if (mode !== undefined) process.exitCode = 2;
