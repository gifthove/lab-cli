import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSandboxes, inspectMachine } from '../src/infrastructure/sbx.js';
import { createFakeRunner } from '../test-support/fake-runner.js';
import { addedRule, balancedPolicy, denyByDefault, fallbackOnlyPolicy, networkRule, sandboxes } from '../test-support/sbx-samples.js';

const LIST = ['ls', '--json', '--no-input'];
const POLICY = ['policy', 'ls', '--json', '--no-input'];
const SECRETS = ['secret', 'ls', '--service', 'anthropic', '-q', '--no-input'];
const missing = { found: false, code: null };

async function inspect({ git = {}, list = {}, policy = {}, secrets = {} } = {}) {
  const fake = createFakeRunner([
    { tool: 'git', args: ['--version'], result: git },
    { tool: 'sbx', args: LIST, result: { stdout: JSON.stringify(sandboxes), ...list } },
    { tool: 'sbx', args: POLICY, result: { stdout: JSON.stringify(balancedPolicy), ...policy } },
    { tool: 'sbx', args: SECRETS, result: secrets },
  ]);
  const facts = await inspectMachine(fake.run);
  fake.verify(); // also proves that only the names-only secret listing is used
  return facts;
}

const presetFor = async (rules) => (await inspect({ policy: { stdout: JSON.stringify({ rules }) } })).networkPreset;

test('describes a ready machine', async () => {
  assert.deepEqual(await inspect(), {
    gitInstalled: true,
    sbxInstalled: true,
    signedIn: true,
    networkPreset: 'balanced',
    anthropicKeyStored: false,
  });
});

test('asks sbx nothing more when it is missing', async () => {
  const fake = createFakeRunner([
    { tool: 'git', args: ['--version'], result: missing },
    { tool: 'sbx', args: LIST, result: missing },
  ]);
  assert.deepEqual(await inspectMachine(fake.run), {
    gitInstalled: false,
    sbxInstalled: false,
    signedIn: null,
    networkPreset: null,
    anthropicKeyStored: null,
  });
  fake.verify();
});

test('is not signed in when sbx fails or its output is not a list', async () => {
  assert.equal((await inspect({ list: { code: 1 } })).signedIn, false);
  for (const stdout of ['', 'Please sign in', '{}', 'null']) {
    assert.equal((await inspect({ list: { stdout } })).signedIn, false, stdout);
  }
  assert.equal((await inspect({ list: { stdout: '[]' } })).signedIn, true);
});

test('recognizes Balanced by the rules it adds', async () => {
  assert.equal(await presetFor(balancedPolicy.rules), 'balanced');
  // Wildcards in the real Balanced rules.
  const resources = [
    '**.openai.com:443', '**.gcr.io:443', '**.pki.goog:80', '**.gvt1.com:443', 'crl*.digicert.com:80',
    '*.one.digicert.co.jp:80', '**.data.mcr.microsoft.com:443', 'dhi.io:80',
  ];
  assert.equal(await presetFor([networkRule({ resources }), denyByDefault]), 'balanced');
});

test('treats any machine-wide rule that is effectively open as Open', async () => {
  const wide = ['**', '*', '**:443', '**:*', '*.*', '**.*', '**.com', '*.com:443', 'example.*', '0.0.0.0/0', '0.0.0.0/1', '0.0.0.0/0:443', '::/0'];
  for (const resource of wide) {
    const rule = networkRule({ resources: ['a.example.com', resource], provenance: { created_via: 'added' } });
    assert.equal(await presetFor([...balancedPolicy.rules, rule]), 'open', resource);
  }
  const narrow = networkRule({ resources: ['10.0.0.0/8', '192.168.1.1/32', '*.example.com', '2001:db8::/32'] });
  assert.equal(await presetFor([...balancedPolicy.rules, narrow]), 'balanced');
});

test('the preset is unknown when nothing shows that one was chosen', async () => {
  assert.equal(await presetFor(fallbackOnlyPolicy.rules), null);
  const added = networkRule({ provenance: { created_via: 'added' } });
  assert.equal(await presetFor([added, denyByDefault]), null);
});

test('rules for one sandbox do not decide the preset', async () => {
  const wide = networkRule({ resources: ['**'], applies_to: 'sandbox:demo', scope: 'sandbox:demo' });
  assert.equal(await presetFor([...balancedPolicy.rules, wide]), 'balanced');
});

test('the preset is unknown without an active deny-by-default rule or readable output', async () => {
  assert.equal(await presetFor([networkRule()]), null);
  assert.equal(await presetFor([]), null);
  assert.equal(await presetFor([{ ...denyByDefault, status: 'inactive' }]), null);
  for (const rules of [undefined, [null], [{ ...denyByDefault, resources: undefined }]]) {
    assert.equal(await presetFor(rules), null);
  }
  assert.equal((await inspect({ policy: { code: 1 } })).networkPreset, null);
  assert.equal((await inspect({ policy: { stdout: 'text' } })).networkPreset, null);
});

test('recognizes a stored Anthropic credential by name', async () => {
  assert.equal((await inspect({ secrets: { stdout: 'anthropic\n' } })).anthropicKeyStored, true);
  assert.equal((await inspect({ secrets: { stdout: 'anthropic\r\nanthropic\r\n' } })).anthropicKeyStored, true);
  assert.equal((await inspect({ secrets: { stdout: '\n' } })).anthropicKeyStored, false);
  assert.equal((await inspect({ secrets: { stdout: 'something else' } })).anthropicKeyStored, null);
  assert.equal((await inspect({ secrets: { code: 1 } })).anthropicKeyStored, null);
});

// Calls one sandbox operation with a single scripted sbx call.
async function operate(args, result, action) {
  const fake = createFakeRunner([{ tool: 'sbx', args, result }]);
  try {
    return await action(createSandboxes(fake.run));
  } finally {
    fake.verify();
  }
}

const isFailure = (error) => error.exitCode === 1 && /^[^\n]+$/.test(error.fix) && !error.message.includes('private');
const find = (result, name = 'demo') => operate(LIST, result, (sandboxes) => sandboxes.find(name));

test('finds a sandbox by its exact name', async () => {
  const listed = { stdout: JSON.stringify(sandboxes) };
  assert.deepEqual(await find(listed), { name: 'demo', agent: 'claude', folders: ['C:\\work\\app'] });
  assert.equal(await find(listed, 'dem'), null);
  assert.equal(await find({ stdout: '[]' }), null);
});

test('stops when the sandbox list is not recognized', async () => {
  const outputs = ['private', '{}', '[null]', '[{}]', '[{"name":"demo"}]', '[{"name":"demo","agent":"claude","workspaces":[1]}]'];
  for (const stdout of outputs) await assert.rejects(find({ stdout }), isFailure, stdout);
  await assert.rejects(find({ code: 1, stdout: '[]', stderr: 'private' }), isFailure);
});

test('creates a sandbox with its agent and folders', async () => {
  const args = ['create', '--no-input', '--name', 'demo', 'claude', '/a b', '/c'];
  const sandbox = { name: 'demo', agent: 'claude', folders: ['/a b', '/c'] };
  await operate(args, {}, (sandboxes) => sandboxes.create(sandbox));
  await assert.rejects(operate(args, { code: 1, stderr: 'private' }, (sandboxes) => sandboxes.create(sandbox)), isFailure);
});

const allowed = (rules) =>
  operate(['policy', 'ls', 'demo', '--json', '--no-input'], { stdout: JSON.stringify({ rules }) }, (sandboxes) =>
    sandboxes.allowedHosts('demo'),
  );

test('lists only active allow rules that belong to the sandbox', async () => {
  assert.deepEqual(await allowed(balancedPolicy.rules), ['example.com']);
  const others = [
    { applies_to: 'sandbox:demo-2' },
    { decision: 'deny' },
    { status: 'inactive' },
    { resource_type: 'filesystem:read' },
    { actions: ['net:connect:udp'] },
  ];
  for (const changes of others) assert.deepEqual(await allowed([{ ...addedRule, ...changes }]), []);
  await assert.rejects(allowed(undefined), isFailure);
});

test('allows a host for one sandbox only', async () => {
  const args = ['policy', 'allow', 'network', '--sandbox', 'demo', 'example.com', '--no-input'];
  await operate(args, {}, (sandboxes) => sandboxes.allowHost('demo', 'example.com'));
  await assert.rejects(operate(args, { code: 1 }, (sandboxes) => sandboxes.allowHost('demo', 'example.com')), isFailure);
});
