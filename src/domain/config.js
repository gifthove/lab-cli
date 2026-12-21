import { BAD_INPUT, failure } from './failure.js';
import { isManagedHost } from './git-protection.js';

const AGENT = /^[a-z][a-z0-9-]*$/;
const SANDBOX_NAME = /^[a-z0-9][a-z0-9-]{0,62}$/;
const LABEL = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
const HOST = new RegExp(`^(?:\\*\\.)?${LABEL}(?:\\.${LABEL})*(?::(\\d{1,5}))?$`);

// The environment variable that overrides each setting.
export const VARIABLES = { allowedHosts: 'LAB_ALLOWED_HOSTS', agent: 'LAB_AGENT' };

// Checks the file's settings, then applies overrides. `overridden` lists the settings replaced.
export function resolveSettings(raw, env) {
  const settings = validateSettings(raw);
  const overridden = Object.keys(VARIABLES).filter((name) => env[VARIABLES[name]] !== undefined);
  for (const name of overridden) {
    const text = env[VARIABLES[name]];
    try {
      settings[name] =
        name === 'allowedHosts' ? validateHosts(text.split(',').map((host) => host.trim())) : validateAgent(text);
    } catch (error) {
      throw invalid(`${VARIABLES[name]}: ${error.message}`, error.fix);
    }
  }
  return { ...settings, overridden };
}

// Checks raw settings and returns { allowedHosts, agent }.
export function validateSettings(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw invalid('The settings are not a JSON object', 'write the settings as { "allowedHosts": [...], "agent": "..." }');
  }
  const { allowedHosts, agent, ...unknown } = raw;
  const [unknownName] = Object.keys(unknown);
  if (unknownName !== undefined) {
    throw invalid(`Unknown setting ${JSON.stringify(unknownName)}`, 'use only "allowedHosts" and "agent"');
  }
  return { allowedHosts: validateHosts(allowedHosts), agent: validateAgent(agent) };
}

export function validateSandboxName(name) {
  if (!SANDBOX_NAME.test(name)) {
    throw invalid(
      `Invalid sandbox name ${JSON.stringify(name)}`,
      'use up to 63 lowercase letters, digits or hyphens, starting with a letter or digit',
    );
  }
  return name;
}

function validateHosts(hosts) {
  if (!Array.isArray(hosts) || hosts.length === 0) {
    throw invalid('allowedHosts must be a list with at least one host', 'set allowedHosts, for example ["claude.ai"]');
  }
  const names = hosts.map(validateHost);
  const duplicate = names.find((name, index) => names.indexOf(name) !== index);
  if (duplicate !== undefined) {
    throw invalid(`allowedHosts contains a duplicate: ${duplicate}`, `list ${duplicate} only once`);
  }
  return names;
}

function validateHost(host) {
  const name = typeof host === 'string' ? host.toLowerCase() : '';
  const match = HOST.exec(name);
  const port = match?.[1];
  if (!match || (port !== undefined && (Number(port) < 1 || Number(port) > 65535))) {
    throw invalid(
      `allowedHosts contains an invalid host: ${JSON.stringify(host)}`,
      'use a host name such as claude.ai, *.example.com or example.com:8443, without https:// or a path',
    );
  }
  if (isManagedHost(name)) {
    throw invalid(
      `allowedHosts contains ${name}, but lab-cli sets access to GitHub and SSH itself`,
      `remove ${name}. Every sandbox can already read from GitHub over HTTPS`,
    );
  }
  return name;
}

function validateAgent(agent) {
  if (typeof agent !== 'string' || !AGENT.test(agent)) {
    throw invalid('agent is missing or invalid', 'set agent to a name such as "claude", using lowercase letters, digits or hyphens');
  }
  return agent;
}

function invalid(message, fix) {
  return failure(message, fix, BAD_INPUT);
}
