import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function sourceFiles(folder) {
  const start = join(root, folder);
  if (!existsSync(start)) return [];
  return readdirSync(start, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith('.js') ? [path] : [];
  });
}

function read(file) {
  return readFileSync(join(root, file), 'utf8');
}

// Every module a file imports. Relative imports become paths from the repository root.
function imports(file) {
  const pattern = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"]([^'"]+)['"]/g;
  return [...read(file).matchAll(pattern)].map(([, name]) =>
    name.startsWith('.') ? relative(root, resolve(root, dirname(file), name)) : name,
  );
}

const inside = (folder) => (path) => path.startsWith(join(...folder.split('/')) + sep);

test('only the runner can start a process', () => {
  const users = [...sourceFiles('bin'), ...sourceFiles('src')].filter((file) =>
    read(file).includes('child_process'),
  );
  assert.deepEqual(users, [join('src', 'infrastructure', 'runner.js')]);
});

test('the domain is pure and depends on no other layer', () => {
  const files = sourceFiles('src/domain');
  assert.ok(files.length > 0);
  for (const file of files) {
    const outside = imports(file).filter((name) => name !== 'node:path' && !inside('src/domain')(name));
    assert.deepEqual(outside, [], file);
    assert.doesNotMatch(read(file), /\bprocess\.|\bconsole\.|\bfetch\(/, file);
  }
});

test('the application does not depend on infrastructure', () => {
  for (const file of sourceFiles('src/application')) {
    assert.deepEqual(imports(file).filter(inside('src/infrastructure')), [], file);
  }
});

// Principle VII of the constitution. Cut something instead of raising a limit.
test('lab-cli stays small enough to read', () => {
  const lines = (files) => files.reduce((total, file) => total + read(file).trimEnd().split('\n').length, 0);
  const sizes = [
    ['bin and src', lines([...sourceFiles('bin'), ...sourceFiles('src')]), 1400],
    ['README.md', lines(['README.md']), 500],
  ];
  for (const [part, size, limit] of sizes) assert.ok(size <= limit, `${part}: ${size} lines, and the limit is ${limit}`);
});

test('there are no npm dependencies', () => {
  const manifest = JSON.parse(read('package.json'));
  for (const key of Object.keys(manifest)) assert.doesNotMatch(key, /dependencies/i);
  for (const file of [...sourceFiles('bin'), ...sourceFiles('src')]) {
    const packages = imports(file).filter((name) => !name.startsWith('node:') && !/^(src|bin)[\\/]/.test(name));
    assert.deepEqual(packages, [], file);
  }
});
