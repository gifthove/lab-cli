import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { main } from '../bin/lab.js';
import { createFakeRunner } from '../test-support/fake-runner.js';
import { checkRules, inspect } from '../test-support/protection.js';
import { balancedPolicy } from '../test-support/sbx-samples.js';

const json = (value) => ({ stdout: JSON.stringify(value) });
const sbx = (args, result) => ({ tool: 'sbx', args, result });

// Runs a command for a sandbox that exists, is protected and allows no hosts of its own yet.
async function lab(t, command, { file, env = {}, expectHosts = [], agent = 'claude' }) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'lab-cli-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const app = join(root, 'app');
  mkdirSync(app);
  mkdirSync(join(root, 'home'));
  const configPath = join(root, 'lab.config.json');
  if (file) writeFileSync(configPath, JSON.stringify(file));

  const list = sbx(['ls', '--json', '--no-input'], json([{ name: 'demo', agent, workspaces: [app] }]));
  const scripts = {
    create: [
      { tool: 'git', args: ['--version'] },
      list,
      sbx(['policy', 'ls', '--json', '--no-input'], json(balancedPolicy)),
      sbx(['secret', 'ls', '--service', 'anthropic', '-q', '--no-input']),
      list,
      inspect([app]),
      ...checkRules(),
      sbx(['policy', 'ls', 'demo', '--json', '--no-input'], json({ rules: [] })),
      ...expectHosts.map((host) => sbx(['policy', 'allow', 'network', '--sandbox', 'demo', host, '--no-input'])),
    ],
    run: [list, inspect([app]), ...checkRules(), sbx(['run', agent, '--name', 'demo'])],
  };
  const fake = createFakeRunner(file ? scripts[command] : []);
  const lines = [];
  const print = (line) => lines.push(line);
  const args = command === 'create' ? ['create', 'demo', app, '--no-speckit'] : ['run', 'demo'];
  const code = await main(args, { run: fake.run, configPath, env, getHome: () => join(root, 'home'), print, printError: print });
  fake.verify();
  return { code, notes: lines.filter((line) => line.includes('overridden by')), text: lines.join('\n') };
}

const file = { allowedHosts: ['a.example.com'], agent: 'claude' };

test('hosts in the file are allowed by create', async (t) => {
  const allowedHosts = ['a.example.com', 'added.example.com'];
  const { code, notes } = await lab(t, 'create', { file: { ...file, allowedHosts }, expectHosts: allowedHosts });
  assert.equal(code, 0);
  assert.deepEqual(notes, []);
});

test('create uses overrides and says so', async (t) => {
  const env = { LAB_ALLOWED_HOSTS: 'other.example.com', LAB_AGENT: 'custom' };
  const { code, notes } = await lab(t, 'create', { file, env, expectHosts: ['other.example.com'], agent: 'custom' });
  assert.equal(code, 0);
  assert.deepEqual(notes, [
    'NOTE  allowedHosts overridden by LAB_ALLOWED_HOSTS',
    'NOTE  agent overridden by LAB_AGENT',
  ]);
});

test('run mentions only the override it uses', async (t) => {
  const env = { LAB_ALLOWED_HOSTS: 'other.example.com', LAB_AGENT: 'custom' };
  const { code, notes } = await lab(t, 'run', { file, env, agent: 'custom' });
  assert.equal(code, 0);
  assert.deepEqual(notes, ['NOTE  agent overridden by LAB_AGENT']);
});

test('a missing file or an invalid override stops with exit 2 and a fix', async (t) => {
  const missing = await lab(t, 'run', {});
  assert.equal(missing.code, 2);
  assert.match(missing.text, /^Fix: .+$/m);

  const fake = createFakeRunner();
  const lines = [];
  const code = await main(['doctor'], { run: fake.run, env: { LAB_AGENT: '' }, printError: (line) => lines.push(line) });
  fake.verify();
  assert.equal(code, 2);
  assert.match(lines.join('\n'), /LAB_AGENT[^]*^Fix: .+$/m);
});
