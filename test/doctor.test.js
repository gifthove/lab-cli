import assert from 'node:assert/strict';
import { test } from 'node:test';
import { main } from '../bin/lab.js';
import { createFakeRunner } from '../test-support/fake-runner.js';
import { balancedPolicy, denyByDefault, fallbackOnlyPolicy, networkRule, sandboxes } from '../test-support/sbx-samples.js';

// Runs the real command from start to finish, with only the runner replaced.
async function doctor({ git = {}, list = {}, policy = {}, secrets = {} } = {}) {
  const calls = [
    { tool: 'git', args: ['--version'], result: git },
    { tool: 'sbx', args: ['ls', '--json', '--no-input'], result: { stdout: JSON.stringify(sandboxes), ...list } },
  ];
  if (list.found !== false) {
    calls.push(
      { tool: 'sbx', args: ['policy', 'ls', '--json', '--no-input'], result: { stdout: JSON.stringify(balancedPolicy), ...policy } },
      { tool: 'sbx', args: ['secret', 'ls', '--service', 'anthropic', '-q', '--no-input'], result: secrets },
    );
  }
  const fake = createFakeRunner(calls);
  const lines = [];
  const print = (line) => lines.push(line);
  const code = await main(['doctor'], { run: fake.run, env: {}, print, printError: print });
  fake.verify();
  return { code, text: lines.join('\n') };
}

test('a ready machine prints OK for every check and exits 0', async () => {
  const { code, text } = await doctor();
  assert.equal(code, 0);
  assert.equal(text, 'OK    sbx\nOK    git\nOK    node\nOK    sbx sign-in\nOK    network preset');
});

test('a missing git fails with a fix while other checks still report', async () => {
  const { code, text } = await doctor({ git: { found: false, code: null } });
  assert.equal(code, 1);
  assert.match(text, /^FAIL {2}git\n {6}Fix: .+$/m);
  assert.match(text, /^OK {4}network preset$/m);
});

test('a signed-out user gets the sign-in fix', async () => {
  const { code, text } = await doctor({ list: { code: 1 } });
  assert.equal(code, 1);
  assert.match(text, /^FAIL {2}sbx sign-in\n {6}Fix: run "sbx login"/m);
});

test('a stored credential warns and still exits 0', async () => {
  const { code, text } = await doctor({ secrets: { stdout: 'anthropic\n' } });
  assert.equal(code, 0);
  assert.match(text, /^WARN {2}.*Anthropic credential.*API key.*override your Claude subscription\n {6}Fix: .+$/m);
});

test('the Open network preset fails', async () => {
  const rules = [networkRule({ resources: ['**'] }), denyByDefault];
  const { code, text } = await doctor({ policy: { stdout: JSON.stringify({ rules }) } });
  assert.equal(code, 1);
  assert.match(text, /^FAIL {2}network preset\n {6}Fix: .*change it to Locked Down.*$/m);
});

test('denied by default passes without any preset rule, and no preset is named', async () => {
  const { code, text } = await doctor({ policy: { stdout: JSON.stringify(fallbackOnlyPolicy) } });
  assert.equal(code, 0);
  assert.match(text, /^OK {4}network preset$/m);
  assert.doesNotMatch(text, /Locked Down|Balanced/);
});

test('rules that are unreadable or deny nothing fail, and the fix recommends Locked Down', async () => {
  for (const policy of [{ code: 1 }, { stdout: 'text' }, { stdout: JSON.stringify({ rules: [networkRule()] }) }]) {
    const { code, text } = await doctor({ policy });
    assert.equal(code, 1);
    assert.match(text, /^FAIL {2}network preset\n {6}Fix: .*"sbx policy init deny-all".*$/m);
  }
});

test('a missing sbx fails every check that needs it', async () => {
  const { code, text } = await doctor({ list: { found: false, code: null } });
  assert.equal(code, 1);
  assert.equal(text.match(/^FAIL/gm).length, 4);
  assert.equal(text.match(/Fix: install Docker Sandboxes/g).length, 4);
});

test('an unreadable secret store fails', async () => {
  const { code, text } = await doctor({ secrets: { code: 1 } });
  assert.equal(code, 1);
  assert.match(text, /^FAIL {2}secret store$/m);
});

test('never prints output captured from sbx or git', async () => {
  const leak = { stdout: 'sk-private', stderr: 'sk-private' };
  for (const code of [0, 1]) {
    const result = { ...leak, code };
    const { text } = await doctor({ git: result, list: result, policy: result, secrets: result });
    assert.doesNotMatch(text, /sk-private/);
  }
});
