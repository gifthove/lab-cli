import assert from 'node:assert/strict';
import { test } from 'node:test';
import { main } from '../bin/lab.js';
import { createFakeRunner } from '../test-support/fake-runner.js';
import { sandboxes } from '../test-support/sbx-samples.js';

const list = (result) => ({
  tool: 'sbx',
  args: ['ls', '--json', '--no-input'],
  result: { stdout: JSON.stringify(sandboxes), ...result },
});
const start = (result) => ({ tool: 'sbx', args: ['run', 'claude', '--name', 'demo'], result });

async function run(name, script) {
  const fake = createFakeRunner(script);
  const output = { out: '', err: '' };
  const code = await main(['run', name], {
    run: fake.run,
    env: {},
    print: (line) => (output.out += `${line}\n`),
    printError: (line) => (output.err += `${line}\n`),
  });
  fake.verify(); // proves that no doctor or folder check was repeated
  return { code, calls: fake.calls, ...output };
}

test('starts the agent with the terminal attached', async () => {
  const { code, calls } = await run('demo', [list(), start()]);
  assert.equal(code, 0);
  assert.deepEqual(calls.map((call) => call.interactive), [false, true]);
});

test("returns the agent's own exit code", async () => {
  assert.equal((await run('demo', [list(), start({ code: 42 })])).code, 42);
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

test('a session that ends abnormally exits 1 with a fix', async () => {
  const { code, err } = await run('demo', [list(), start({ code: null })]);
  assert.equal(code, 1);
  assert.match(err, /^Fix: .+$/m);
});
