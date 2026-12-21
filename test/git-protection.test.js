import assert from 'node:assert/strict';
import { test } from 'node:test';
import { protectedMounts } from '../test-support/sbx-samples.js';
import { isManagedHost, layoutOf, repositoryProblems, RULES, unprotectedData } from '../src/domain/git-protection.js';

const machines = [
  { platform: 'win32', root: 'C:\\work\\app', join: (...parts) => ['C:\\work\\app', ...parts].join('\\') },
  { platform: 'darwin', root: '/Users/sam/app', join: (...parts) => ['/Users/sam/app', ...parts].join('/') },
  { platform: 'linux', root: '/home/sam/app', join: (...parts) => ['/home/sam/app', ...parts].join('/') },
];

test('supports a repository at the top of the folder and its submodules, and nothing else', () => {
  for (const { platform, root, join } of machines) {
    const cases = [
      [{ kind: 'folder', path: '.git', data: join('.git') }, 'root'],
      [{ kind: 'pointer', path: 'lib/.git', data: join('.git', 'modules', 'lib') }, 'submodule'],
      [{ kind: 'pointer', path: 'a/b/.git', data: join('.git', 'modules', 'a', 'modules', 'b') }, 'submodule'],
      [{ kind: 'pointer', path: '.git', data: join('..', 'main', '.git', 'worktrees', 'app') }, 'unsupported'],
      [{ kind: 'pointer', path: '.git', data: join('.git', 'modules', 'x') }, 'unsupported'],
      [{ kind: 'pointer', path: 'tree/.git', data: join('.git', 'worktrees', 'tree') }, 'unsupported'],
      [{ kind: 'pointer', path: 'lib/.git', data: join('evil') }, 'unsupported'],
      [{ kind: 'pointer', path: 'lib/.git', data: join('.git', 'modules') }, 'unsupported'],
      [{ kind: 'pointer', path: 'lib/.git', data: join('.git', 'modules-2') }, 'unsupported'],
      [{ kind: 'pointer', path: 'lib/.git', data: null }, 'unsupported'],
      [{ kind: 'folder', path: 'lib/.git', data: join('lib', '.git') }, 'unsupported'],
      [{ kind: 'link', path: '.git', data: null }, 'unsupported'],
      [{ kind: 'bare', path: 'store', data: join('store') }, 'unsupported'],
    ];
    for (const [repository, layout] of cases) {
      assert.equal(layoutOf(repository, root, platform), layout, `${platform} ${JSON.stringify(repository)}`);
    }
  }
});

test('reports unsupported repositories, and tells a linked checkout from a nested one', () => {
  const repositories = [
    { kind: 'pointer', path: '.git', data: '/main/.git/worktrees/app' },
    { kind: 'folder', path: 'lib/.git', data: '/app/lib/.git' },
  ];
  assert.deepEqual(repositoryProblems(repositories, '/app', 'linux'), [
    { kind: 'linked-checkout', path: '.git' },
    { kind: 'other-repository', path: 'lib/.git' },
  ]);
  assert.deepEqual(repositoryProblems([{ kind: 'folder', path: '.git', data: '/app/.git' }], '/app', 'linux'), []);
});

// The "Network rules" table in contracts/cli.md, one line for each host.
const TABLE = [
  'deny github.com ANY /**/git-receive-pack -',
  'deny **.github.com ANY /**/git-receive-pack -',
  'deny github.com ANY - service=git-receive-pack',
  'deny **.github.com ANY - service=git-receive-pack',
  'deny github.com PUT,PATCH,DELETE - -',
  'deny **.github.com PUT,PATCH,DELETE - -',
  'deny github.com POST /login/** -',
  'deny github.com POST /repos/** -',
  'deny github.com POST /graphql -',
  'deny github.com ANY /*/*/info/lfs/** -',
  'deny api.github.com POST - -',
  'deny uploads.github.com - - -',
  'deny ssh.github.com - - -',
  'deny api.githubcopilot.com - - -',
  'deny **.ghe.com - - -',
  'deny mcp-proxy.anthropic.com - - -',
  'deny github.com:22 - - -',
  'deny **.github.com:22 - - -',
  'allow github.com GET,HEAD - -',
  'allow **.github.com GET,HEAD - -',
  'allow github.com POST /*/*/git-upload-pack -',
];

test('has exactly the rules in the contract, with every denial first', () => {
  const lines = RULES.map(({ decision, host, methods = '-', path = '-', query = '-' }) => [decision, host, methods, path, query].join(' '));
  assert.deepEqual(lines, TABLE);
});

// A small model of how sbx is documented to match rules, to show that each request tests its own rule.
function matches({ host, methods, path = '/**', query }, { method, url, address }) {
  const glob = (pattern) => new RegExp(`^${pattern.replace(/[.+?]/g, '\\$&').replace(/\*\*|\*/g, (stars) => (stars === '**' ? '.*' : '[^/]*'))}$`, 'i');
  const target = url ? new URL(url) : null;
  const name = target ? target.hostname : address.replace(/:\d+$/, '');
  const [, ruleHost, port] = /^(.*?)(?::(\d+))?$/.exec(host);
  if (port && port !== (target ? '443' : address.split(':')[1])) return false;
  if (!glob(ruleHost).test(name)) return false;
  if (methods && (!target || (methods !== 'ANY' && !methods.split(',').includes(method)))) return false;
  if (!target) return true;
  return glob(path).test(target.pathname) && (!query || target.search.slice(1).split('&').includes(query));
}
const decide = (rules, request) => {
  const decisions = rules.filter((rule) => matches(rule, request)).map((rule) => rule.decision);
  return decisions.includes('deny') ? 'deny' : (decisions[0] ?? 'none');
};

test('every rule has requests that show it is in effect, and that fail without it', () => {
  for (const rule of RULES) {
    const name = `${rule.decision} ${rule.host} ${rule.methods} ${rule.path} ${rule.query}`;
    assert.ok(rule.requests.length > 0, name);
    for (const request of rule.requests) {
      assert.equal(decide(RULES, request), rule.decision, `${name}: ${JSON.stringify(request)}`);
      assert.notEqual(decide(RULES.filter((other) => other !== rule), request), rule.decision, `${name} is not tested by ${JSON.stringify(request)}`);
    }
    // Each method in a list is tested, so that a partly added rule is noticed.
    if (rule.methods?.includes(',')) {
      assert.deepEqual(rule.requests.map((request) => request.method), rule.methods.split(','), name);
    }
  }
});

test('knows the hosts whose access lab-cli sets itself', () => {
  const managed = ['github.com', 'github.com:443', 'api.github.com', '*.github.com', 'a.b.github.com', '*.com', 'uploads.github.com:443',
    'api.githubcopilot.com', 'mcp-proxy.anthropic.com', 'ghe.com', 'company.ghe.com', '*.ghe.com', 'git.example.com:22'];
  for (const host of managed) assert.equal(isManagedHost(host), true, host);
  const others = ['api.anthropic.com', '*.anthropic.com', 'claude.ai', 'notgithub.com', 'github.com.example.com', 'github.io', '*.example.com', 'example.com:2222'];
  for (const host of others) assert.equal(isManagedHost(host), false, host);
});

test('finds repository data that the sandbox could change', () => {
  for (const { platform, root, join } of machines) {
    const data = join('.git');
    const project = { host: root, target: '/w/app', readOnly: false };
    const git = { host: data, target: '/w/app/.git', readOnly: true };
    const skills = { host: '/state/skills', target: '/home/agent/.claude/skills', readOnly: true };
    const unprotected = (...mounts) => unprotectedData([data], [skills, ...mounts], platform).length > 0;
    assert.equal(unprotected(project, git), false, platform);
    assert.equal(unprotected(project), true, 'no mount');
    assert.equal(unprotected(project, { ...git, readOnly: false }), true, 'writable');
    assert.equal(unprotected(project, { ...git, target: '/elsewhere/.git' }), true, 'mounted somewhere else');
    assert.equal(unprotected(project, git, { ...project, target: '/second' }), true, 'project mounted twice');
    assert.equal(unprotected(project, git, { host: join('.git', 'refs'), target: '/refs', readOnly: false }), true, 'part of it is writable');
    assert.equal(unprotected(), true, 'not mounted at all');
    const upper = { ...git, host: data.toUpperCase() };
    assert.equal(unprotected(project, upper), platform === 'linux', 'letter case');
  }
});

test('accepts the mounts that sbx really reports on Windows', () => {
  const mounts = protectedMounts.map((mount) => ({ host: mount.host_path, target: mount.container_target, readOnly: mount.read_only }));
  assert.deepEqual(unprotectedData(['C:\\work\\app\\.git'], mounts, 'win32'), []);
  assert.equal(unprotectedData(['C:\\work\\app\\.git'], [mounts[0], mounts[2]], 'win32').length, 1);
});
