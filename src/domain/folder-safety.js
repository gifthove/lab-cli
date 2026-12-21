import { posix, win32 } from 'node:path';
import { printable } from './failure.js';

// Problems are { kind, path }. Each kind has a reason and a fix.
const KINDS = {
  'not-a-folder': ['is missing or is not a folder', 'check the folder path'],
  home: ['is your home folder or contains it', 'mount a project folder inside your home folder instead'],
  root: ['is the root of a drive, or holds one', 'mount a project folder instead of a whole drive'],
  'unsupported-path': ['contains ":", which sbx reads as an option', 'rename the folder without ":"'],
  unreadable: ['could not be checked', 'make it readable, or move it out of the folder'],
  'credential-file': [
    'looks like a credential file',
    'move credential files out of the folder, or list each exact path in its .labignore if it is safe to share',
  ],
  'bad-exception': ['is not an exact file path', 'use exact paths such as config/.env.example, without wildcards'],
  'linked-checkout': ['keeps its Git data outside the folder', 'use the main checkout of this repository instead'],
  'other-repository': [
    'is a Git repository that lab-cli cannot protect',
    'move nested, linked and bare Git repositories out of the project folder',
  ],
  overlap: ['overlaps a project folder', 'use a separate folder with --read, or leave out --read'],
};

// Returns a line for each problem and one line with every fix that applies.
export function describeProblems(problems) {
  return {
    lines: problems.map(({ kind, path }) => `${printable(path)} ${KINDS[kind][0]}`),
    fix: [...new Set(problems.map(({ kind }) => KINDS[kind][1]))].join('; '),
  };
}

// Checks where a folder is. `path` and `home` must be absolute, with links resolved.
export function locationProblems(path, { home, platform }) {
  const problem = (kind) => [{ kind, path }];
  if (isRoot(path, platform)) return problem('root');
  if (contains(path, home, platform)) return problem('home');
  // sbx reads "folder:option", so a colon is only safe in a Windows drive such as C:
  const withoutDrive = platform === 'win32' ? path.replace(/^[a-z]:/i, '') : path;
  return withoutDrive.includes(':') ? problem('unsupported-path') : [];
}

// Checks what is inside a folder. Paths are relative to it and use "/".
export function scanProblems({ credentialFiles, unreadable, labignore }) {
  const { accepted, badLines } = parseLabignore(labignore);
  return [
    ...unreadable.map((path) => ({ kind: 'unreadable', path })),
    // The line number is enough. Its text could be something private.
    ...badLines.map((line) => ({ kind: 'bad-exception', path: `.labignore:${line}` })),
    ...credentialFiles.filter((path) => !accepted.has(path)).map((path) => ({ kind: 'credential-file', path })),
  ];
}

// A context folder is one that the agent can only read. It must be separate from every project folder.
export function overlapProblems(context, folders, platform) {
  return context.filter((path) => folders.some((folder) => overlaps(path, folder, platform))).map((path) => ({ kind: 'overlap', path }));
}

// Finds the context folders among a sandbox's mounts, which are { host, target, readOnly, added }.
export function contextFolders(mounts, platform) {
  const { join } = platform === 'win32' ? win32 : posix;
  const isGitData = ({ host }) => mounts.some((mount) => !mount.readOnly && samePath(join(mount.host, '.git'), host, platform));
  return mounts.filter((mount) => mount.added && mount.readOnly && !isGitData(mount));
}

// True if the agent can change every project folder, and can only read exactly the context folders.
export function sameAccess(mounts, { folders, context }, platform) {
  const readable = contextFolders(mounts, platform).map(({ host }) => host);
  const writable = mounts.filter((mount) => !mount.readOnly).map(({ host }) => host);
  return (
    sameFolders(readable, context, platform) &&
    folders.every((folder) => writable.some((path) => samePath(path, folder, platform))) &&
    overlapProblems(context, writable, platform).length === 0
  );
}

// True if both lists hold the same folders, in any order. Ignores the .git mounts that lab-cli adds, and
// the ":ro" that sbx may show after a read-only folder.
export function sameFolders(first, second, platform) {
  const [a, b] = [first, second].map((folders) => new Set(withoutGitMounts(folders, platform).map((path) => comparable(path, platform))));
  return a.size === b.size && [...a].every((path) => b.has(path));
}

function withoutGitMounts(folders, platform) {
  const { join } = platform === 'win32' ? win32 : posix;
  const plain = folders.map((path) => path.replace(/:ro$/, ''));
  return plain.filter((path) => !plain.some((folder) => samePath(join(folder, '.git'), path, platform)));
}

export function isCredentialName(fileName) {
  const name = fileName.toLowerCase();
  return (
    ['.env', 'id_rsa', 'credentials.json', '.credentials.json'].includes(name) ||
    name.startsWith('.env.') ||
    name.endsWith('.pem') ||
    name.endsWith('.key')
  );
}

function isRoot(path, platform) {
  // A network share root may come with or without its final backslash.
  if (platform === 'win32') return [path, `${path}\\`].includes(win32.parse(`${path}\\`).root);
  // macOS keeps drives in /Volumes and /System/Volumes.
  return path === '/' || (platform === 'darwin' && /^(\/System|(\/System)?\/Volumes(\/[^/]+)?)$/i.test(path));
}

// True if `inner` is `outer` or is somewhere inside it.
export function contains(outer, inner, platform) {
  const { sep } = platform === 'win32' ? win32 : posix;
  return comparable(inner + sep, platform).startsWith(comparable(outer + sep, platform));
}

function overlaps(first, second, platform) {
  return contains(first, second, platform) || contains(second, first, platform);
}

export function samePath(first, second, platform) {
  return comparable(first, platform) === comparable(second, platform);
}

// Windows and macOS normally ignore letter case in paths.
function comparable(path, platform) {
  return platform === 'linux' ? path : path.toLowerCase();
}

function parseLabignore(text) {
  const accepted = new Set();
  const badLines = [];
  text.replace(/^\uFEFF/, '').split('\n').forEach((line, index) => {
    const entry = line.trim();
    if (entry === '' || entry.startsWith('#')) return;
    if (isExactPath(entry)) accepted.add(entry);
    else badLines.push(index + 1);
  });
  return { accepted, badLines };
}

function isExactPath(entry) {
  const hasEmptyOrDotPart = entry.split('/').some((part) => ['', '.', '..'].includes(part));
  return !hasEmptyOrDotPart && !/[*?\\]/.test(entry) && !/^[a-z]:/i.test(entry);
}
