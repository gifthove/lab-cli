import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { test } from 'node:test';
import { loadSettingsFile, resolveFolder, scanFolder } from '../src/infrastructure/files.js';

function temporaryFolder(t) {
  const folder = mkdtempSync(join(tmpdir(), 'lab-cli-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

const isConfigFailure = (mention) => (error) =>
  error.exitCode === 2 && mention.test(error.message) && error.fix.length > 0;

test('loads a settings file, with or without a byte order mark', (t) => {
  const file = join(temporaryFolder(t), 'lab.config.json');
  for (const prefix of ['', '\uFEFF']) {
    writeFileSync(file, `${prefix}{ "agent": "claude" }`);
    assert.deepEqual(loadSettingsFile(file), { agent: 'claude' });
  }
});

test('stops when the settings file is missing', (t) => {
  const file = join(temporaryFolder(t), 'lab.config.json');
  assert.throws(() => loadSettingsFile(file), isConfigFailure(/Cannot read/));
});

test('stops when the settings file is malformed, without showing its contents', (t) => {
  const file = join(temporaryFolder(t), 'lab.config.json');
  writeFileSync(file, '{ "agent": private-text }');
  assert.throws(() => loadSettingsFile(file), (error) => {
    assert.ok(!`${error.message}${error.fix}`.includes('private'));
    return isConfigFailure(/not valid JSON/)(error);
  });
});

function addFiles(folder, files) {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, name)), { recursive: true });
    writeFileSync(join(folder, name), text);
  }
}

// Junctions let Windows create folder links without extra rights. Other systems ignore the type.
const linkFolder = (target, path) => symlinkSync(target, path, 'junction');

test('resolves relative paths and links to the real folder', (t) => {
  const folder = temporaryFolder(t);
  mkdirSync(join(folder, 'project'));
  linkFolder(join(folder, 'project'), join(folder, 'link'));
  const expected = realpathSync.native(join(folder, 'project'));
  assert.equal(resolveFolder(join(folder, 'link')), expected);
  assert.equal(resolveFolder(join(folder, 'project', '..', 'project')), expected);
  const here = realpathSync.native('.');
  assert.equal(resolveFolder(relative(process.cwd(), here) || '.'), here);
});

test('returns null for something that is missing or not a folder', (t) => {
  const folder = temporaryFolder(t);
  addFiles(folder, { 'file.txt': '' });
  assert.equal(resolveFolder(join(folder, 'missing')), null);
  assert.equal(resolveFolder(join(folder, 'file.txt')), null);
});

test('finds credential files in nested, hidden and dependency folders', (t) => {
  const folder = temporaryFolder(t);
  addFiles(folder, {
    'readme.md': '',
    '.env': '',
    'config/deep/tls.key': '',
    '.hidden/id_rsa': '',
    'node_modules/pkg/test/cert.pem': '',
  });
  const { credentialFiles, unreadable, labignore } = scanFolder(folder);
  assert.deepEqual(credentialFiles, ['.env', '.hidden/id_rsa', 'config/deep/tls.key', 'node_modules/pkg/test/cert.pem']);
  assert.deepEqual(unreadable, []);
  assert.equal(labignore, '');
});

test('searches a folder named .env without flagging the folder', (t) => {
  const folder = temporaryFolder(t);
  addFiles(folder, { '.env/lib/cacert.pem': '' });
  assert.deepEqual(scanFolder(folder).credentialFiles, ['.env/lib/cacert.pem']);
});

test('flags links by name but does not follow them', (t) => {
  const outside = temporaryFolder(t);
  addFiles(outside, { 'secret.pem': '' });
  const folder = temporaryFolder(t);
  linkFolder(outside, join(folder, 'linked'));
  linkFolder(outside, join(folder, '.env'));
  linkFolder(folder, join(folder, 'loop'));
  assert.deepEqual(scanFolder(folder).credentialFiles, ['.env']);
});

test('reports folders it cannot read and keeps scanning', (t) => {
  const folder = temporaryFolder(t);
  addFiles(folder, { 'private/x.txt': '', 'z/.env': '' });
  const readFolder = (path, options) => {
    if (path.endsWith('private')) throw new Error('denied');
    return readdirSync(path, options);
  };
  const result = scanFolder(folder, readFolder);
  assert.deepEqual(result.unreadable, ['private']);
  assert.deepEqual(result.credentialFiles, ['z/.env']);
});

test('reads .labignore only from the top of the folder', (t) => {
  const folder = temporaryFolder(t);
  addFiles(folder, { '.labignore': '.env\n', 'sub/.labignore': 'other' });
  assert.equal(scanFolder(folder).labignore, '.env\n');
});

test('does not read a .labignore that is a link or a folder', (t) => {
  const folder = temporaryFolder(t);
  linkFolder(temporaryFolder(t), join(folder, '.labignore'));
  assert.deepEqual(scanFolder(folder).unreadable, ['.labignore']);
});
