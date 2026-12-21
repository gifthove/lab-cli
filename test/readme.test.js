import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { main } from '../bin/lab.js';

// Every line in the README's code blocks that starts lab-cli, with example values for <name> and [options].
function commands() {
  const text = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  const blocks = [...text.matchAll(/^ *```\w*\n([^]*?)^ *```$/gm)].map(([, block]) => block);
  return blocks
    .flatMap((block) => block.split('\n'))
    .map((line) => /^ *(?:lab(?:\.cmd)?|node \S+lab\.js) (.+)$/.exec(line)?.[1])
    .filter(Boolean)
    .map((args) => args.replace(/<[^>]+>/g, 'demo').replace(/\[more folders\]/, 'other').replace(/[[\]]/g, '').split(' '));
}

test('lab-cli accepts every command in the README', async () => {
  const reached = new Set();
  const record = (name) => async () => {
    reached.add(name);
    return 0;
  };
  const replaced = { doctor: record('doctor'), create: record('create'), run: record('run') };
  for (const args of commands()) {
    let error = '';
    const code = await main(args, { commands: replaced, env: {}, print() {}, printError: (line) => (error += line) });
    assert.equal(code, 0, `lab ${args.join(' ')}: ${error}`);
  }
  assert.deepEqual([...reached].sort(), ['create', 'doctor', 'run']);
});

test('the README starts new projects in their own folder, with a repository before the sandbox', () => {
  const text = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  const steps = ['mkdir my-app', 'cd my-app', 'git init', 'lab create my-app .', 'lab run my-app'];
  const places = steps.map((step) => text.search(new RegExp(`^ *${step.replaceAll('.', '\\.')}$`, 'm')));
  assert.ok(places.every((place) => place > 0), places.join());
  assert.deepEqual(places, [...places].sort((a, b) => a - b));
});
