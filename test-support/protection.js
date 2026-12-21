import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { GITHUB_SSH_ADDRESS, RULES } from '../src/domain/git-protection.js';
import { allowedAnswer, defaultDenial, FIXED_TOOLS, inspected, ruleDenial } from './sbx-samples.js';

// Scripted sbx calls for a sandbox named demo, for use with the fake runner.
const sbx = (args, value) => ({ tool: 'sbx', args: [...args, '--no-input'], result: value && { stdout: JSON.stringify(value) } });

const ANSWERS = { allow: allowedAnswer, deny: ruleDenial, 'default-deny': defaultDenial };

// Balanced allows GitHub, and denies port 22 only because no rule allows it.
const withoutRules = (rule) => (rule.host.endsWith(':22') ? 'default-deny' : 'allow');

// The checks of every rule, then the check that SSH to an address is not allowed, which no rule covers.
export const checkRules = (answer, sshToAddress = 'default-deny') => [
  ...askAboutRules(answer),
  sbx(['policy', 'check', 'network', '--sandbox', 'demo', '--json', GITHUB_SSH_ADDRESS], ANSWERS[sshToAddress]),
];
// `answer` says what sbx decides for a rule's requests.
export const askAboutRules = (answer = (rule) => rule.decision) =>
  RULES.flatMap((rule) =>
    rule.requests.map(({ method, url, address }) =>
      sbx(
        address
          ? ['policy', 'check', 'network', '--sandbox', 'demo', '--json', address]
          : ['policy', 'check', 'http', '--sandbox', 'demo', '--json', '--method', method, url],
        ANSWERS[answer(rule)],
      ),
    ),
  );

export const addRule = ({ decision, host, methods, path, query }, result = {}) => ({
  ...sbx([
    'policy', decision, 'network', '--sandbox', 'demo', host,
    ...(methods ? ['--method', methods] : []),
    ...(path ? ['--path', path] : []),
    ...(query ? ['--query', query] : []),
  ]),
  result,
});

// Every rule that a new sandbox under Balanced lacks, then a second check that finds them in effect.
export const missingAtFirst = RULES.filter((rule) => withoutRules(rule) !== rule.decision);
export const setRules = () => [...askAboutRules(withoutRules), ...missingAtFirst.map((rule) => addRule(rule)), ...checkRules()];

// What sbx reports for a sandbox with these folders, each with its .git read-only if it has one, and context folders.
export const mountsOf = (folders, context = []) => [
  ...folders.flatMap((folder, index) => [
    { host_path: folder, container_target: `/work/${index}`, read_only: false },
    ...(existsSync(join(folder, '.git'))
      ? [{ host_path: join(folder, '.git'), container_target: `/work/${index}/.git`, read_only: true }]
      : []),
  ]),
  ...context.map((folder, index) => ({ host_path: folder, container_target: `/context/${index}`, read_only: true })),
];
export const inspect = (folders, { context, ...changes } = {}) => {
  const mounts = changes.host_mounts ?? mountsOf(folders, context);
  const more = Array.isArray(mounts) ? mounts.slice(1).map((mount) => ({ dir: mount.host_path, read_only: mount.read_only })) : [];
  const additional = more.length > 0 ? { additional_workspaces: more } : {};
  return sbx(['inspect', 'demo', '--json'], { ...inspected, mcp_mode: FIXED_TOOLS, host_mounts: mounts, ...additional, ...changes });
};
