import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { main } from '../bin/lab.js';
import { failure } from '../src/domain/failure.js';
import { createFakeRunner } from '../test-support/fake-runner.js';
import { balancedPolicy } from '../test-support/sbx-samples.js';

// Runs lab with fakes and returns its exit code, output and the commands it reached.
async function lab(args, options = {}) {
  const fake = createFakeRunner();
  const output = { out: '', err: '' };
  const reached = [];
  const record = (name) => async (context) => {
    reached.push({ name, args: context.args, settings: context.settings, specKit: context.specKit, context: context.context });
    return options.result ?? 0;
  };
  const code = await main(args, {
    run: fake.run,
    env: {},
    print: (line) => (output.out += `${line}\n`),
    printError: (line) => (output.err += `${line}\n`),
    commands: { doctor: record('doctor'), create: record('create'), run: record('run') },
    ...options.overrides,
  });
  fake.verify();
  return { code, reached, ...output };
}

test('wrong usage exits 2 with usage and a fix, and reaches no command', async () => {
  const cases = [[], ['delete'], ['toString'], ['doctor', 'extra'], ['create'], ['create', 'demo'], ['run'], ['run', 'a', 'b'],
    ['create', 'demo', '--no-speckit'], ['run', 'demo', '--no-speckit'], ['doctor', '--no-speckit'],
    ['create', 'demo', 'one', '--read'], ['create', 'demo', 'one', '--read', '--no-speckit'], ['create', 'demo', 'one', '--read', '--read', 'a'],
    ['create', 'demo', '--read', 'a'], ['run', 'demo', '--read', 'a'], ['doctor', '--read', 'a']];
  for (const args of cases) {
    const result = await lab(args);
    assert.equal(result.code, 2, args.join(' '));
    assert.match(result.err, /lab create <name> <folder> \[more folders\] \[--read <folder>\]\.\.\. \[--no-speckit\]/);
    assert.match(result.err, /^Fix: .+$/m);
    assert.deepEqual(result.reached, []);
  }
});

test('an invalid sandbox name exits 2', async () => {
  for (const args of [['create', '--all', '.'], ['run', 'My Demo']]) {
    const result = await lab(args);
    assert.equal(result.code, 2);
    assert.match(result.err, /sandbox name/);
    assert.deepEqual(result.reached, []);
  }
});

test('missing or invalid configuration stops every command with exit 2', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'lab-cli-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const invalid = join(folder, 'invalid.json');
  writeFileSync(invalid, '{ "agent": "claude" }');
  for (const configPath of [join(folder, 'missing.json'), invalid]) {
    for (const args of [['doctor'], ['create', 'demo', '.'], ['run', 'demo']]) {
      const result = await lab(args, { overrides: { configPath } });
      assert.equal(result.code, 2);
      assert.match(result.err, /^Fix: .+$/m);
      assert.deepEqual(result.reached, []);
    }
  }
});

test('passes arguments and the repository settings to the command', async () => {
  const { code, reached } = await lab(['create', 'demo', 'one', 'two']);
  assert.equal(code, 0);
  assert.equal(reached[0].name, 'create');
  assert.deepEqual(reached[0].args, ['demo', 'one', 'two']);
  assert.equal(reached[0].settings.agent, 'claude');
});

test('create sets up Spec Kit unless told not to, wherever the option appears', async () => {
  assert.equal((await lab(['create', 'demo', 'one'])).reached[0].specKit, true);
  for (const args of [['--no-speckit', 'demo', 'one'], ['demo', 'one', '--no-speckit']]) {
    const [{ args: rest, specKit }] = (await lab(['create', ...args])).reached;
    assert.deepEqual(rest, ['demo', 'one']);
    assert.equal(specKit, false);
  }
});

test('returns the exit code of the command', async () => {
  assert.equal((await lab(['run', 'demo'], { result: 7 })).code, 7);
});

test('prints a failure with its fix and exit code', async () => {
  const doctor = async () => {
    throw failure('It broke', 'mend it');
  };
  const result = await lab(['doctor'], { overrides: { commands: { doctor } } });
  assert.equal(result.code, 1);
  assert.equal(result.err, 'It broke\nFix: mend it\n');
});

test('an unexpected error exits 1 with a fix and hides its details', async () => {
  const doctor = async () => {
    throw new Error('private details');
  };
  const result = await lab(['doctor'], { overrides: { commands: { doctor } } });
  assert.equal(result.code, 1);
  assert.match(result.err, /^Fix: .+$/m);
  assert.doesNotMatch(result.err, /private/);
});

test('only create needs the home folder, and it stops with a fix when there is none', async () => {
  const checks = [
    { tool: 'git', args: ['--version'] },
    { tool: 'sbx', args: ['ls', '--json', '--no-input'], result: { stdout: '[]' } },
    { tool: 'sbx', args: ['policy', 'ls', '--json', '--no-input'], result: { stdout: JSON.stringify(balancedPolicy) } },
    { tool: 'sbx', args: ['secret', 'ls', '--service', 'anthropic', '-q', '--no-input'] },
  ];
  const getHome = () => {
    throw new Error('no home folder');
  };
  for (const [args, expected] of [[['doctor'], 0], [['create', 'demo', '.'], 1]]) {
    const fake = createFakeRunner(checks);
    let err = '';
    const code = await main(args, { run: fake.run, env: {}, getHome, print() {}, printError: (line) => (err += `${line}\n`) });
    fake.verify();
    assert.equal(code, expected, err);
    if (expected === 1) assert.match(err, /home folder\nFix: set HOME.+\n$/);
  }
});

test('create accepts context folders wherever the option appears', async () => {
  const cases = [
    [['demo', 'one', '--read', 'a'], ['a']],
    [['--read', 'a', 'demo', '--read', 'b c', 'one', '--no-speckit'], ['a', 'b c']],
    [['demo', 'one'], []],
  ];
  for (const [args, expected] of cases) {
    const result = await lab(['create', ...args]);
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(result.reached[0].args, ['demo', 'one']);
    assert.deepEqual(result.reached[0].context, expected);
  }
});
