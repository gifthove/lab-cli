export const SUPPORTED_AGENT = 'claude';

// Records the version. Written last, so a project has it only once its setup is complete.
const VERSION_FILE = '.specify/init-options.json';
const CONSTITUTION = '.specify/memory/constitution.md';

// Decides what setup should do. `provided` and `existing` map project paths to file text, and
// `blocked` lists paths that cannot be used. Nothing that exists is ever replaced.
export function planSetup(provided, { existing, blocked }) {
  const version = readVersion(provided.get(VERSION_FILE));
  const plan = { version, otherVersion: null, missing: [], kept: [], blocked: [] };
  // Engineers are meant to edit the constitution, so it does not count as different.
  const different = [...existing.keys()].filter(
    (path) => path !== CONSTITUTION && comparable(existing.get(path)) !== comparable(provided.get(path)),
  );

  // Adding files to another version could break it.
  if (existing.has(VERSION_FILE)) {
    const found = readVersion(existing.get(VERSION_FILE));
    if (found !== version) return { ...plan, otherVersion: found };
  } else if (different.some((path) => path.startsWith('.specify/'))) {
    return { ...plan, otherVersion: 'unknown' };
  }

  if (blocked.length > 0) return { ...plan, blocked };
  const missing = [...provided.keys()].filter((path) => !existing.has(path) && path !== VERSION_FILE);
  if (!existing.has(VERSION_FILE)) missing.push(VERSION_FILE);
  return { ...plan, missing, kept: different };
}

// The sandbox runs Linux, which cannot run these. Git on Windows can convert scripts this way.
export function scriptsWithWindowsEndings(existing) {
  return [...existing.keys()].filter((path) => path.endsWith('.sh') && existing.get(path).includes('\r\n'));
}

function readVersion(text) {
  try {
    const version = JSON.parse(text).speckit_version;
    return typeof version === 'string' && version !== '' ? version : 'unknown';
  } catch {
    return 'unknown';
  }
}

// Git may change line endings, and Spec Kit records when it was installed. Neither is an edit.
function comparable(text) {
  return text.replaceAll('\r\n', '\n').replace(/"\d{4}-\d\d-\d\dT[^"]+"/g, '""');
}
