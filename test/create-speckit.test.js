import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { main } from '../bin/lab.js';
import { addFile } from '../src/infrastructure/speckit.js';
import { createFakeRunner } from '../test-support/fake-runner.js';
import { inspect, setRules } from '../test-support/protection.js';
import { balancedPolicy } from '../test-support/sbx-samples.js';

const VERSION_FILE = '.specify/init-options.json';
const TEMPLATE = '.specify/templates/plan-template.md';
const SCRIPT = '.specify/scripts/bash/common.sh';
const SKILL = '.claude/skills/speckit-plan/SKILL.md';
const json = (value) => ({ stdout: JSON.stringify(value) });
const sbx = (args, result) => ({ tool: 'sbx', args, result });
const checks = (git) => [
  { tool: 'git', args: ['--version'], result: git },
  sbx(['ls', '--json', '--no-input'], json([])),
  sbx(['policy', 'ls', '--json', '--no-input'], json(balancedPolicy)),
  sbx(['secret', 'ls', '--service', 'anthropic', '-q', '--no-input']),
];

const list = (...sandboxes) => sbx(['ls', '--json', '--no-input'], json(sandboxes));

function setUp(t) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'lab-cli-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const configPath = join(root, 'lab.config.json');
  writeFileSync(configPath, JSON.stringify({ allowedHosts: ['a.example.com'], agent: 'claude' }));
  const [app, home] = [join(root, 'app'), join(root, 'home')];
  mkdirSync(app);
  mkdirSync(home);
  // Runs create for `folders`. By default the sandbox is new; `script` replaces the expected calls.
  const create = async ({ folders = [app], options = [], script, ...overrides } = {}) => {
    const fake = createFakeRunner(
      script ?? [
        ...checks(),
        list(),
        sbx(['create', '--no-input', '--name', 'demo', '--static-mcp', 'none', 'claude', ...folders]),
        inspect(folders),
        ...setRules(),
        sbx(['policy', 'ls', 'demo', '--json', '--no-input'], json({ rules: [] })),
        sbx(['policy', 'allow', 'network', '--sandbox', 'demo', 'a.example.com', '--no-input']),
      ],
    );
    const output = { out: '', err: '' };
    const code = await main(['create', 'demo', ...folders, ...options], {
      run: fake.run,
      env: {},
      configPath,
      getHome: () => home,
      print: (line) => (output.out += `${line}\n`),
      printError: (line) => (output.err += `${line}\n`),
      ...overrides,
    });
    fake.verify();
    return { code, ...output };
  };
  return { root, app, create };
}

// Every file in a folder with its text and modification time.
function snapshot(folder) {
  const paths = readdirSync(folder, { recursive: true }).filter((path) => statSync(join(folder, path)).isFile());
  return Object.fromEntries(paths.sort().map((path) => [path, [readFileSync(join(folder, path), 'utf8'), statSync(join(folder, path)).mtimeMs]]));
}

const added = (out) => out.match(/^Added .+$/gm) ?? [];
const write = (folder, path, text) => {
  mkdirSync(join(folder, path, '..'), { recursive: true });
  writeFileSync(join(folder, path), text);
};

function assertStopped(result, code, mention) {
  assert.equal(result.code, code);
  assert.match(result.err, mention);
  assert.equal(result.err.match(/^Fix: .+$/gm).length, 1);
  assert.doesNotMatch(result.out, /is ready/);
}

test('adds Spec Kit to a new project and lists every file', async (t) => {
  const { app, create } = setUp(t);
  const { code, out, err } = await create();
  assert.equal(code, 0, err);
  assert.ok(existsSync(join(app, SKILL)));
  assert.equal(added(out).length, Object.keys(snapshot(app)).length);
  assert.match(out, /^Spec Kit 1\.5\.1 is set up in .+app$/m);
  assert.equal(existsSync(join(app, '.git')), false);
});

test('a second run changes nothing and says the setup is complete', async (t) => {
  const { app, create } = setUp(t);
  await create();
  const before = snapshot(app);
  const { code, out } = await create();
  assert.equal(code, 0);
  assert.match(out, /already complete/);
  assert.deepEqual(added(out), []);
  assert.deepEqual(snapshot(app), before);
});

test('sets up only the first folder', async (t) => {
  const { root, app, create } = setUp(t);
  const other = join(root, 'other');
  mkdirSync(other);
  assert.equal((await create({ folders: [app, other] })).code, 0);
  assert.deepEqual(readdirSync(other), []);
});

test('adds nothing when a check fails or a folder is unsafe', async (t) => {
  const { app, create } = setUp(t);
  assert.equal((await create({ script: checks({ found: false, code: null }) })).code, 1);
  assert.deepEqual(readdirSync(app), []);
  writeFileSync(join(app, '.env'), '');
  assert.equal((await create({ script: checks() })).code, 1);
  assert.deepEqual(readdirSync(app), ['.env']);
});

test('adds only missing files and keeps edited ones', async (t) => {
  const { app, create } = setUp(t);
  await create();
  write(app, SKILL, 'mine');
  write(app, 'src/app.js', 'code');
  const before = snapshot(app);
  rmSync(join(app, TEMPLATE));
  const { code, out } = await create();
  assert.equal(code, 0);
  assert.deepEqual(added(out), [`Added ${TEMPLATE}`]);
  assert.match(out, new RegExp(`^Kept your own ${SKILL}$`, 'm'));
  const { [join(TEMPLATE)]: _, ...rest } = before;
  const { [join(TEMPLATE)]: restored, ...after } = snapshot(app);
  assert.deepEqual(after, rest);
  assert.equal(restored[0], before[join(TEMPLATE)][0]);
});

test('leaves another version alone, and names it safely', async (t) => {
  const { app, create } = setUp(t);
  for (const [text, found] of [
    ['{"speckit_version":"1.4.0"}', '1.4.0'],
    ['{"speckit_version":"1\\u001b[2J"}', '1?[2J'],
    ['broken', '(unknown version)'],
  ]) {
    write(app, VERSION_FILE, text);
    const before = snapshot(app);
    const { code, out } = await create();
    assert.equal(code, 0);
    assert.ok(out.includes(`Left Spec Kit ${found} in ${app} unchanged. lab-cli provides 1.5.1`), out);
    assert.deepEqual(snapshot(app), before);
  }
});

test('stops before any change when a link leads outside the project', async (t) => {
  const { root, app, create } = setUp(t);
  mkdirSync(join(root, 'outside'));
  symlinkSync(join(root, 'outside'), join(app, '.claude'), 'junction');
  const mention = /Nothing was changed[^]*\.claude\/skills[^]*--no-speckit/;
  const absent = await create({ script: [...checks(), list()] });
  assertStopped(absent, 1, mention);
  assert.doesNotMatch(absent.err, /Sandbox demo exists/);
  const existing = list({ name: 'demo', agent: 'claude', workspaces: [app] });
  const present = await create({ script: [...checks(), existing, inspect([app])] });
  assertStopped(present, 1, mention);
  assert.match(present.err, /^Sandbox demo exists/);
  assert.deepEqual(readdirSync(join(root, 'outside')), []);
  assert.equal(existsSync(join(app, '.specify')), false);
});

test('--no-speckit adds nothing, and a later run adds Spec Kit', async (t) => {
  const { app, create } = setUp(t);
  const { code, out } = await create({ options: ['--no-speckit'] });
  assert.equal(code, 0);
  assert.match(out, /^Skipped Spec Kit setup$/m);
  assert.match(out, /is ready/);
  assert.deepEqual(readdirSync(app), []);
  await create();
  assert.ok(existsSync(join(app, SKILL)));
});

test('--no-speckit leaves an existing, incomplete setup as it was', async (t) => {
  const { app, create } = setUp(t);
  await create();
  write(app, SKILL, 'mine');
  rmSync(join(app, TEMPLATE));
  const before = snapshot(app);
  assert.equal((await create({ options: ['--no-speckit'] })).code, 0);
  assert.deepEqual(snapshot(app), before);
});

test('warns about scripts that Windows line endings would stop, and leaves them alone', async (t) => {
  const { app, create } = setUp(t);
  assert.doesNotMatch((await create()).out, /WARN {2}.*line endings/);
  write(app, SCRIPT, readFileSync(join(app, SCRIPT), 'utf8').replaceAll('\n', '\r\n'));
  const before = snapshot(app);
  const { code, out } = await create();
  assert.equal(code, 0);
  assert.match(out, new RegExp(`^WARN {2}.*Windows line endings.*: ${SCRIPT}\n {6}Fix: .*gitattributes.*$`, 'm'));
  assert.deepEqual(snapshot(app), before);
});

const windows = process.platform === 'win32' && 'Windows has no execute permission';
test('warns about scripts without permission to run, and leaves them alone', { skip: windows }, async (t) => {
  const { app, create } = setUp(t);
  await create();
  assert.doesNotMatch((await create()).out, /permission to run/);
  chmodSync(join(app, SCRIPT), 0o644);
  const { code, out } = await create();
  assert.equal(code, 0);
  assert.match(out, new RegExp(`^WARN {2}.*permission to run: ${SCRIPT}\n {6}Fix: .*chmod \\+x.*$`, 'm'));
  assert.equal(statSync(join(app, SCRIPT)).mode & 0o111, 0);
});

test('a later run removes what a killed run left behind', async (t) => {
  const { app, create } = setUp(t);
  await create();
  const before = snapshot(app);
  write(app, `${TEMPLATE}.lab-cli-tmp`, 'par');
  assert.equal((await create()).code, 0);
  assert.deepEqual(snapshot(app), before);
});

test('an unsupported agent stops before the checks', async (t) => {
  const { app, create } = setUp(t);
  assertStopped(await create({ script: [], env: { LAB_AGENT: 'custom' } }), 2, /custom[^]*--no-speckit/);
  assert.deepEqual(readdirSync(app), []);
});

test('a failed write says the sandbox exists, and a rerun finishes the setup', async (t) => {
  const { app, create } = setUp(t);
  let left = 5;
  const failing = (...args) => {
    if (left-- === 0) throw new Error('disk full');
    addFile(...args);
  };
  const first = await create({ files: { addFile: failing } });
  assertStopped(first, 1, /Sandbox demo exists[^]*rerun/);
  assert.equal(added(first.out).length, 5);
  assert.equal(existsSync(join(app, VERSION_FILE)), false);

  const second = await create();
  assert.equal(second.code, 0, second.err);
  assert.equal(added(second.out).length, 25);
  assert.ok(existsSync(join(app, VERSION_FILE)));
});
