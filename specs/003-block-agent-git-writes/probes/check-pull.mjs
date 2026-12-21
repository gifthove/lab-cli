// Tests the pull prototype for probe E, with repositories in a temporary folder. Never contacts GitHub.
//   node check-pull.mjs                          every test, about half a minute
//   node check-pull.mjs --only|--except <text>   part of them, by name
// Here the "sandbox step" runs on this machine. probes.md repeats the main cases with a real sandbox.

import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, renameSync, rmSync,
  symlinkSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const TOOL = fileURLToPath(new URL('pull-tool.mjs', import.meta.url));
const base = mkdtempSync(join(tmpdir(), 'lab-probe-e-'));
const slash = (path) => path.replaceAll('\\', '/');
const identity = { GIT_AUTHOR_NAME: 'p', GIT_AUTHOR_EMAIL: 'p@example.com', GIT_COMMITTER_NAME: 'p', GIT_COMMITTER_EMAIL: 'p@example.com' };
let count = 0;

function make({ worktree = false } = {}) {
  const root = join(base, String(count++));
  const home = join(root, 'home');
  mkdirSync(home, { recursive: true });
  const env = { ...process.env, ...identity, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: home, PROBE_ALLOW_FILE: '1', GIT_CONFIG_NOSYSTEM: '1' };
  // Keeps what an ended tool leaves behind inside the folder that this test removes.
  Object.assign(env, { TMPDIR: root, TEMP: root, TMP: root });
  const git = (folder, ...args) =>
    execFileSync('git', ['-C', join(root, folder), ...args], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const write = (path, text) => {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  git('.', 'init', '-q', '--bare', '-b', 'main', 'up.git');
  git('.', 'init', '-q', '-b', 'main', 'other');
  git('other', 'remote', 'add', 'origin', slash(join(root, 'up.git')));
  write('other/d/f', '1\n');
  write('other/g', '1\n');
  write('other/h.x', '1\n');
  write('other/.gitattributes', '*.x filter=decoy\n');
  write('other/.gitignore', 'ignored*\n');
  git('other', 'add', '.');
  git('other', 'commit', '-qm', '1');
  git('other', 'push', '-q', '-u', 'origin', 'main');
  git('.', 'clone', '-q', slash(join(root, 'up.git')), 'main');
  let project = 'main';
  if (worktree) {
    git('main', 'switch', '-q', '--detach');
    git('main', 'worktree', 'add', '-q', '../tree', 'main');
    write('tree/.git', 'gitdir: ../main/.git/worktrees/tree\n');
    project = 'tree';
  }
  const advance = (path = 'd/f', text = '2\n') => {
    write(`other/${path}`, text);
    git('other', 'add', '-f', path);
    git('other', 'commit', '-qm', 'more');
    git('other', 'push', '-q');
    return git('other', 'rev-parse', 'HEAD');
  };
  const dir = worktree ? join(root, 'main', '.git', 'worktrees', 'tree') : join(root, 'main', '.git');
  return { root, env, git, write, advance, project, folder: join(root, project), dir, data: join(root, 'main', '.git'), settings: join(root, 'settings.json') };
}

const setup = (t) => execFileSync(process.execPath, [TOOL, 'setup', t.folder, t.settings], { env: t.env, stdio: ['ignore', 'pipe', 'pipe'] });

function connect(t) {
  const child = spawn(process.execPath, [TOOL, 'serve', t.settings], { env: t.env, stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const raw = async (line) => {
    child.stdin.write(`${line}\n`);
    const { value } = await lines.next();
    return JSON.parse(value);
  };
  const call = async (name, args) => {
    // Only programs started by the tool count, not those started by the commands of this test.
    const log = join(t.root, 'RAN');
    rmSync(log, { force: true });
    const { result } = await raw(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }));
    if (existsSync(log)) throw new Error(`the tool ran ${readFileSync(log, 'utf8').trim()}`);
    return result.content[0].text;
  };
  return { raw, call, child, close: () => child.stdin.end() };
}

// What the agent runs between the two calls.
function sandboxStep(t, from, to) {
  const index = join(mkdtempSync(join(t.root, 'index-')), 'index');
  const options = { cwd: t.folder, env: { ...t.env, GIT_INDEX_FILE: index }, stdio: 'ignore' };
  execFileSync('git', ['read-tree', from], options);
  try {
    execFileSync('git', ['update-index', '-q', '--refresh'], options);
  } catch {
    // Fails if a file was edited. The next command then refuses.
  }
  execFileSync('git', ['read-tree', '-m', '-u', from, to], options);
}

function snapshot(folder, skip = '.git') {
  const hash = createHash('sha256');
  const visit = (path) => {
    for (const name of readdirSync(path).sort()) {
      if (path === folder && name === skip) continue;
      const full = join(path, name);
      const info = lstatSync(full);
      hash.update(`${full}\0${info.mode}\0`);
      if (info.isDirectory()) visit(full);
      else hash.update(info.isSymbolicLink() ? readlinkSync(full) : readFileSync(full));
    }
  };
  visit(folder);
  return hash.digest('hex');
}

const check = (condition, message) => {
  if (!condition) throw new Error(message);
};

// Prepares a project, changes something, and expects a refusal that leaves everything as it was.
const refusal = (expected, change, { late = false, worktree = false } = {}) => async () => {
  const t = make({ worktree });
  setup(t);
  const target = t.advance();
  const old = t.git(t.project, 'rev-parse', 'HEAD');
  const tool = connect(t);
  if (late) {
    check((await tool.call('pull_start')).startsWith('Ready'), 'pull_start did not start');
    sandboxStep(t, old, target);
  }
  await change(t);
  const branches = () => readFileSync(join(t.data, 'refs', 'heads', 'main'), 'utf8');
  const before = [snapshot(t.folder), branches()].join();
  const answer = await tool.call(late ? 'pull_finish' : 'pull_start');
  tool.close();
  check(answer.startsWith('Refused') && answer.includes(expected), `expected a refusal with "${expected}", got: ${answer}`);
  check([snapshot(t.folder), branches()].join() === before, 'something changed');
};

const pull = ({ worktree = false, prepare = () => {}, readOnly = false } = {}) => async () => {
  const t = make({ worktree });
  await prepare(t);
  setup(t);
  const target = t.advance();
  t.advance('new/file', 'new\n');
  const last = t.git('other', 'rev-parse', 'HEAD');
  const old = t.git(t.project, 'rev-parse', 'HEAD');
  const commits = () => Number(t.git(t.project, 'rev-list', '--count', 'HEAD'));
  const before = commits();
  const tool = connect(t);
  const project = snapshot(t.folder);
  const answer = await tool.call('pull_start');
  check(answer.startsWith('Ready') && answer.includes(last), answer);
  check(snapshot(t.folder) === project, 'pull_start changed the project');
  sandboxStep(t, old, last);
  const updated = snapshot(t.folder);
  const done = await tool.call('pull_finish');
  check(done.startsWith('Moved'), done);
  check(snapshot(t.folder) === updated, 'pull_finish changed the project');
  check(t.git(t.project, 'rev-parse', 'HEAD') === last && target !== last, 'wrong commit');
  check(commits() === before + 2, 'wrong number of commits');
  check(t.git(t.project, 'status', '--porcelain') === '', 'not clean afterwards');
  check((await tool.call('pull_start')) === 'Already up to date', 'a second pull did not say up to date');
  tool.close();
};

const decoy = (t, name) => {
  const path = join(t.root, `${name}.sh`);
  writeFileSync(path, `#!/bin/sh\necho ${name} >> "${slash(join(t.root, 'RAN'))}"\nexit 1\n`);
  chmodSync(path, 0o755);
  return slash(path);
};
const HOOKS = ['post-merge', 'post-checkout', 'post-index-change', 'reference-transaction', 'pre-auto-gc', 'post-rewrite', 'pre-merge-commit', 'fsmonitor-watchman'];
const plantHooks = (t) => {
  for (const name of HOOKS) {
    const path = join(t.data, 'hooks', name);
    mkdirSync(join(t.data, 'hooks'), { recursive: true });
    writeFileSync(path, readFileSync(decoy(t, `hook-${name}`)));
    chmodSync(path, 0o755);
  }
};
const SETTINGS = [
  'core.hooksPath', 'core.fsmonitor', 'core.sshCommand', 'core.gitProxy', 'core.worktree', 'core.attributesFile', 'core.alternateRefsCommand',
  'core.editor', 'core.pager', 'credential.helper', 'credential.https://github.com.helper', 'filter.decoy.smudge', 'filter.decoy.clean',
  'filter.decoy.process', 'diff.external', 'diff.decoy.textconv', 'diff.decoy.command', 'merge.decoy.driver', 'remote.origin.uploadpack',
  'remote.origin.vcs', 'remote.origin.proxy', 'url.ext::decoy.insteadOf', 'include.path', 'includeIf.gitdir:/.path', 'http.proxy',
  'http.sslVerify', 'protocol.ext.allow', 'gpg.program', 'alias.fetch', 'extensions.worktreeConfig', 'extensions.partialClone', 'unknown.key',
];

async function swapping() {
  const t = make();
  for (let i = 0; i < 40; i++) t.write(`other/d/many${i}`, '1\n');
  t.git('other', 'add', '.');
  t.git('other', 'commit', '-qm', 'many');
  t.git('other', 'push', '-q');
  t.git('main', 'pull', '-q');
  setup(t);
  const outside = join(t.root, 'outside');
  mkdirSync(outside);
  writeFileSync(join(outside, 'kept'), 'kept');
  const swapper = spawn(process.execPath, ['-e', `
    const { renameSync, symlinkSync, unlinkSync } = require('fs');
    const [p, q, o] = process.argv.slice(1);
    let n = 0;
    process.on('SIGTERM', () => { try { unlinkSync(p); } catch {} try { renameSync(q, p); } catch {} console.log(n); process.exit(); });
    const step = () => { for (let i = 0; i < 50; i++) { try { renameSync(p, q); symlinkSync(o, p, 'junction'); unlinkSync(p); renameSync(q, p); n++; } catch {} } setTimeout(step, Math.random() * 40); };
    step();`, join(t.folder, 'd'), join(t.folder, '.d'), outside], { stdio: ['ignore', 'pipe', 'inherit'] });
  const tool = connect(t);
  const heads = new Set([t.git('main', 'rev-parse', 'HEAD')]);
  const end = Date.now() + 12_000;
  let calls = 0;
  let ready = 0;
  while (Date.now() < end) {
    if (calls % 6 === 0) heads.add(t.advance('d/f', `${calls}\n`));
    if ((await tool.call('pull_start')).startsWith('Ready')) ready++;
    await tool.call('pull_finish');
    calls += 2;
  }
  tool.close();
  const swaps = await new Promise((done) => {
    let text = '';
    swapper.stdout.on('data', (part) => (text += part));
    swapper.on('close', () => done(Number(text)));
    swapper.kill();
  });
  check(readdirSync(outside).join() === 'kept' && readFileSync(join(outside, 'kept'), 'utf8') === 'kept', 'a file outside the project changed');
  check(heads.has(t.git('main', 'rev-parse', 'HEAD')), 'the branch is at an unknown commit');
  // Windows cannot stop a process gently, so there is no count there.
  if (process.platform !== 'win32') check(swaps > 100, `only ${swaps} swaps, so this proves nothing`);
  check(ready > 0, 'pull_start never got past its checks, so this proves little');
  return `${calls} calls, ${ready} past the checks, ${process.platform === 'win32' ? 'unknown number of' : swaps} swaps`;
}

// Ends the tool at different moments. The branch must be at the old or the new commit, and a new start must recover.
async function interrupted() {
  let moved = 0;
  const runs = 12;
  for (let i = 0; i < runs; i++) {
    const t = make();
    setup(t);
    const target = t.advance();
    const old = t.git('main', 'rev-parse', 'HEAD');
    let tool = connect(t);
    await tool.call('pull_start');
    sandboxStep(t, old, target);
    const ended = new Promise((done) => tool.child.on('close', done));
    tool.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'pull_finish' } })}\n`);
    await new Promise((done) => setTimeout(done, i * 12));
    tool.child.kill('SIGKILL');
    await ended;
    await new Promise((done) => setTimeout(done, 100));
    const head = t.git('main', 'rev-parse', 'HEAD');
    check([old, target].includes(head), 'the branch is at another commit');
    tool = connect(t);
    const answer = await tool.call('pull_start');
    if (head === target) moved++;
    else {
      check(answer.includes('Call pull_finish'), `did not offer to continue: ${answer}`);
      check((await tool.call('pull_finish')).startsWith('Moved'), 'could not finish');
    }
    tool.close();
  }
  return `${runs} times, ${moved} after the branch had moved`;
}

const tests = {
  'fast-forward': pull(),
  'fast-forward in a linked worktree': pull({ worktree: true }),
  'planted hooks do not run': pull({ prepare: plantHooks }),
  'filters in personal settings do not run': pull({
    prepare: (t) => {
      for (const kind of ['clean', 'smudge']) t.git('main', 'config', '--global', `filter.decoy.${kind}`, decoy(t, `filter-${kind}`));
      t.git('main', 'config', '--global', 'core.fsmonitor', decoy(t, 'personal-fsmonitor'));
    },
  }),
  'diverged': refusal('diverged', (t) => t.git('main', 'commit', '-q', '--allow-empty', '-m', 'local')),
  'edited file': refusal('not clean', (t) => t.write('main/g', 'mine\n')),
  'untracked file': refusal('not clean', (t) => t.write('main/mine', 'mine\n')),
  'staged file': refusal('staged', (t) => { t.write('main/g', 'mine\n'); t.git('main', 'add', 'g'); }),
  'ignored file in the way': refusal('ignored file', (t) => { t.advance('ignored-one', 'up\n'); t.write('main/ignored-one', 'mine\n'); }),
  'another branch': refusal('Another branch', (t) => t.git('main', 'switch', '-qc', 'else')),
  'another upstream': refusal('upstream', (t) => t.git('main', 'config', 'branch.main.merge', 'refs/heads/else')),
  'another remote address': refusal('address', (t) => t.git('main', 'config', 'remote.origin.url', slash(join(t.root, 'other')))),
  'merge in progress': refusal('in progress', (t) => writeFileSync(join(t.dir, 'MERGE_HEAD'), '')),
  'rebase in progress': refusal('in progress', (t) => mkdirSync(join(t.dir, 'rebase-merge'))),
  'locked by another command': refusal('in progress', (t) => writeFileSync(join(t.dir, 'index.lock'), '')),
  'pointer replaced by a file': refusal('pointer', (t) => t.write('tree/.git', 'gitdir: ../shadow\n'), { worktree: true }),
  'pointer replaced by a repository': refusal('pointer', (t) => { unlinkSync(join(t.folder, '.git')); t.git('.', 'init', '-q', 'tree'); }, { worktree: true }),
  'late edit': refusal('do not match', (t) => t.write('main/g', 'late\n'), { late: true }),
  'late new file': refusal('do not match', (t) => t.write('main/late', 'late\n'), { late: true }),
  'late commit': refusal('has moved', (t) => t.git('main', 'commit', '-q', '--allow-empty', '-m', 'local'), { late: true }),
  'finish without the sandbox step': async () => {
    const t = make();
    setup(t);
    t.advance();
    const old = t.git('main', 'rev-parse', 'HEAD');
    const tool = connect(t);
    check((await tool.call('pull_finish')).includes('pull_start first'), 'finish worked without start');
    await tool.call('pull_start');
    check((await tool.call('pull_finish')).includes('do not match'), 'finish worked without the files');
    check(t.git('main', 'rev-parse', 'HEAD') === old, 'the branch moved');
    tool.close();
  },
  'arguments, unknown tools and bad input': async () => {
    const t = make();
    setup(t);
    const tool = connect(t);
    for (const args of [{ branch: 'else' }, { path: '/' }, ['x'], 'x']) {
      check((await tool.call('pull_start', args)).includes('no arguments'), `accepted ${JSON.stringify(args)}`);
    }
    for (const name of ['shell', 'constructor', '__proto__', '']) check((await tool.call(name)).includes('no such tool'), `accepted ${name}`);
    for (const line of ['{', 'null', '7']) check((await tool.raw(line)).error, `accepted ${line}`);
    check((await tool.raw('{"id":1,"method":"resources/read"}')).error, 'accepted another method');
    tool.close();
  },
  'an ext:: remote is refused at setup': async () => {
    const t = make();
    delete t.env.PROBE_ALLOW_FILE;
    t.git('main', 'config', 'remote.origin.url', `ext::${decoy(t, 'ext')}`);
    let refused = false;
    try {
      setup(t);
    } catch {
      refused = true;
    }
    check(refused && !existsSync(join(t.root, 'RAN')), 'accepted or ran it');
  },
  'files outside stay unchanged while folders are swapped': swapping,
  'ended at any moment': interrupted,
};
for (const key of SETTINGS) {
  tests[`setting ${key}`] = async () => {
    let t;
    await refusal('not allowed', (made) => {
      t = made;
      made.git('main', 'config', '--file', join(made.data, 'config'), key, decoy(made, 'setting'));
    })();
    check(t, 'the test did not run');
  };
}

const [option, text] = process.argv.slice(2);
const queue = Object.entries(tests).filter(([name]) => !option || name.includes(text) === (option === '--only'));
let failed = 0;
await Promise.all(
  Array.from({ length: Math.max(2, Math.min(4, availableParallelism() - 1)) }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [name, test] = next;
      try {
        const detail = await test();
        console.log(`PASS  ${name}${detail ? `: ${detail}` : ''}`);
      } catch (error) {
        failed++;
        console.log(`FAIL  ${name}: ${error.message.split('\n').slice(0, 3).join(' | ')}`);
      }
    }
  }),
);
rmSync(base, { recursive: true, force: true });
console.log(failed === 0 ? '\nResult: PASS' : `\nResult: ${failed} failed`);
process.exitCode = failed === 0 ? 0 : 1;
