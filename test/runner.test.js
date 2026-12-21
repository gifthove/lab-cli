import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { test } from 'node:test';
import { createRunner } from '../src/infrastructure/runner.js';

// Replaces child_process.spawn. `finish` decides how the fake process ends.
function fakeStart(finish) {
  const started = [];
  function start(command, args, options) {
    started.push({ command, args, options });
    const child = new EventEmitter();
    if (options.stdio !== 'inherit') {
      child.stdout = new PassThrough();
      child.stderr = new PassThrough();
    }
    setImmediate(() => finish(child));
    return child;
  }
  return { start, started };
}

const exitWith = (code) => (child) => child.emit('close', code);

test('passes arguments as a list without a shell', async () => {
  const { start, started } = fakeStart(exitWith(0));
  const run = createRunner({ start, platform: 'win32' });
  await run('sbx', ['create', 'claude', 'C:\\My Projects\\a & b']);
  assert.equal(started[0].command, 'sbx');
  assert.deepEqual(started[0].args, ['create', 'claude', 'C:\\My Projects\\a & b']);
  assert.equal(started[0].options.shell, false);
});

test('captures output and the exit code', async () => {
  const { start } = fakeStart((child) => {
    child.stdout.write('out');
    child.stderr.write('err');
    setImmediate(() => child.emit('close', 3));
  });
  const result = await createRunner({ start })('git', ['--version']);
  assert.deepEqual(result, { found: true, code: 3, stdout: 'out', stderr: 'err' });
});

test('reports a program that is not installed', async () => {
  const { start } = fakeStart((child) => {
    child.emit('error', Object.assign(new Error('missing'), { code: 'ENOENT' }));
  });
  const result = await createRunner({ start })('sbx');
  assert.deepEqual(result, { found: false, code: null, stdout: '', stderr: '' });
});

test('reports a program that could not start or was ended by a signal', async () => {
  const denied = fakeStart((child) => {
    child.emit('error', Object.assign(new Error('denied'), { code: 'EACCES' }));
  });
  const deniedResult = await createRunner({ start: denied.start })('sbx');
  assert.deepEqual([deniedResult.found, deniedResult.code], [true, null]);

  const killed = fakeStart(exitWith(null));
  assert.equal((await createRunner({ start: killed.start })('sbx')).code, null);
});

test('interactive mode attaches the terminal and captures nothing', async () => {
  const { start, started } = fakeStart(exitWith(0));
  const result = await createRunner({ start })('sbx', ['run'], { interactive: true });
  assert.equal(started[0].options.stdio, 'inherit');
  assert.deepEqual([result.stdout, result.stderr], ['', '']);
});

test('Ctrl+C reaches only the interactive program, not lab-cli', async () => {
  const before = process.listenerCount('SIGINT');
  let during;
  const { start } = fakeStart((child) => {
    during = process.listenerCount('SIGINT');
    child.emit('close', 0);
  });
  await createRunner({ start })('sbx', ['run'], { interactive: true });
  assert.equal(during, before + 1);
  assert.equal(process.listenerCount('SIGINT'), before);
});

test('uses a shell for .cmd tools on Windows only', async () => {
  const windows = fakeStart(exitWith(0));
  await createRunner({ start: windows.start, platform: 'win32' })('az', ['account', 'show']);
  assert.equal(windows.started[0].command, 'az account show');
  assert.equal(windows.started[0].options.shell, true);

  for (const platform of ['darwin', 'linux']) {
    const other = fakeStart(exitWith(0));
    await createRunner({ start: other.start, platform })('az', ['account', 'show']);
    assert.equal(other.started[0].command, 'az');
    assert.equal(other.started[0].options.shell, false);
  }
});

test('refuses unsafe arguments for a shell and starts nothing', async () => {
  const { start, started } = fakeStart(exitWith(0));
  const run = createRunner({ start, platform: 'win32' });
  for (const arg of ['a b', 'a&b', '%PATH%', '"x"', 'a|b', 'a^b', 'a\nb', '']) {
    await assert.rejects(run('az', [arg]), /Unsafe shell argument/);
  }
  assert.equal(started.length, 0);
});

test('refuses tools that are not on the fixed list', async () => {
  const { start, started } = fakeStart(exitWith(0));
  await assert.rejects(createRunner({ start })('curl'), /Unknown tool/);
  assert.equal(started.length, 0);
});
