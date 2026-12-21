import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { main } from '../bin/lab.js';
import { createFakeRunner } from '../test-support/fake-runner.js';
import { askAboutRules, checkRules, inspect, missingAtFirst } from '../test-support/protection.js';
import { sandboxes } from '../test-support/sbx-samples.js';

const list = (result) => ({
  tool: 'sbx',
  args: ['ls', '--json', '--no-input'],
  result: { stdout: JSON.stringify(sandboxes), ...result },
});
const READ_ONLY =
  "lab-cli made the project's Git data and GitHub read-only in this sandbox on purpose. The engineer commits, switches branches, pulls and pushes on their own machine. When that is needed, say what to run there. Do not suggest ways around these blocks, such as removing sbx rules, adding a GitHub token or using a sandbox made with --clone.";
const start = (result) => ({ tool: 'sbx', args: ['run', 'claude', '--name', 'demo', '--', '--append-system-prompt', READ_ONLY], result });

// Runs lab with a protected sandbox whose folder is `app`, unless the script says otherwise.
async function run(name, script, files) {
  const fake = createFakeRunner(script);
  const output = { out: '', err: '' };
  const code = await main(['run', name], {
    run: fake.run,
    env: {},
    files,
    print: (line) => (output.out += `${line}\n`),
    printError: (line) => (output.err += `${line}\n`),
  });
  fake.verify(); // proves that no doctor check was repeated
  return { code, calls: fake.calls, ...output };
}

function project(t, files = { '.git/HEAD': '' }) {
  const app = realpathSync.native(mkdtempSync(join(tmpdir(), 'lab-cli-')));
  t.after(() => rmSync(app, { recursive: true, force: true }));
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(join(app, file, '..'), { recursive: true });
    writeFileSync(join(app, file), text);
  }
  return app;
}

test('starts the agent with the terminal attached, after confirming the protection', async (t) => {
  const { code, calls, err } = await run('demo', [list(), inspect([project(t)]), ...checkRules(), start()]);
  assert.equal(code, 0, err);
  assert.deepEqual(calls.filter((call) => call.interactive), [calls.at(-1)]);
});

test("returns the agent's own exit code", async (t) => {
  assert.equal((await run('demo', [list(), inspect([project(t)]), ...checkRules(), start({ code: 42 })])).code, 42);
});

test('an unknown sandbox points to create and starts nothing', async () => {
  const { code, err } = await run('missing', [list()]);
  assert.equal(code, 1);
  assert.match(err, /^Fix: .*lab create missing/m);
});

test('a missing sbx points to doctor', async () => {
  const { code, err } = await run('demo', [list({ found: false, code: null, stdout: '' })]);
  assert.equal(code, 1);
  assert.match(err, /^Fix: .*lab doctor/m);
});

test('stops when the sandbox was made for another agent', async () => {
  const other = JSON.stringify([{ ...sandboxes[0], agent: 'other' }]);
  const { code, err } = await run('demo', [list({ stdout: other })]);
  assert.equal(code, 1);
  assert.match(err, /another agent: other/);
});

test('an agent name reported by sbx cannot control the terminal', async () => {
  const other = JSON.stringify([{ ...sandboxes[0], agent: 'x\u001b[2J\n' }]);
  const { err } = await run('demo', [list({ stdout: other })]);
  assert.match(err, /x\?\[2J\?/);
  assert.doesNotMatch(err, /\u001b/);
  assert.equal(err.trimEnd().split('\n').length, 2);
});

test('a session that ends abnormally exits 1 with a fix', async (t) => {
  const { code, err } = await run('demo', [list(), inspect([project(t)]), ...checkRules(), start({ code: null })]);
  assert.equal(code, 1);
  assert.match(err, /^Fix: .+$/m);
});

// The fake runner stops any call that is not scripted, so none of these can start the agent.
async function assertNotStarted(script, mention, fix) {
  const { code, err, calls } = await run('demo', [list(), ...script]);
  assert.equal(code, 1);
  assert.match(err, mention);
  assert.equal(err.match(/^Fix: .+$/gm).length, 1);
  assert.match(err, fix);
  assert.ok(calls.every(({ args }) => args[0] !== 'run' && !(args[0] === 'policy' && args[1] !== 'check')), 'run must not change anything');
}

test('does not start without every network rule', async (t) => {
  const app = project(t);
  for (const lost of missingAtFirst) {
    const answers = askAboutRules((rule) => (rule === lost ? 'allow' : rule.decision));
    await assertNotStarted([inspect([app]), ...answers], /can change GitHub|GitHub rule/, /^Fix: run "lab create" again/m);
  }
  // Port 22 is denied by default today, but a later approval could open it.
  const byDefault = askAboutRules((rule) => (rule.host.endsWith(':22') ? 'default-deny' : rule.decision));
  await assertNotStarted([inspect([app]), ...byDefault], /GitHub rule/, /^Fix: run "lab create" again/m);
});

test('does not start an older sandbox, or one with other tools attached', async (t) => {
  const app = project(t);
  const writable = [{ host_path: app, container_target: '/work/0', read_only: false }];
  await assertNotStarted([inspect([app], { host_mounts: writable })], /can be changed/, /^Fix: copy .*sbx cp.*new sandbox name/m);
  await assertNotStarted([inspect([app], { mcp_mode: 'dynamic' })], /tool servers/, /^Fix: copy .*sbx cp/m);
  await assertNotStarted([inspect([app], { mcp_servers: ['other'] })], /other/, /^Fix: .*sbx mcp unload other --sandbox demo/m);
});

test('does not start when a repository was added or replaced', async (t) => {
  const submodule = { '.git/HEAD': '', '.git/modules/lib/HEAD': '' };
  const good = project(t, { ...submodule, 'lib/.git': 'gitdir: ../.git/modules/lib' });
  assert.equal((await run('demo', [list(), inspect([good]), ...checkRules(), start()])).code, 0);
  const replaced = project(t, { ...submodule, 'lib/.git': 'gitdir: ../mine', 'mine/config': '' });
  await assertNotStarted([inspect([replaced])], /Do not run Git[^]*lib\/\.git/, /^Fix: .*move/m);
  const nested = project(t, { '.git/HEAD': '', 'new/.git/HEAD': '' });
  await assertNotStarted([inspect([nested])], /new\/\.git/, /^Fix: .*move/m);
  // The agent ran "git init" in a folder that had no repository when the sandbox was created.
  const added = project(t);
  const plain = [{ host_path: added, container_target: '/work/0', read_only: false }];
  await assertNotStarted([inspect([added], { host_mounts: plain })], /can be changed/, /^Fix: copy/m);
});

test('does not start when something cannot be read', async (t) => {
  const app = project(t);
  const [first, ...others] = askAboutRules();
  await assertNotStarted([inspect([app], { host_mounts: 'x' })], /could not be read/, /sbx diagnose/);
  await assertNotStarted([inspect([app]), { ...first, result: { stdout: '{"allowed": tr' } }, ...others], /could not be checked/, /sbx diagnose/);
  await assertNotStarted([inspect([join(app, 'gone')])], /could not be checked/, /readable/);
});

test('does not start when SSH to a GitHub address was allowed later', async (t) => {
  await assertNotStarted([inspect([project(t)]), ...checkRules(undefined, 'allow')], /SSH/, /sbx policy ls demo/);
});

const INTRO = 'The engineer shared these folders with you for context. Read them when they help. You cannot change them: ';
const told = (text) => ({ tool: 'sbx', args: ['run', 'claude', '--name', 'demo', '--', '--append-system-prompt', `${READ_ONLY} ${text}`] });

test('tells the agent about its context folders, and does not search them for repositories', async (t) => {
  const app = project(t);
  const [docs, notes] = [project(t, { 'lib/.git/HEAD': '' }), project(t, { 'a.md': '' })];
  const one = await run('demo', [list(), inspect([app], { context: [docs] }), ...checkRules(), told(`${INTRO}/context/0`)]);
  assert.equal(one.code, 0, one.err);
  const two = await run('demo', [list(), inspect([app], { context: [docs, notes] }), ...checkRules(), told(`${INTRO}/context/0; /context/1`)]);
  assert.equal(two.code, 0, two.err);
});

test('a folder name cannot add lines to the instructions', async (t) => {
  const [app, docs] = [project(t), project(t)];
  const mounts = [
    { host_path: app, container_target: '/work/0', read_only: false },
    { host_path: join(app, '.git'), container_target: '/work/0/.git', read_only: true },
    { host_path: docs, container_target: '/a\nb\u001b', read_only: true },
  ];
  const result = await run('demo', [list(), inspect([app], { host_mounts: mounts }), ...checkRules(), told(`${INTRO}/a?b?`)]);
  assert.equal(result.code, 0, result.err);
});

test('does not start when a context folder is gone', async (t) => {
  const [app, docs] = [project(t), project(t)];
  const gone = join(docs, 'gone');
  const file = join(docs, 'file');
  writeFileSync(file, '');
  for (const path of [gone, file]) {
    await assertNotStarted([inspect([app], { context: [docs, path] }), ...checkRules()], /cannot be opened/, /^Fix: put .+ back, or .*new sandbox name/m);
  }
});

test('says so when another agent cannot be told about context folders', async (t) => {
  const [app, docs] = [project(t), project(t)];
  const other = JSON.stringify([{ ...sandboxes[0], agent: 'custom' }]);
  const fake = createFakeRunner([
    list({ stdout: other }),
    inspect([app], { context: [docs] }),
    ...checkRules(),
    { tool: 'sbx', args: ['run', 'custom', '--name', 'demo'] },
  ]);
  let out = '';
  const code = await main(['run', 'demo'], { run: fake.run, env: { LAB_AGENT: 'custom' }, print: (line) => (out += `${line}\n`), printError: (line) => (out += line) });
  fake.verify();
  assert.equal(code, 0, out);
  assert.match(out, /^NOTE {2}custom was not told about these folders: \/context\/0$/m);
});
