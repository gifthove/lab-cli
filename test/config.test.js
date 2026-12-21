import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveSettings, validateSandboxName, validateSettings } from '../src/domain/config.js';

const valid = { allowedHosts: ['api.anthropic.com'], agent: 'claude' };

function assertInvalid(action, mention) {
  assert.throws(action, (error) => {
    assert.equal(error.exitCode, 2);
    assert.match(error.message, mention);
    assert.ok(error.fix.length > 0);
    assert.ok(!error.fix.includes('\n'), 'the fix must be one line');
    return true;
  });
}

test('accepts valid settings', () => {
  const allowedHosts = ['claude.ai', '*.example.com', 'example.com:8443', 'localhost', '10.0.0.1'];
  assert.deepEqual(validateSettings({ allowedHosts, agent: 'my-agent2' }), {
    allowedHosts,
    agent: 'my-agent2',
  });
});

test('lowercases hosts', () => {
  assert.deepEqual(validateSettings({ ...valid, allowedHosts: ['Claude.AI'] }).allowedHosts, ['claude.ai']);
});

test('rejects anything that is not a settings object', () => {
  for (const raw of [null, [], 'text', 3]) assertInvalid(() => validateSettings(raw), /settings/);
});

test('rejects unknown settings by name', () => {
  assertInvalid(() => validateSettings({ ...valid, allowedHost: [] }), /allowedHost\b/);
});

test('rejects a missing, empty or non-list allowedHosts', () => {
  for (const allowedHosts of [undefined, [], 'claude.ai', {}]) {
    assertInvalid(() => validateSettings({ ...valid, allowedHosts }), /allowedHosts/);
  }
});

test('rejects invalid hosts', () => {
  const hosts = [
    '', ' ', 'https://claude.ai', 'claude.ai/path', '*', '**', '*.', 'a.*.com', '-a.com', 'a-.com',
    '--sandbox', 'a..com', 'a b.com', 'a,b', 'claude.ai\n', 'a.com:', 'a.com:0', 'a.com:65536', 7, null,
    `${'a'.repeat(64)}.com`,
  ];
  for (const host of hosts) {
    assertInvalid(() => validateSettings({ ...valid, allowedHosts: [host] }), /allowedHosts/);
  }
});

test('rejects duplicate hosts, ignoring letter case', () => {
  assertInvalid(() => validateSettings({ ...valid, allowedHosts: ['a.com', 'A.com'] }), /duplicate/);
});

test('rejects invalid agents', () => {
  for (const agent of [undefined, '', 'Claude', '2claude', '-claude', 'my agent', 'claude\n', 5]) {
    assertInvalid(() => validateSettings({ ...valid, agent }), /agent/);
  }
});

test('accepts valid sandbox names', () => {
  for (const name of ['demo', '1', 'my-demo-2', 'a'.repeat(63)]) {
    assert.equal(validateSandboxName(name), name);
  }
});

test('rejects invalid sandbox names', () => {
  for (const name of ['', '-demo', '--all', 'Demo', 'my demo', 'a/b', 'a_b', 'demo\n', 'a'.repeat(64)]) {
    assertInvalid(() => validateSandboxName(name), /sandbox name/);
  }
});

test('uses the file when no variable is set', () => {
  assert.deepEqual(resolveSettings(valid, { PATH: 'x' }), { ...valid, overridden: [] });
});

test('a variable replaces the whole value and is recorded', () => {
  assert.deepEqual(resolveSettings(valid, { LAB_ALLOWED_HOSTS: 'new.example.com, claude.ai' }), {
    allowedHosts: ['new.example.com', 'claude.ai'],
    agent: 'claude',
    overridden: ['allowedHosts'],
  });
  assert.deepEqual(resolveSettings(valid, { LAB_ALLOWED_HOSTS: 'a.com', LAB_AGENT: 'other' }), {
    allowedHosts: ['a.com'],
    agent: 'other',
    overridden: ['allowedHosts', 'agent'],
  });
});

test('rejects empty and invalid variables by name', () => {
  for (const hosts of ['', ' ', 'a.com,', 'https://a.com', 'a.com,a.com', '**']) {
    assertInvalid(() => resolveSettings(valid, { LAB_ALLOWED_HOSTS: hosts }), /LAB_ALLOWED_HOSTS/);
  }
  for (const agent of ['', 'Bad Agent']) {
    assertInvalid(() => resolveSettings(valid, { LAB_AGENT: agent }), /LAB_AGENT/);
  }
});

test('the file must be valid even when every setting is overridden', () => {
  assertInvalid(() => resolveSettings({}, { LAB_ALLOWED_HOSTS: 'a.com', LAB_AGENT: 'claude' }), /allowedHosts/);
});

test('refuses hosts whose access lab-cli sets itself, in the file and in the variable', () => {
  for (const host of ['github.com', 'API.github.com:443', '*.github.com', '*.com', 'x.ghe.com', 'mcp-proxy.anthropic.com', 'example.com:22']) {
    assertInvalid(() => validateSettings({ ...valid, allowedHosts: [host] }), /allowedHosts.*lab-cli sets/);
    assertInvalid(() => resolveSettings(valid, { LAB_ALLOWED_HOSTS: `a.com,${host}` }), /LAB_ALLOWED_HOSTS.*lab-cli sets/);
  }
});
