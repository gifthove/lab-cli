import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSandboxes, inspectMachine } from '../src/infrastructure/sbx.js';
import { createFakeRunner } from '../test-support/fake-runner.js';
import {
  addedRule, additionalWorkspaces, allowedAnswer, balancedPolicy, defaultDenial, denyByDefault, fallbackOnlyPolicy, inspected, networkRule, protectedMounts, ruleDenial, sandboxes,
} from '../test-support/sbx-samples.js';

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

const defaultFor = async (rules) => (await inspect({ policy: { stdout: JSON.stringify({ rules }) } })).networkDefault;

test('describes a ready machine', async () => {
  assert.deepEqual(await inspect(), {
    gitInstalled: true,
    sbxInstalled: true,
    signedIn: true,
    networkDefault: 'deny',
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
    networkDefault: null,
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

test('the rules that Balanced adds are not effectively open', async () => {
  assert.equal(await defaultFor(balancedPolicy.rules), 'deny');
  // Wildcards in the real Balanced rules.
  const resources = [
    '**.openai.com:443', '**.gcr.io:443', '**.pki.goog:80', '**.gvt1.com:443', 'crl*.digicert.com:80',
    '*.one.digicert.co.jp:80', '**.data.mcr.microsoft.com:443', 'dhi.io:80',
  ];
  assert.equal(await defaultFor([networkRule({ resources }), denyByDefault]), 'deny');
});

test('any machine-wide rule that is effectively open counts, even with a denial by default', async () => {
  const wide = ['**', '*', '**:443', '**:*', '*.*', '**.*', '**.com', '*.com:443', 'example.*', '0.0.0.0/0', '0.0.0.0/1', '0.0.0.0/0:443', '::/0'];
  for (const resource of wide) {
    const rule = networkRule({ resources: ['a.example.com', resource], provenance: { created_via: 'added' } });
    assert.equal(await defaultFor([...balancedPolicy.rules, rule]), 'open', resource);
  }
  const narrow = networkRule({ resources: ['10.0.0.0/8', '192.168.1.1/32', '*.example.com', '2001:db8::/32'] });
  assert.equal(await defaultFor([...balancedPolicy.rules, narrow]), 'deny');
});

test('denied by default is enough, with Locked Down or with no preset', async () => {
  assert.equal(await defaultFor(fallbackOnlyPolicy.rules), 'deny');
  const added = networkRule({ provenance: { created_via: 'added' } });
  assert.equal(await defaultFor([added, denyByDefault]), 'deny');
  assert.equal(await defaultFor([networkRule({ status: 'inactive' }), denyByDefault]), 'deny');
});

test('a denial that does not cover every TCP connection is not enough', async () => {
  for (const actions of [['net:connect:udp'], ['net:http:post'], [], undefined, 'net:connect:tcp']) {
    assert.equal(await defaultFor([networkRule(), { ...denyByDefault, actions }]), null, String(actions));
  }
  assert.equal(await defaultFor([{ ...denyByDefault, actions: ['net:connect:tcp'] }]), 'deny');
});

test('rules for one sandbox do not decide the default', async () => {
  const wide = networkRule({ resources: ['**'], applies_to: 'sandbox:demo', scope: 'sandbox:demo' });
  assert.equal(await defaultFor([...balancedPolicy.rules, wide]), 'deny');
  assert.equal(await defaultFor([networkRule(), { ...denyByDefault, applies_to: 'sandbox:demo' }]), null);
});

test('the default is unknown without an active deny-by-default rule or readable output', async () => {
  assert.equal(await defaultFor([networkRule()]), null);
  assert.equal(await defaultFor([]), null);
  assert.equal(await defaultFor([{ ...denyByDefault, status: 'inactive' }]), null);
  for (const rules of [undefined, [null], [{ ...denyByDefault, resources: undefined }]]) {
    assert.equal(await defaultFor(rules), null);
  }
  assert.equal((await inspect({ policy: { code: 1 } })).networkDefault, null);
  assert.equal((await inspect({ policy: { stdout: 'text' } })).networkDefault, null);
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

test('creates a sandbox with a fixed, empty tool set and read-only repository data', async () => {
  const args = ['create', '--no-input', '--name', 'demo', '--static-mcp', 'none', 'claude', '/a b', '/c', '/a b/.git:ro', '/docs:ro'];
  const sandbox = { name: 'demo', agent: 'claude', folders: ['/a b', '/c'], readOnly: ['/a b/.git'], context: ['/docs'] };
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

const inspectDemo = (value, result) =>
  operate(['inspect', 'demo', '--json', '--no-input'], { stdout: JSON.stringify(value), ...result }, (sandboxes) => sandboxes.inspect('demo'));

test('reads the mounts and tools of a sandbox', async () => {
  assert.deepEqual(await inspectDemo(inspected), {
    mounts: [
      { host: 'C:\\work\\app', target: '/c/work/app', readOnly: false, added: false },
      { host: 'C:\\state\\agent-skills', target: '/home/agent/.claude/skills', readOnly: true, added: false },
    ],
    fixedTools: false,
    toolServers: [],
  });
  const fixed = await inspectDemo({ ...inspected, mcp_mode: 'static', mcp_servers: ['one', { name: 'two' }, 3] });
  assert.equal(fixed.fixedTools, true);
  assert.deepEqual(fixed.toolServers, ['one', 'two', '<server>']);
});

test('stops when the description of a sandbox is not recognized', async () => {
  const [mount] = inspected.host_mounts;
  const changes = [
    { name: 'other' },
    { mcp_mode: undefined },
    { mcp_mode: 'private' },
    { mcp_servers: null },
    { runtime_mounts: undefined },
    { runtime_mounts: [{ anything: 'private' }] },
    { host_mounts: undefined },
    { host_mounts: [{ ...mount, read_only: 'false' }] },
    { host_mounts: [{ ...mount, host_path: undefined }] },
    { host_mounts: [null] },
    { additional_workspaces: 'private' },
    { additional_workspaces: [null] },
    { additional_workspaces: [{ path: 'C:\\work\\app' }] },
    { additional_workspaces: [{ dir: 'C:\\not\\mounted' }] },
  ];
  for (const change of changes) {
    await assert.rejects(inspectDemo({ ...inspected, ...change }), isFailure, JSON.stringify(change));
  }
  for (const stdout of ['', '{"name": "demo", "host_', 'null', 'private']) {
    await assert.rejects(inspectDemo(null, { stdout }), isFailure, stdout);
  }
  await assert.rejects(inspectDemo(inspected, { code: 1 }), isFailure);
});

const WEB = { method: 'POST', url: 'https://api.github.com/graphql' };
const webArgs = ['policy', 'check', 'http', '--sandbox', 'demo', '--json', '--method', 'POST', WEB.url, '--no-input'];
const decide = (value, result) =>
  operate(webArgs, { stdout: JSON.stringify(value), ...result }, (sandboxes) => sandboxes.decide('demo', WEB));

test('asks what sbx decides for a request, and tells a rule from the default', async () => {
  assert.equal(await decide(allowedAnswer), 'allow');
  assert.equal(await decide(ruleDenial), 'deny');
  assert.equal(await decide({ ...ruleDenial, deny_kind: undefined }), 'deny');
  assert.equal(await decide(defaultDenial), 'default-deny');
  // The exit code for a denied request is not documented, so the answer alone counts.
  assert.equal(await decide(ruleDenial, { code: 1 }), 'deny');
  const args = ['policy', 'check', 'network', '--sandbox', 'demo', '--json', 'github.com:22', '--no-input'];
  const result = { stdout: JSON.stringify(defaultDenial) };
  assert.equal(await operate(args, result, (sandboxes) => sandboxes.decide('demo', { address: 'github.com:22' })), 'default-deny');
});

test('an answer that is not recognized is never taken as a decision', async () => {
  const answers = [
    null,
    {},
    { ...allowedAnswer, allowed: 'true' },
    { ...allowedAnswer, context: 'sandbox:other' },
    { ...ruleDenial, rule: undefined, deny_kind: undefined },
  ];
  for (const answer of answers) await assert.rejects(decide(answer), isFailure, JSON.stringify(answer));
  for (const stdout of ['', '{"allowed": tr', 'private']) await assert.rejects(decide(null, { stdout }), isFailure, stdout);
  await assert.rejects(decide(null, { found: false, code: null, stdout: '' }), isFailure);
});

test('adds a rule for one sandbox only', async () => {
  const cases = [
    [{ decision: 'deny', host: 'github.com', methods: 'ANY', path: '/x/**' }, ['deny', 'github.com', '--method', 'ANY', '--path', '/x/**']],
    [{ decision: 'deny', host: 'github.com', methods: 'ANY', query: 'a=b' }, ['deny', 'github.com', '--method', 'ANY', '--query', 'a=b']],
    [{ decision: 'allow', host: '**.github.com', methods: 'GET,HEAD' }, ['allow', '**.github.com', '--method', 'GET,HEAD']],
    [{ decision: 'deny', host: 'github.com:22' }, ['deny', 'github.com:22']],
  ];
  for (const [rule, [decision, ...rest]] of cases) {
    const args = ['policy', decision, 'network', '--sandbox', 'demo', ...rest, '--no-input'];
    await operate(args, {}, (sandboxes) => sandboxes.addRule('demo', rule));
    await assert.rejects(operate(args, { code: 1, stderr: 'private' }, (sandboxes) => sandboxes.addRule('demo', rule)), isFailure);
  }
});

test('tells the folders that were added from those of sbx itself', async () => {
  const { mounts } = await inspectDemo({ ...inspected, host_mounts: protectedMounts, additional_workspaces: additionalWorkspaces });
  assert.deepEqual(mounts.map((mount) => mount.added), [false, true, false]);
});

test('passes instructions to the agent as one option after its own', async () => {
  const start = (args, sandbox) => operate(args, {}, (sandboxes) => sandboxes.start({ name: 'demo', agent: 'claude', ...sandbox }));
  await start(['run', 'claude', '--name', 'demo'], {});
  const text = 'Read these: /a b; /c';
  await start(['run', 'claude', '--name', 'demo', '--', '--append-system-prompt', text], { instructions: text });
});
