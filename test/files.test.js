import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { test } from 'node:test';
import { holdsHome, loadSettingsFile, resolveFolder, resolveHome, scanFolder } from '../src/infrastructure/files.js';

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
  writeFileSync(file, '{ "agent": fake-secret }');
  assert.throws(() => loadSettingsFile(file), (error) => {
    assert.ok(!`${error.message}${error.fix}`.includes('fake-secret'));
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

test('knows the home folder and its parents by identity', (t) => {
  const root = resolveFolder(temporaryFolder(t));
  const home = join(root, 'users', 'sam');
  mkdirSync(join(home, 'dev'), { recursive: true });
  mkdirSync(join(root, 'users', 'other'));
  assert.equal(holdsHome(home, home), true);
  assert.equal(holdsHome(join(root, 'users'), home), true);
  assert.equal(holdsHome(join(home, 'dev'), home), false);
  assert.equal(holdsHome(join(root, 'users', 'other'), home), false);
});

test('knows the home folder when it is reached by another path', () => {
  const home = join('/', 'users', 'sam');
  const alias = join('/', 'elsewhere', 'sam');
  // Stands in for a network path or second mount that leads to the same folder.
  const identify = (path) => (path === alias ? home : path);
  assert.equal(holdsHome(alias, home, identify), true);
  assert.equal(holdsHome(join('/', 'elsewhere', 'app'), home, identify), false);
});

test('does not treat folders without an identity as the same', () => {
  assert.equal(holdsHome(join('/', 'a'), join('/', 'b'), () => null), false);
});

test('resolves the home folder, or stops with a fix', (t) => {
  const folder = temporaryFolder(t);
  assert.equal(resolveHome(() => folder), realpathSync.native(folder));
  const unusable = [
    () => {
      throw new Error('no home');
    },
    () => '',
    () => '.',
    () => join(folder, 'missing'),
  ];
  for (const getHome of unusable) {
    assert.throws(() => resolveHome(getHome), (error) => error.exitCode === 1 && /^set HOME[^\n]+$/.test(error.fix));
  }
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

const repositoriesIn = (folder) =>
  scanFolder(folder).repositories.map(({ kind, path, data }) => [kind, path, data]).sort((a, b) => a[1].localeCompare(b[1]));

test('finds the repository at the top and a submodule that points into it', (t) => {
  const folder = resolveFolder(temporaryFolder(t));
  addFiles(folder, {
    '.git/HEAD': '',
    '.git/modules/lib/HEAD': '',
    '.git/modules/lib/objects/x': '',
    '.git/modules/lib/refs/x': '',
    'lib/.git': 'gitdir: ../.git/modules/lib\n',
  });
  assert.deepEqual(repositoriesIn(folder), [
    ['folder', '.git', join(folder, '.git')],
    ['pointer', 'lib/.git', join(folder, '.git', 'modules', 'lib')],
  ]);
});

test('finds nested, linked and bare repositories, in any letter case', (t) => {
  const main = resolveFolder(temporaryFolder(t));
  addFiles(main, { '.git/worktrees/tree/HEAD': '' });
  const folder = resolveFolder(temporaryFolder(t));
  addFiles(folder, {
    '.git': `gitdir: ${join(main, '.git', 'worktrees', 'tree')}`,
    'broken/.git': 'gitdir: ../missing',
    'odd/.git': 'text',
    'nested/.GIT/config': '',
    'store/HEAD': '',
    'store/objects/x': '',
    'store/refs/x': '',
    'not-a-store/HEAD': '',
  });
  mkdirSync(join(folder, 'linked'));
  linkFolder(join(main, '.git'), join(folder, 'linked', '.git'));
  assert.deepEqual(repositoriesIn(folder), [
    ['pointer', '.git', join(main, '.git', 'worktrees', 'tree')],
    ['pointer', 'broken/.git', null],
    ['link', 'linked/.git', null],
    ['folder', 'nested/.GIT', join(folder, 'nested', '.GIT')],
    ['pointer', 'odd/.git', null],
    ['bare', 'store', join(folder, 'store')],
  ]);
});

test('a pointer that leads through a link gives the real folder', (t) => {
  const outside = resolveFolder(temporaryFolder(t));
  const folder = resolveFolder(temporaryFolder(t));
  addFiles(folder, { '.git/HEAD': '', 'lib/.git': 'gitdir: ../way-out' });
  linkFolder(outside, join(folder, 'way-out'));
  assert.deepEqual(repositoriesIn(folder)[1], ['pointer', 'lib/.git', outside]);
});

// Windows removes ".." before it follows links, and so does Git there.
const lexical = process.platform === 'win32' && 'Windows does not follow links before ".."';
test('a pointer cannot use a link and ".." to look like a submodule', { skip: lexical }, (t) => {
  const outside = resolveFolder(temporaryFolder(t));
  addFiles(outside, { 'sub/x': '', '.git/modules/lib/HEAD': '' });
  const folder = resolveFolder(temporaryFolder(t));
  addFiles(folder, { '.git/modules/lib/HEAD': '', 'lib/.git': 'gitdir: ../way/../.git/modules/lib' });
  linkFolder(join(outside, 'sub'), join(folder, 'way'));
  assert.deepEqual(repositoriesIn(folder)[1], ['pointer', 'lib/.git', join(outside, '.git', 'modules', 'lib')]);
});
