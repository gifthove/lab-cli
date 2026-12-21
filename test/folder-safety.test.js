import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeProblems, isCredentialName, locationProblems, sameFolders, scanProblems } from '../src/domain/folder-safety.js';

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
  const names = ['.env', '.ENV', '.env.local', '.env.example', 'server.pem', 'Server.PEM', 'tls.key', 'id_rsa', 'ID_RSA', 'credentials.json', 'Credentials.JSON'];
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

test('describes every kind of problem, with all fixes on one line', () => {
  const kindsOfProblem = ['not-a-folder', 'home', 'root', 'unsupported-path', 'unreadable', 'credential-file', 'bad-exception'];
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
