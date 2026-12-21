import { lstatSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import { BAD_INPUT, failure } from '../domain/failure.js';
import { isCredentialName } from '../domain/folder-safety.js';

// Reads a settings file. The result still has to be validated.
export function loadSettingsFile(path) {
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    throw failure(`Cannot read ${path}`, 'restore lab.config.json in the lab-cli folder and check that you can read it', BAD_INPUT);
  }
  try {
    // Some Windows editors start files with a byte order mark, which JSON.parse rejects.
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw failure(`${path} is not valid JSON`, 'correct the JSON syntax in that file', BAD_INPUT);
  }
}

// Returns the absolute path with links resolved, or null if it is not a folder.
export function resolveFolder(path) {
  try {
    const real = realpathSync.native(path);
    return statSync(real).isDirectory() ? real : null;
  } catch {
    return null;
  }
}

export function canOpenFolder(path) {
  try {
    readdirSync(path);
    return true;
  } catch {
    return false;
  }
}

// Returns the real home folder. `getHome` is os.homedir, which can fail.
export function resolveHome(getHome) {
  let home = null;
  try {
    const path = getHome();
    if (isAbsolute(path)) home = resolveFolder(path);
  } catch {
    // Handled below, like a home folder that does not exist.
  }
  if (home === null) {
    throw failure('Could not find your home folder', 'set HOME (USERPROFILE on Windows) to your home folder, then rerun this command');
  }
  return home;
}

// True if `folder` is the home folder or one of its parents, even when its path looks different,
// as with a network path or a second mount.
export function holdsHome(folder, home, identify = fileIdentity) {
  const identity = identify(folder);
  if (identity === null) return false;
  for (let path = home; ; path = dirname(path)) {
    if (identify(path) === identity) return true;
    if (path === dirname(path)) return false;
  }
}

// Two paths with the same identity lead to the same folder. Some file systems do not provide one.
function fileIdentity(path) {
  const { dev, ino } = statSync(path, { bigint: true });
  return ino === 0n ? null : `${dev}:${ino}`;
}

// Searches every subfolder for credential-looking names and Git repositories. Links are reported by name,
// never followed. A repository is { kind, path, data }: `data` is the real folder with its history, or null.
export function scanFolder(root, readFolder = readdirSync) {
  const credentialFiles = [];
  const repositories = [];
  const unreadable = [];
  const pending = [''];
  while (pending.length > 0) {
    const folder = pending.pop();
    let entries;
    try {
      entries = readFolder(join(root, folder), { withFileTypes: true });
    } catch {
      unreadable.push(folder || '.');
      continue;
    }
    if (isBareRepository(folder, entries)) repositories.push({ kind: 'bare', path: folder || '.', data: join(root, folder) });
    for (const entry of entries) {
      const path = folder ? `${folder}/${entry.name}` : entry.name;
      if (isGitName(entry.name)) repositories.push(describeRepository(root, path, entry));
      if (entry.isDirectory()) pending.push(path);
      else if (isCredentialName(entry.name)) credentialFiles.push(path);
    }
  }
  const labignore = readLabignore(join(root, '.labignore'));
  if (labignore === null) unreadable.push('.labignore');
  return { credentialFiles: credentialFiles.sort(), repositories, unreadable, labignore: labignore ?? '' };
}

// Windows and macOS treat .GIT as .git.
function isGitName(name) {
  return name.toLowerCase() === '.git';
}

// Everything inside a .git folder belongs to the repository that is reported for that folder.
function isBareRepository(folder, entries) {
  const names = entries.map((entry) => entry.name.toLowerCase());
  return ['head', 'objects', 'refs'].every((name) => names.includes(name)) && !folder.split('/').some(isGitName);
}

function describeRepository(root, path, entry) {
  if (entry.isDirectory()) return { kind: 'folder', path, data: join(root, path) };
  if (!entry.isFile()) return { kind: 'link', path, data: null };
  return { kind: 'pointer', path, data: readPointer(join(root, path)) };
}

// A .git file holds "gitdir: <path>". The path is not simplified first, because that would skip over links in it.
function readPointer(file) {
  try {
    const target = /^gitdir: (.+?)\r?\n?$/.exec(readFileSync(file, 'utf8'))?.[1];
    if (target === undefined) return null;
    return resolveFolder(isAbsolute(target) ? target : `${dirname(file)}/${target}`);
  } catch {
    return null;
  }
}

// Returns '' if there is no file, or null if it cannot be used. A link could point at a private file.
function readLabignore(path) {
  try {
    return lstatSync(path).isFile() ? readFileSync(path, 'utf8') : null;
  } catch (error) {
    return error.code === 'ENOENT' ? '' : null;
  }
}
