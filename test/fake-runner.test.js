import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFakeRunner } from '../test-support/fake-runner.js';

test('returns scripted results and records calls in order', async () => {
  const fake = createFakeRunner([
    { tool: 'git', args: ['--version'], result: { stdout: 'git version 2' } },
    { tool: 'sbx', args: ['ls'], result: { code: 1 } },
  ]);
  assert.equal((await fake.run('git', ['--version'])).stdout, 'git version 2');
  assert.equal((await fake.run('sbx', ['ls'])).code, 1);
  assert.deepEqual(fake.calls.map((call) => call.tool), ['git', 'sbx']);
  fake.verify();
});

test('fails on an unscripted call, even when the error is swallowed', async () => {
  const fake = createFakeRunner();
  await assert.rejects(fake.run('sbx', ['create']), /Unscripted call: sbx create/);
  assert.throws(() => fake.verify(), /unscripted/);
});

test('fails when a scripted call was never made', () => {
  assert.throws(() => createFakeRunner([{ tool: 'git' }]).verify(), /never made/);
});
