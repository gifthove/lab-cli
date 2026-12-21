import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { planSetup, scriptsWithWindowsEndings } from '../src/domain/speckit.js';
import { addFile, loadSpecKit, readSetup, removeLeftovers } from '../src/infrastructure/speckit.js';

const VERSION_FILE = '.specify/init-options.json';
const TEMPLATE = '.specify/templates/plan-template.md';
const CONSTITUTION = '.specify/memory/constitution.md';
const SKILL = '.claude/skills/speckit-plan/SKILL.md';
const version = (value) => JSON.stringify({ speckit_version: value });
const provided = new Map([
  [VERSION_FILE, version('1.5.1')],
  [SKILL, 'skill\n'],
  [CONSTITUTION, 'constitution\n'],
  [TEMPLATE, 'template\n'],
]);
const plan = (existing, blocked = []) => planSetup(provided, { existing: new Map(Object.entries(existing)), blocked });
const complete = Object.fromEntries(provided);

function temporaryFolder(t) {
  const folder = realpathSync.native(mkdtempSync(join(tmpdir(), 'lab-cli-')));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

// Junctions let this work on Windows without special rights.
const linkFolder = (target, path) => symlinkSync(target, path, 'junction');

test('the bundle is complete and matches the hashes Spec Kit recorded', () => {
  const bundle = loadSpecKit();
  assert.equal(bundle.size, 30);
  for (const name of ['claude', 'speckit']) {
    const { version, files } = JSON.parse(bundle.get(`.specify/integrations/${name}.manifest.json`));
    assert.equal(version, JSON.parse(bundle.get(VERSION_FILE)).speckit_version);
    for (const [path, hash] of Object.entries(files)) {
      assert.equal(createHash('sha256').update(bundle.get(path) ?? '').digest('hex'), hash, path);
    }
  }
});

test('an absent setup needs every file, with the version last', () => {
  const { version, missing, kept, blocked, otherVersion } = plan({});
  assert.equal(version, '1.5.1');
  assert.deepEqual([...missing].sort(), [...provided.keys()].sort());
  assert.equal(missing.at(-1), VERSION_FILE);
  assert.deepEqual([kept, blocked, otherVersion], [[], [], null]);
});

test('a complete setup needs nothing', () => {
  assert.deepEqual(plan(complete), { version: '1.5.1', otherVersion: null, missing: [], kept: [], blocked: [] });
});

test('keeps files that differ, and does not mention the constitution', () => {
  const { missing, kept } = plan({ ...complete, [SKILL]: 'mine', [TEMPLATE]: 'mine', [CONSTITUTION]: 'mine' });
  assert.deepEqual(missing, []);
  assert.deepEqual(kept.sort(), [SKILL, TEMPLATE].sort());
});

test('line endings and timestamps do not count as differences', () => {
  const record = (time) => `{\n  "installed_at": "${time}"\n}\n`;
  const ours = new Map([...provided, [TEMPLATE, record('2026-12-21T05:40:21.842686+00:00')]]);
  const theirs = record('2025-01-02T03:04:05.000001+00:00').replaceAll('\n', '\r\n');
  const existing = new Map([...provided, [TEMPLATE, theirs]]);
  assert.deepEqual(planSetup(ours, { existing, blocked: [] }).kept, []);
});

test('leaves a different or unknown version alone, even if paths are blocked', () => {
  const cases = [
    [version('1.4.0'), '1.4.0'],
    [version(''), 'unknown'],
    [version(3), 'unknown'],
    ['null', 'unknown'],
    ['not json', 'unknown'],
  ];
  for (const [text, otherVersion] of cases) {
    const result = plan({ [VERSION_FILE]: text }, ['.claude']);
    assert.deepEqual(result, { version: '1.5.1', otherVersion, missing: [], kept: [], blocked: [] }, text);
  }
});

test('without a version file, finishes our setup but leaves files it does not recognize', () => {
  const { [VERSION_FILE]: _, ...interrupted } = complete;
  assert.deepEqual(plan(interrupted).missing, [VERSION_FILE]);
  assert.equal(plan({ [CONSTITUTION]: 'mine' }).otherVersion, null);
  assert.deepEqual(plan({ [SKILL]: 'mine' }).kept, [SKILL]);
  assert.equal(plan({ [TEMPLATE]: 'older' }).otherVersion, 'unknown');
});

test('reports blocked paths when the setup is ours', () => {
  assert.deepEqual(plan({}, ['.claude']).blocked, ['.claude']);
});

test('reads only the files that exist', (t) => {
  const folder = temporaryFolder(t);
  mkdirSync(join(folder, '.specify/templates'), { recursive: true });
  writeFileSync(join(folder, TEMPLATE), 'mine');
  assert.deepEqual(readSetup(folder, [TEMPLATE, SKILL]), { existing: new Map([[TEMPLATE, 'mine']]), blocked: [], notRunnable: [] });
});

test('reports a folder in place of a file, and a file in place of a folder', (t) => {
  const folder = temporaryFolder(t);
  mkdirSync(join(folder, TEMPLATE), { recursive: true });
  writeFileSync(join(folder, '.claude'), '');
  const { existing, blocked } = readSetup(folder, [TEMPLATE, SKILL]);
  assert.equal(existing.size, 0);
  assert.deepEqual(blocked, [TEMPLATE, SKILL]);
});

test('follows links inside the project but not outside it', (t) => {
  const [folder, outside] = [temporaryFolder(t), temporaryFolder(t)];
  mkdirSync(join(folder, 'shared'));
  linkFolder(join(folder, 'shared'), join(folder, '.claude'));
  linkFolder(outside, join(folder, '.specify'));
  assert.deepEqual(readSetup(folder, [SKILL, TEMPLATE]).blocked, [TEMPLATE]);
  addFile(folder, SKILL, 'skill');
  assert.equal(readFileSync(join(folder, 'shared/skills/speckit-plan/SKILL.md'), 'utf8'), 'skill');
  assert.throws(() => addFile(folder, TEMPLATE, 'template'));
  assert.equal(existsSync(join(outside, 'templates')), false);
});

test('reports a link that leads nowhere', (t) => {
  const folder = temporaryFolder(t);
  linkFolder(join(folder, 'gone'), join(folder, '.claude'));
  assert.deepEqual(readSetup(folder, [SKILL]).blocked, [SKILL]);
});

test('adds files, never replaces one, and removes a partly written one', (t) => {
  const folder = temporaryFolder(t);
  addFile(folder, TEMPLATE, 'template');
  assert.throws(() => addFile(folder, TEMPLATE, 'other'));
  assert.equal(readFileSync(join(folder, TEMPLATE), 'utf8'), 'template');

  const fail = (file) => {
    writeFileSync(file, 'par');
    throw new Error('disk full');
  };
  assert.throws(() => addFile(folder, SKILL, 'skill', fail), /disk full/);
  assert.equal(existsSync(join(folder, SKILL)), false);
});

test('a file appears under its name only once it is complete', (t) => {
  const folder = temporaryFolder(t);
  addFile(folder, TEMPLATE, 'template', (file) => {
    assert.equal(existsSync(join(folder, TEMPLATE)), false);
    writeFileSync(file, 'template');
  });
  // What a run that was killed partway leaves behind.
  const other = '.specify/templates/spec-template.md';
  writeFileSync(join(folder, `${other}.lab-cli-tmp`), 'par');
  addFile(folder, other, 'whole');
  assert.equal(readFileSync(join(folder, other), 'utf8'), 'whole');
  assert.deepEqual(readdirSync(join(folder, '.specify/templates')).sort(), ['plan-template.md', 'spec-template.md']);
});

test('removes only leftovers of its own, and only inside the project', (t) => {
  const [folder, outside] = [temporaryFolder(t), temporaryFolder(t)];
  for (const name of ['a.md', 'a.md.lab-cli-tmp', 'other.lab-cli-tmp']) writeFileSync(join(folder, name), '');
  writeFileSync(join(outside, 'b.md.lab-cli-tmp'), '');
  linkFolder(outside, join(folder, 'linked'));
  removeLeftovers(folder, ['a.md', 'linked/b.md', 'missing/c.md']);
  assert.deepEqual(readdirSync(folder).sort(), ['a.md', 'linked', 'other.lab-cli-tmp']);
  assert.deepEqual(readdirSync(outside), ['b.md.lab-cli-tmp']);
});

test('works where hard links are not supported, and still never replaces a file', (t) => {
  const folder = temporaryFolder(t);
  const link = () => {
    throw Object.assign(new Error('not supported'), { code: 'EPERM' });
  };
  addFile(folder, TEMPLATE, 'template', writeFileSync, link);
  assert.equal(readFileSync(join(folder, TEMPLATE), 'utf8'), 'template');
  const interrupt = (file) => {
    writeFileSync(file, 'ours');
    writeFileSync(join(folder, 'late.md'), 'mine');
  };
  for (const tryLink of [link, undefined]) {
    rmSync(join(folder, 'late.md'), { force: true });
    assert.throws(() => addFile(folder, 'late.md', 'ours', interrupt, tryLink));
    assert.equal(readFileSync(join(folder, 'late.md'), 'utf8'), 'mine');
  }
  assert.deepEqual(readdirSync(folder).sort(), ['.specify', 'late.md']);
});

test('finds only shell scripts with Windows line endings', () => {
  const existing = new Map([['a.sh', 'x\r\n'], ['b.sh', 'x\n'], ['c.md', 'x\r\n']]);
  assert.deepEqual(scriptsWithWindowsEndings(existing), ['a.sh']);
});

test('scripts can be run', { skip: process.platform === 'win32' && 'Windows has no execute permission' }, (t) => {
  const folder = temporaryFolder(t);
  addFile(folder, 'a/run.sh', '#!/bin/sh\n');
  addFile(folder, 'a/note.md', '');
  assert.ok(statSync(join(folder, 'a/run.sh')).mode & 0o100);
  assert.equal(statSync(join(folder, 'a/note.md')).mode & 0o111, 0);
});
