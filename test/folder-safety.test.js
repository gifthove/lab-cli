import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contextFolders, describeProblems, isCredentialName, locationProblems, overlapProblems, sameAccess, sameFolders, scanProblems } from '../src/domain/folder-safety.js';

const windows = { home: 'C:\\Users\\sam', platform: 'win32' };
const mac = { home: '/Users/sam', platform: 'darwin' };
const linux = { home: '/home/sam', platform: 'linux' };
const kinds = (path, machine) => locationProblems(path, machine).map((problem) => problem.kind);

test('accepts ordinary project folders', () => {
  assert.deepEqual(kinds('C:\\Users\\sam\\dev\\app', windows), []);
  assert.deepEqual(kinds('D:\\work', windows), []);
  assert.deepEqual(kinds('/Users/sam/dev', mac), []);
  assert.deepEqual(kinds('/home/sam/..dev', linux), []);
  assert.deepEqual(kinds('/home/samantha', linux), []);
});

test('refuses the home folder and any folder that contains it', () => {
  assert.deepEqual(kinds('C:\\Users\\sam', windows), ['home']);
  assert.deepEqual(kinds('C:\\Users', windows), ['home']);
  assert.deepEqual(kinds('/Users', mac), ['home']);
  assert.deepEqual(kinds('/home/sam', linux), ['home']);
});

test('ignores letter case only where the file system does', () => {
  assert.deepEqual(kinds('c:\\users\\SAM', windows), ['home']);
  assert.deepEqual(kinds('/users/SAM', mac), ['home']);
  assert.deepEqual(kinds('/home/SAM', linux), []);
});

test('refuses drive and file system roots', () => {
  assert.deepEqual(kinds('C:\\', windows), ['root']);
  assert.deepEqual(kinds('D:\\', windows), ['root']);
  assert.deepEqual(kinds('\\\\server\\share\\', windows), ['root']);
  assert.deepEqual(kinds('\\\\server\\share', windows), ['root']);
  assert.deepEqual(kinds('\\\\server\\share\\app', windows), []);
  assert.deepEqual(kinds('/', mac), ['root']);
  for (const path of ['/Volumes', '/Volumes/USB', '/System', '/System/Volumes', '/System/Volumes/Data']) {
    assert.deepEqual(kinds(path, mac), ['root'], path);
  }
  assert.deepEqual(kinds('/Volumes/USB/app', mac), []);
  assert.deepEqual(kinds('/', linux), ['root']);
});

test('refuses paths sbx would read as mount options', () => {
  assert.deepEqual(kinds('/home/sam/app:ro', linux), ['unsupported-path']);
  assert.deepEqual(kinds('/Users/sam/a:b', mac), ['unsupported-path']);
});

test('recognizes credential names in any letter case', () => {
  const names = ['.env', '.ENV', '.env.local', '.env.example', 'server.pem', 'Server.PEM', 'tls.key', 'id_rsa', 'ID_RSA', 'credentials.json', 'Credentials.JSON', '.credentials.json', '.Credentials.json'];
  for (const name of names) assert.equal(isCredentialName(name), true, name);
  for (const name of ['.envrc', 'env', 'app.env.js', 'id_rsa.pub', 'monkey', 'pem', 'my-credentials.json', 'keys.js']) {
    assert.equal(isCredentialName(name), false, name);
  }
});

const scan = (changes) => scanProblems({ credentialFiles: [], unreadable: [], labignore: '', ...changes });

test('reports every credential file that is not listed', () => {
  assert.deepEqual(scan({ credentialFiles: ['.env', 'config/tls.key'], labignore: '.env\n' }), [
    { kind: 'credential-file', path: 'config/tls.key' },
  ]);
});

test('accepts listed files, ignoring blank lines, comments and Windows line endings', () => {
  const labignore = '\uFEFF# test fixtures\r\n\r\n.env\r\napp/[id]/.env\r\n';
  assert.deepEqual(scan({ credentialFiles: ['.env', 'app/[id]/.env'], labignore }), []);
});

test('an entry matches only its exact path and letter case', () => {
  const credentialFiles = ['a/.env', '.ENV'];
  assert.deepEqual(scan({ credentialFiles, labignore: '.env' }).map((problem) => problem.path), credentialFiles);
});

test('reports invalid entries by line number, without repeating their text', () => {
  const entries = ['/etc/x.pem', 'C:/x.pem', '../x.pem', 'a/../x.pem', '*.pem', 'a/?.key', 'certs/', './.env', 'a//b.key', 'a\\b.key'];
  for (const entry of entries) {
    assert.deepEqual(scan({ labignore: `# note\n${entry}` }), [{ kind: 'bad-exception', path: '.labignore:2' }], entry);
  }
});

test('reports content that could not be scanned', () => {
  assert.deepEqual(scan({ unreadable: ['private'] }), [{ kind: 'unreadable', path: 'private' }]);
});

test('compares folders without regard to order, and to letter case where the system ignores it', () => {
  assert.equal(sameFolders(['/a', '/b'], ['/b', '/a'], 'linux'), true);
  assert.equal(sameFolders(['/a'], ['/a', '/b'], 'linux'), false);
  assert.equal(sameFolders(['/a', '/b'], ['/a'], 'linux'), false);
  assert.equal(sameFolders(['/a'], ['/A'], 'linux'), false);
  assert.equal(sameFolders(['C:\\Work'], ['c:\\work'], 'win32'), true);
});

test('ignores the read-only .git mounts that lab-cli added when it compares folders', () => {
  assert.equal(sameFolders(['/a', '/a/.git:ro', '/b'], ['/a', '/b'], 'linux'), true);
  assert.equal(sameFolders(['/a', '/a/.git'], ['/a'], 'linux'), true);
  assert.equal(sameFolders(['C:\\Work', 'C:\\Work\\.git:ro'], ['C:\\Work'], 'win32'), true);
  assert.equal(sameFolders(['/a', '/b/.git:ro'], ['/a'], 'linux'), false);
});

test('describes every kind of problem, with all fixes on one line', () => {
  const kindsOfProblem = ['not-a-folder', 'home', 'root', 'unsupported-path', 'unreadable', 'credential-file', 'bad-exception',
    'linked-checkout', 'other-repository', 'overlap'];
  const problems = kindsOfProblem.map((kind) => ({ kind, path: `path-of-${kind}` }));
  const { lines, fix } = describeProblems(problems);
  assert.equal(lines.length, kindsOfProblem.length);
  lines.forEach((line, index) => assert.ok(line.includes(problems[index].path) && !line.includes('undefined'), line));
  assert.match(fix, /^[^\n]+$/);
  assert.doesNotMatch(fix, /undefined/);
});

test('a fix is given once, and file names cannot control the terminal', () => {
  const { lines, fix } = describeProblems([
    { kind: 'credential-file', path: 'a\u001b[2J\n.pem' },
    { kind: 'credential-file', path: 'b.pem' },
  ]);
  assert.doesNotMatch(lines[0], /[\u0000-\u001f]/);
  assert.equal(fix.match(/\.labignore/g).length, 1);
});

test('refuses a context folder that is, holds or is inside a project folder', () => {
  const overlaps = (context, platform) => overlapProblems([context], [platform === 'win32' ? 'C:\\dev\\app' : '/dev/app'], platform).length > 0;
  for (const path of ['/dev/app', '/dev/app/docs', '/dev']) assert.equal(overlaps(path, 'linux'), true, path);
  for (const path of ['/dev/app-2', '/dev/ap', '/dev/docs', '/dev/APP']) assert.equal(overlaps(path, 'linux'), false, path);
  assert.equal(overlaps('/DEV/App/docs', 'darwin'), true);
  for (const path of ['c:\\dev\\APP', 'C:\\dev\\app\\docs', 'C:\\dev']) assert.equal(overlaps(path, 'win32'), true, path);
  for (const path of ['C:\\dev\\app-2', 'D:\\dev\\app']) assert.equal(overlaps(path, 'win32'), false, path);
});

test('compares what the agent may read and change with what was asked for', () => {
  for (const [platform, root] of [['win32', 'C:\\dev\\'], ['darwin', '/dev/'], ['linux', '/dev/']]) {
    const slash = platform === 'win32' ? '\\' : '/';
    const mount = (name, readOnly, added = true) => ({ host: root + name, target: `/t/${name}`, readOnly, added });
    const app = mount('app', false, false);
    const git = mount(`app${slash}.git`, true);
    const [docs, notes] = [mount('docs', true), mount('notes', true)];
    const skills = { host: '/state/skills', target: '/home/agent/.claude/skills', readOnly: true, added: false };
    assert.deepEqual(contextFolders([app, git, skills, docs], platform), [docs]);

    const same = (mounts, folders, context) =>
      sameAccess([skills, ...mounts], { folders: folders.map((name) => root + name), context: context.map((name) => root + name) }, platform);
    assert.equal(same([app, git], ['app'], []), true);
    assert.equal(same([app, git, docs, notes], ['app'], ['notes', 'docs']), true);
    assert.equal(same([app, git, docs], ['app'], []), false, 'one more');
    assert.equal(same([app, git], ['app'], ['docs']), false, 'one less');
    assert.equal(same([app, mount('docs', false)], ['app'], ['docs']), false, 'context folder is writable');
    assert.equal(same([app, docs], ['app', 'docs'], []), false, 'project folder is read-only');
    assert.equal(same([{ ...app, readOnly: true }], ['app'], []), false, 'first project folder is read-only');
    assert.equal(same([app, docs, mount(`docs${slash}sub`, false)], ['app'], ['docs']), false, 'part of it is writable');
    assert.equal(same([app, docs], ['app'], ['DOCS']), platform !== 'linux', 'letter case');
  }
});
