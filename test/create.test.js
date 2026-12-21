import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, parse } from 'node:path';
import { test } from 'node:test';
import { main } from '../bin/lab.js';
import { createFakeRunner } from '../test-support/fake-runner.js';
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
const make = (folders, result) => sbx(['create', '--no-input', '--name', 'demo', 'claude', ...folders], result);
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
  const create = async (folders, script, overrides = {}) => {
    const fake = createFakeRunner(script);
    const output = { out: '', err: '' };
    const code = await main(['create', 'demo', ...folders], {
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
  const result = await create([app], [...checks(), list(), make([app]), rules([]), ...HOSTS.map((host) => allow(host))]);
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
  const result = await create([app], [...checks(), list(), make([app]), rules(HOSTS)]);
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
  const result = await create([one, two], [...checks(), list(demo([two, one])), rules(HOSTS)]);
  assert.equal(result.code, 0, result.err);
});

test('adds only the rules that are missing', async (t) => {
  const { folder, create } = setUp(t);
  const app = folder('app');
  const result = await create([app], [...checks(), list(demo([app])), rules([HOSTS[0]]), allow(HOSTS[1])]);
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
  const result = await create([app, join(app, '.')], [...checks(), list(), make([app]), rules(HOSTS)]);
  assert.equal(result.code, 0, result.err);
});

test('stops when sbx cannot create the sandbox', async (t) => {
  const { folder, create } = setUp(t);
  const app = folder('app');
  const result = await create([app], [...checks(), list(), make([app], { code: 1, stderr: 'fake-secret' })]);
  assertRefused(result, /Could not create/);
  assert.doesNotMatch(result.out + result.err, /fake-secret/);
});

test('a failed rule says the sandbox exists, and a rerun finishes the setup', async (t) => {
  const { folder, create } = setUp(t);
  const app = folder('app');
  const first = await create([app], [...checks(), list(), make([app]), rules([]), allow(HOSTS[0]), allow(HOSTS[1], { code: 1 })]);
  assertRefused(first, /two\.example\.com/);
  assert.match(first.err, /exists/);
  assert.match(first.err, /rerun/);
  assert.doesNotMatch(first.out, /\/login/);

  const second = await create([app], [...checks(), list(demo([app])), rules([HOSTS[0]]), allow(HOSTS[1])]);
  assert.equal(second.code, 0, second.err);
});
