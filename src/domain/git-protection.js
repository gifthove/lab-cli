import { posix, win32 } from 'node:path';
import { contains, samePath } from './folder-safety.js';

// Keeps GitHub read-only and the project's Git history unchanged. See specs/003-block-agent-git-writes.

const REPOSITORY = 'https://github.com/owner/repo.git';
const web = (method, url) => ({ method, url });
const address = (value) => ({ address: value });
const deny = (host, limits, ...requests) => ({ decision: 'deny', host, ...limits, requests });
const allow = (host, limits, ...requests) => ({ decision: 'allow', host, ...limits, requests });

// Network rules for each sandbox. sbx lets a denial win over any allow rule. `requests` are examples that
// only this rule decides. They are never sent: sbx is asked what it would do with them.
export const RULES = [
  // Push
  deny('github.com', { methods: 'ANY', path: '/**/git-receive-pack' }, web('POST', `${REPOSITORY}/git-receive-pack`)),
  deny('**.github.com', { methods: 'ANY', path: '/**/git-receive-pack' }, web('POST', 'https://gist.github.com/id.git/git-receive-pack')),
  deny('github.com', { methods: 'ANY', query: 'service=git-receive-pack' }, web('GET', `${REPOSITORY}/info/refs?service=git-receive-pack`)),
  deny('**.github.com', { methods: 'ANY', query: 'service=git-receive-pack' }, web('GET', 'https://gist.github.com/id.git/info/refs?service=git-receive-pack')),
  // API and website
  ...['github.com', '**.github.com'].map((host) =>
    deny(
      host,
      { methods: 'PUT,PATCH,DELETE' },
      ...['PUT', 'PATCH', 'DELETE'].map((method) => web(method, `https://${host.replace('**', 'api')}/repos/owner/repo`)),
    ),
  ),
  deny('github.com', { methods: 'POST', path: '/login/**' }, web('POST', 'https://github.com/login/oauth/access_token')),
  deny('github.com', { methods: 'POST', path: '/repos/**' }, web('POST', 'https://github.com/repos/owner/repo/pulls')),
  deny('github.com', { methods: 'POST', path: '/graphql' }, web('POST', 'https://github.com/graphql')),
  deny('github.com', { methods: 'ANY', path: '/*/*/info/lfs/**' }, web('POST', `${REPOSITORY}/info/lfs/objects/batch`)),
  deny('api.github.com', { methods: 'POST' }, web('POST', 'https://api.github.com/graphql'), web('POST', 'https://api.github.com/repos/owner/repo/pulls')),
  // Whole hosts that write, or act for the engineer
  ...['uploads.github.com', 'ssh.github.com', 'api.githubcopilot.com', '**.ghe.com', 'mcp-proxy.anthropic.com'].map((host) =>
    deny(host, {}, address(`${host.replace('**', 'company')}:443`)),
  ),
  // SSH cannot be limited to reading. sbx checks a name without looking up its address, so these rules cover names only.
  deny('github.com:22', {}, address('github.com:22')),
  deny('**.github.com:22', {}, address('gist.github.com:22')),
  // Reading
  allow('github.com', { methods: 'GET,HEAD' }, web('GET', `${REPOSITORY}/info/refs?service=git-upload-pack`), web('HEAD', REPOSITORY)),
  allow('**.github.com', { methods: 'GET,HEAD' }, web('GET', 'https://api.github.com/repos/owner/repo'), web('HEAD', 'https://api.github.com/repos/owner/repo')),
  allow('github.com', { methods: 'POST', path: '/*/*/git-upload-pack' }, web('POST', `${REPOSITORY}/git-upload-pack`)),
];

// sbx refuses a rule for every address on one port, so SSH to an address is blocked only because nothing allows
// it. This one belongs to GitHub, and stands for the others when lab-cli checks that.
export const GITHUB_SSH_ADDRESS = '140.82.112.3:22';

// True for a host in RULES. A plain allow rule for one would open every request that is not denied.
export function isManagedHost(host) {
  const [name, port] = host.split(':');
  const plain = name.replace(/^\*\./, '');
  return (
    port === '22' ||
    ['api.githubcopilot.com', 'mcp-proxy.anthropic.com'].includes(name) ||
    ['github.com', 'ghe.com'].some((managed) => plain === managed || plain.endsWith(`.${managed}`)) ||
    (name !== plain && 'github.com'.endsWith(`.${plain}`))
  );
}

// `repository` is { kind, path, data }, as scanFolder reports it. Only the first two layouts can be protected.
export function layoutOf({ kind, path, data }, root, platform) {
  const atTop = !path.includes('/');
  if (kind === 'folder' && atTop) return 'root';
  const modules = pathsOf(platform).join(root, '.git', 'modules');
  const inModules = data !== null && contains(modules, data, platform) && !samePath(modules, data, platform);
  return kind === 'pointer' && !atTop && inModules ? 'submodule' : 'unsupported';
}

export function repositoryProblems(repositories, root, platform) {
  return repositories
    .filter((repository) => layoutOf(repository, root, platform) === 'unsupported')
    .map(({ kind, path }) => ({ kind: kind === 'pointer' && !path.includes('/') ? 'linked-checkout' : 'other-repository', path }));
}

// Returns the repository data that the sandbox could change. Every writable mount that shows the data must
// have a read-only mount over it at the same place.
export function unprotectedData(dataFolders, mounts, platform) {
  const isCovered = (data, { host, target }) => {
    const inside = pathsOf(platform).relative(host, data).replaceAll('\\', '/');
    return mounts.some((mount) => mount.readOnly && samePath(mount.host, data, platform) && mount.target === `${target}/${inside}`);
  };
  return dataFolders.filter((data) => {
    const writable = mounts.filter(
      ({ host, readOnly }) => !readOnly && (contains(host, data, platform) || contains(data, host, platform)),
    );
    return writable.length === 0 || !writable.every((mount) => isCovered(data, mount));
  });
}

function pathsOf(platform) {
  return platform === 'win32' ? win32 : posix;
}
