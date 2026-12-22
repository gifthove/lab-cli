import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, parse } from 'node:path';
import { test } from 'node:test';
import { main } from '../bin/lab.js';
import { createFakeRunner } from '../test-support/fake-runner.js';
import { addRule, askAboutRules, checkRules, inspect, missingAtFirst, setRules } from '../test-support/protection.js';
import { addedRule, balancedPolicy, networkRule } from '../test-support/sbx-samples.js';

const HOSTS = ['one.example.com', 'two.example.com'];
const json = (value) => ({ stdout: JSON.stringify(value) });
const sbx = (args, result) => ({ tool: 'sbx', args, result });

// The sbx and git calls create may make, in the order it makes them.
const checks = (git = {}) => [
  { tool: 'git', args: ['--version'], result: git },
  sbx(['ls', '--json', '--no-input'], json([])),
  sbx(['policy', 'ls', '--json', '--no-input'], json(balancedPolicy)),
  sbx(['secret', 'ls', '--service', 'anthropic', '-q', '--no-input'], {}),
];
const list = (...sandboxes) => sbx(['ls', '--json', '--no-input'], json(sandboxes));
const make = (folders, result, readOnly = []) =>
  sbx(['create', '--no-input', '--name', 'demo', '--static-mcp', 'none', 'claude', ...folders, ...readOnly], result);
// A new sandbox and its protection, and a sandbox that already has it.
const made = (folders, readOnly) => [list(), make(folders, {}, readOnly), inspect(folders), ...setRules()];
const present = (folders) => [list(demo(folders)), inspect(folders), ...checkRules()];
const rules = (hosts) =>
  sbx(['policy', 'ls', 'demo', '--json', '--no-input'], json({ rules: [networkRule(), { ...addedRule, resources: hosts }] }));
const allow = (host, result) => sbx(['policy', 'allow', 'network', '--sandbox', 'demo', host, '--no-input'], result);
const demo = (workspaces, agent = 'claude') => ({ name: 'demo', agent, workspaces });

function setUp(t) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'lab-cli-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const configPath = join(root, 'lab.config.json');
  writeFileSync(configPath, JSON.stringify({ allowedHosts: HOSTS, agent: 'claude' }));
  const folder = (name, files = {}) => {
    const path = join(root, name);
    mkdirSync(path);
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(join(path, file, '..'), { recursive: true });
      writeFileSync(join(path, file), text);
    }
    return path;
  };
  const create = async (folders, script, { options = [], ...overrides } = {}) => {
    const fake = createFakeRunner(script);
    const output = { out: '', err: '' };
    const code = await main(['create', 'demo', ...folders, ...options], {
      run: fake.run,
      env: {},
      configPath,
      getHome: () => folder.home,
      print: (line) => (output.out += `${line}\n`),
      printError: (line) => (output.err += `${line}\n`),
      ...overrides,
    });
    fake.verify(); // no call beyond the script was made
    return { code, calls: fake.calls, ...output };
  };
  folder.home = join(root, 'home');
  mkdirSync(folder.home);
  return { root, folder, create };
}

function assertRefused(result, mention) {
  assert.equal(result.code, 1);
  assert.match(result.err, mention);
  assert.equal(result.err.match(/^Fix: .+$/gm).length, 1);
}

test('creates the sandbox, then adds its rules, then explains /login', async (t) => {
  const { folder, create } = setUp(t);
  const app = folder('app', { 'index.js': '' });
  const result = await create([app], [...checks(), ...made([app]), rules([]), ...HOSTS.map((host) => allow(host))]);
  assert.equal(result.code, 0, result.err);
  assert.match(result.out, /\/login/);
  const steps = result.calls.map((call) => call.args[0]);
  assert.ok(steps.indexOf('create') < steps.lastIndexOf('policy'));
});

test('stops before anything else when a check fails', async (t) => {
  const { folder, create } = setUp(t);
  const result = await create([folder('app')], checks({ found: false, code: null }));
  assert.equal(result.code, 1);
  assert.match(result.out, /^FAIL {2}git\n {6}Fix: /m);
});

test('refuses the home folder, its parent and a drive root', async (t) => {
  const { root, folder, create } = setUp(t);
  assertRefused(await create([folder.home], checks()), /home folder/);
  assertRefused(await create([root], checks()), /home folder/);
  assertRefused(await create([parse(root).root], checks()), /root/);
});

test('refuses the home folder when it is reached by another path', async (t) => {
  const { folder, create } = setUp(t);
  const alias = folder('alias', { '.env': '' });
  const files = { holdsHome: (path, home) => path === alias && home === folder.home };
  const result = await create([alias], checks(), { files });
  assertRefused(result, /home folder/);
  assert.doesNotMatch(result.err, /\.env/, 'the home folder must not be scanned');
});

test('refuses a missing folder', async (t) => {
  const { root, create } = setUp(t);
  assertRefused(await create([join(root, 'missing')], checks()), /missing/);
});

test('names an unlisted credential file without showing its contents', async (t) => {
  const { folder, create } = setUp(t);
  const result = await create([folder('app', { 'config/.env': 'TOKEN=fake-secret' })], checks());
  assertRefused(result, /config\/\.env/);
  assert.doesNotMatch(result.out + result.err, /fake-secret/);
});

test('accepts credential files that are listed', async (t) => {
  const { folder, create } = setUp(t);
  const app = folder('app', { 'config/.env': '', '.labignore': 'config/.env\n' });
  const result = await create([app], [...checks(), ...made([app]), rules(HOSTS)]);
  assert.equal(result.code, 0, result.err);
});

test('one unsafe folder stops everything, and all problems are reported together', async (t) => {
  const { folder, create } = setUp(t);
  const folders = [folder('good'), folder('bad', { '.env': '' }), folder('worse', { 'tls.key': '' })];
  const result = await create(folders, checks());
  assertRefused(result, /\.env/);
  assert.match(result.err, /tls\.key/);
});

test('changes nothing when everything is already in place', async (t) => {
  const { folder, create } = setUp(t);
  const [one, two] = [folder('one'), folder('two')];
  const result = await create([one, two], [...checks(), ...present([two, one]), rules(HOSTS)]);
  assert.equal(result.code, 0, result.err);
});

test('adds only the rules that are missing', async (t) => {
  const { folder, create } = setUp(t);
  const app = folder('app');
  const result = await create([app], [...checks(), ...present([app]), rules([HOSTS[0]]), allow(HOSTS[1])]);
  assert.equal(result.code, 0, result.err);
});

test('stops when the sandbox exists with other folders or another agent', async (t) => {
  const { folder, create } = setUp(t);
  const app = folder('app');
  assertRefused(await create([app], [...checks(), list(demo(['/elsewhere']))]), /elsewhere/);
  assertRefused(await create([app], [...checks(), list(demo([app], 'other'))]), /other/);
});

test('names reported by sbx cannot control the terminal', async (t) => {
  const { folder, create } = setUp(t);
  const app = folder('app');
  const badFolder = await create([app], [...checks(), list(demo(['/else\u001b[2Jwhere\n']))]);
  assertRefused(badFolder, /\/else\?\[2Jwhere\?/);
  const badAgent = await create([app], [...checks(), list(demo([app], 'x\u001b[2J\n'))]);
  assertRefused(badAgent, /x\?\[2J\?/);
  assert.doesNotMatch(badFolder.err + badAgent.err, /\u001b/);
});

test('mounts a folder once even if it is given twice', async (t) => {
  const { folder, create } = setUp(t);
  const app = folder('app');
  const result = await create([app, join(app, '.')], [...checks(), ...made([app]), rules(HOSTS)]);
  assert.equal(result.code, 0, result.err);
});

test('stops when sbx cannot create the sandbox', async (t) => {
  const { folder, create } = setUp(t);
  const app = folder('app');
  const result = await create([app], [...checks(), list(), make([app], { code: 1, stderr: 'fake-secret' })]);
  assertRefused(result, /Could not create[^]*sbx policy init deny-all[^]*sbx diagnose/);
  assert.doesNotMatch(result.out + result.err, /fake-secret/);
});

test('a failed rule says the sandbox exists, and a rerun finishes the setup', async (t) => {
  const { folder, create } = setUp(t);
  const app = folder('app');
  const first = await create([app], [...checks(), ...made([app]), rules([]), allow(HOSTS[0]), allow(HOSTS[1], { code: 1 })]);
  assertRefused(first, /two\.example\.com/);
  assert.match(first.err, /exists/);
  assert.match(first.err, /rerun/);
  assert.doesNotMatch(first.out, /\/login/);

  const second = await create([app], [...checks(), ...present([app]), rules([HOSTS[0]]), allow(HOSTS[1])]);
  assert.equal(second.code, 0, second.err);
});

const repository = { '.git/HEAD': 'ref: refs/heads/main' };

test('protects a new sandbox: rules that deny come first, and GitHub before other hosts', async (t) => {
  const { folder, create } = setUp(t);
  const app = folder('app');
  const result = await create([app], [...checks(), ...made([app]), rules([]), ...HOSTS.map((host) => allow(host))]);
  assert.equal(result.code, 0, result.err);
  assert.match(result.out, /^GitHub is read-only/m);
  const added = result.calls.filter(({ args }) => args[0] === 'policy' && ['allow', 'deny'].includes(args[1])).map(({ args }) => args);
  assert.equal(added.length, missingAtFirst.length + HOSTS.length);
  assert.ok(added.findLastIndex((args) => args[1] === 'deny') < added.findIndex((args) => args[1] === 'allow'));
  for (const args of added) assert.equal(args[args.indexOf('--sandbox') + 1], 'demo');
});

test('mounts the data of each repository read-only, and says what that does not stop', async (t) => {
  const { folder, create } = setUp(t);
  const one = folder('one', { ...repository, '.git/modules/lib/HEAD': '', 'lib/.git': 'gitdir: ../.git/modules/lib' });
  const [two, plain] = [folder('two', repository), folder('plain')];
  const readOnly = [one, two].map((path) => `${join(path, '.git')}:ro`);
  const result = await create([one, two, plain], [...checks(), ...made([one, two, plain], readOnly), rules(HOSTS)]);
  assert.equal(result.code, 0, result.err);
  assert.match(result.out, /sudo/);
  assert.match(result.out, /^NOTE {2}.*plain has no Git repository/m);
  assert.doesNotMatch(result.out, /(one|two) has no Git repository/);

  const again = list(demo([one, two, plain, ...readOnly]));
  const rerun = await create([one, two, plain], [...checks(), again, inspect([one, two, plain]), ...checkRules(), rules(HOSTS)]);
  assert.equal(rerun.code, 0, rerun.err);
});

test('refuses repositories that cannot be protected, before sbx is asked for anything', async (t) => {
  const { folder, create } = setUp(t);
  assertRefused(await create([folder('nested', { 'lib/.git/HEAD': '' })], checks()), /nested: lib\/\.git is a Git repository/);
  assertRefused(await create([folder('tree', { '.git': 'gitdir: ../main/.git/worktrees/tree' })], checks()), /main checkout/);
});

test('an older sandbox without the mount or the fixed tools is left unchanged', async (t) => {
  const { folder, create } = setUp(t);
  const app = folder('app', repository);
  const unprotected = [
    [inspect([app], { host_mounts: [{ host_path: app, container_target: '/work/0', read_only: false }] }), /can be changed/],
    [inspect([app], { mcp_mode: 'dynamic' }), /tool servers/],
  ];
  for (const [state, mention] of unprotected) {
    const result = await create([app], [...checks(), list(demo([app])), state]);
    assertRefused(result, mention);
    assert.match(result.err, /Nothing was changed/);
    assert.match(result.err, /sbx cp/);
    assert.match(result.err, /new sandbox name/);
  }
});

test('stops if a new sandbox does not have the protection it was created with', async (t) => {
  const { folder, create } = setUp(t);
  const app = folder('app', repository);
  const start = [...checks(), list(), make([app], {}, [`${join(app, '.git')}:ro`])];
  const result = await create([app], [...start, inspect([app], { mcp_mode: 'dynamic' })]);
  assertRefused(result, /Sandbox demo exists/);
  assert.match(result.err, /sbx diagnose/);
  assert.doesNotMatch(result.out, /is ready/);
});

test('stops when another tool server is attached', async (t) => {
  const { folder, create } = setUp(t);
  const app = folder('app');
  const result = await create([app], [...checks(), list(demo([app])), inspect([app], { mcp_servers: ['git\u001b[2Jhub'] })]);
  assertRefused(result, /sbx mcp unload git\?\[2Jhub --sandbox demo/);
});

test('adds only a missing GitHub rule on a rerun', async (t) => {
  const { folder, create } = setUp(t);
  const app = folder('app');
  const [lost] = missingAtFirst;
  const answer = (rule) => (rule === lost ? 'allow' : rule.decision);
  const result = await create([app], [...checks(), list(demo([app])), inspect([app]), ...askAboutRules(answer), addRule(lost), ...checkRules(), rules(HOSTS)]);
  assert.equal(result.code, 0, result.err);
});

test('stops when a GitHub rule is refused, has no effect or cannot be checked', async (t) => {
  const { folder, create } = setUp(t);
  const app = folder('app');
  const [lost] = missingAtFirst;
  const answer = (rule) => (rule === lost ? 'allow' : rule.decision);
  const start = [...checks(), list(demo([app])), inspect([app])];
  const unreadable = askAboutRules().map((call, index) => (index === 0 ? { ...call, result: { stdout: 'x' } } : call));
  const scripts = [
    [...start, ...askAboutRules(answer), addRule(lost, { code: 1 })],
    [...start, ...askAboutRules(answer), addRule(lost), ...askAboutRules(answer)],
    [...start, ...unreadable],
  ];
  for (const script of scripts) {
    const result = await create([app], script);
    assertRefused(result, /Sandbox demo exists/);
    assert.doesNotMatch(result.out, /is ready|GitHub is read-only/);
  }
});

test('stops when SSH to a GitHub address is allowed', async (t) => {
  const { folder, create } = setUp(t);
  const app = folder('app');
  const result = await create([app], [...checks(), list(demo([app])), inspect([app]), ...checkRules(undefined, 'allow')]);
  assertRefused(result, /Sandbox demo exists[^]*SSH/);
  assert.doesNotMatch(result.out, /is ready|GitHub is read-only/);
});

const reads = (...folders) => ({ options: folders.flatMap((path) => ['--read', path]) });

test('shares context folders read-only, after the project and its Git data, and says where they are', async (t) => {
  const { folder, create } = setUp(t);
  const app = folder('app', repository);
  // Nothing in it can be changed, so any Git layout is accepted.
  const docs = folder('my docs', { 'plan.md': '', '.git': 'gitdir: /elsewhere', 'lib/.git/HEAD': '' });
  const notes = folder('notes');
  const readOnly = [join(app, '.git'), docs, notes].map((path) => `${path}:ro`);
  const state = inspect([app], { context: [docs, notes] });
  const script = [...checks(), list(), make([app], {}, readOnly), state, ...setRules(), rules(HOSTS)];
  const { code, out, err } = await create([app], script, reads(docs, notes, join(docs, '.')));
  assert.equal(code, 0, err);
  assert.ok(out.includes(`The agent can read ${docs} at /context/0, but not change it`), out);
  assert.ok(out.includes(`The agent can read ${notes} at /context/1, but not change it`), out);
  assert.equal(out.match(/sudo/g).length, 1);
  assert.equal(existsSync(join(docs, '.specify')) || existsSync(join(notes, '.specify')), false);

  const again = [...checks(), list(demo([app, ...readOnly])), state, ...checkRules(), rules(HOSTS)];
  const rerun = await create([app], again, reads(notes, docs));
  assert.equal(rerun.code, 0, rerun.err);
});

test('an existing sandbox with other folders or access is left unchanged', async (t) => {
  const { folder, create } = setUp(t);
  const [app, docs] = [folder('app'), folder('docs')];
  const withDocs = list(demo([app, docs]));
  assertRefused(await create([app], [...checks(), list(demo([app]))], reads(docs)), /other folders/);
  assertRefused(await create([app], [...checks(), withDocs]), /other folders/);
  // The same folders, but the agent may do something else with one of them.
  assertRefused(await create([app], [...checks(), withDocs, inspect([app, docs])], reads(docs)), /read or change/);
  assertRefused(await create([app, docs], [...checks(), withDocs, inspect([app], { context: [docs] })]), /read or change/);
});

test('stops if a new sandbox does not share a context folder as asked', async (t) => {
  const { folder, create } = setUp(t);
  const [app, docs] = [folder('app'), folder('docs')];
  const start = [...checks(), list(), make([app], {}, [`${docs}:ro`])];
  for (const state of [inspect([app]), inspect([app, docs])]) {
    const result = await create([app], [...start, state], reads(docs));
    assertRefused(result, /Sandbox demo exists[^]*Do not use it[^]*sbx diagnose/);
    assert.doesNotMatch(result.out, /is ready/);
  }
});

test('refuses unsafe context folders together with other problems, before sbx is asked for anything', async (t) => {
  const { root, folder, create } = setUp(t);
  const app = folder('app', { 'docs/x': '' });
  const secret = folder('secret', { 'a/.credentials.json': 'fake-secret' });
  const bad = folder('bad', { '.env': '' });
  const cases = [
    [folder.home, /home folder/],
    [parse(root).root, /root/],
    [join(root, 'missing'), /missing or is not a folder/],
    [secret, /secret: a\/\.credentials\.json looks like/],
    [app, /overlaps/],
    [join(app, 'docs'), /overlaps/],
  ];
  for (const [path, mention] of cases) {
    const result = await create([app], checks(), reads(path));
    assertRefused(result, mention);
    assert.doesNotMatch(result.out + result.err, /fake-secret/);
  }
  const both = await create([bad], checks(), reads(secret));
  assertRefused(both, /bad: \.env[^]*\.credentials\.json/);
});

test('accepts a listed credential file in a context folder', async (t) => {
  const { folder, create } = setUp(t);
  const app = folder('app');
  const docs = folder('docs', { 'sample.pem': '', '.labignore': 'sample.pem' });
  const script = [...checks(), list(), make([app], {}, [`${docs}:ro`]), inspect([app], { context: [docs] }), ...setRules(), rules(HOSTS)];
  const result = await create([app], script, reads(docs));
  assert.equal(result.code, 0, result.err);
});
