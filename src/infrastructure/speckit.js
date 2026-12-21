import { closeSync, constants, copyFileSync, linkSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const LEFTOVER = '.lab-cli-tmp';
const BUNDLE = fileURLToPath(new URL('../../speckit/files', import.meta.url));

// Returns the Spec Kit files lab-cli ships, as a map from project path to text. Stored names use
// "dot-" for a leading dot, so that Claude Code and Git do not apply them to lab-cli itself.
export function loadSpecKit() {
  const names = readdirSync(BUNDLE, { recursive: true }).filter((name) => statSync(join(BUNDLE, name)).isFile());
  return new Map(
    names.sort().map((name) => {
      const path = name.split(sep).map((part) => part.replace(/^dot-/, '.')).join('/');
      return [path, readFileSync(join(BUNDLE, name), 'utf8')];
    }),
  );
}

// Reads the given paths in a project. Missing files are left out, and unusable paths are blocked.
// Windows has no permission to run files, so nothing is reported as not runnable there.
export function readSetup(folder, paths) {
  const existing = new Map();
  const blocked = [];
  const notRunnable = [];
  for (const path of paths) {
    try {
      const { target, exists } = locate(folder, path);
      if (!exists) continue;
      existing.set(path, readFileSync(target, 'utf8'));
      const runnable = process.platform === 'win32' || (statSync(target).mode & 0o100) !== 0;
      if (path.endsWith('.sh') && !runnable) notRunnable.push(path);
    } catch {
      blocked.push(path);
    }
  }
  return { existing, blocked, notRunnable };
}

// Adds one file. Fails if it exists. The text goes to a temporary file first, so that being stopped
// partway never leaves an incomplete file under the final name.
export function addFile(folder, path, text, write = writeFileSync, link = linkSync) {
  const { target, exists } = locate(folder, path);
  if (exists) throw new Error('The file already exists');
  mkdirSync(dirname(target), { recursive: true });
  const temporary = target + LEFTOVER;
  rmSync(temporary, { force: true }); // left by a run that was stopped
  // Writing to the open file, not its path, means that a link swapped in meanwhile is not followed.
  const file = openSync(temporary, 'wx', path.endsWith('.sh') ? 0o755 : 0o644);
  try {
    try {
      write(file, text);
    } finally {
      closeSync(file);
    }
    publish(temporary, target, link);
  } finally {
    rmSync(temporary, { force: true });
  }
}

// Removes temporary files that addFile left beside these paths because it was killed.
export function removeLeftovers(folder, paths) {
  for (const path of paths) {
    try {
      const { target, exists } = locate(folder, path + LEFTOVER);
      if (exists) rmSync(target);
    } catch {
      // Harmless if it stays, and not worth stopping for.
    }
  }
}

// Gives a finished file its final name. Unlike renaming, neither way can replace an existing file.
function publish(temporary, target, link) {
  try {
    link(temporary, target);
  } catch (error) {
    if (error.code === 'EEXIST') throw error;
    // Some file systems have no hard links.
    copyFileSync(temporary, target, constants.COPYFILE_EXCL);
  }
}

// Finds a path in a project. Fails if a link leads outside, or a file and a folder are mixed up.
function locate(folder, path) {
  const target = join(folder, path);
  let nearest = target;
  while (!isPresent(nearest)) nearest = dirname(nearest);
  const fromFolder = relative(folder, realpathSync.native(nearest));
  if (isAbsolute(fromFolder) || fromFolder.split(sep)[0] === '..') throw new Error('The path leads outside the project');
  const exists = nearest === target;
  const stats = statSync(nearest);
  if (exists ? !stats.isFile() : !stats.isDirectory()) throw new Error('A file and a folder are mixed up');
  return { target, exists };
}

// True for anything with this name, including a link that leads nowhere.
function isPresent(path) {
  try {
    lstatSync(path);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false;
    throw error;
  }
}
