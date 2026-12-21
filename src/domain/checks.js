const MINIMUM_NODE = 20;
const SAFE_PRESETS = ['balanced', 'locked-down'];
const SBX_FIX = 'install Docker Sandboxes (sbx) from https://docs.docker.com/ai/sandboxes/';
const OPEN_FIX = 'choose the Balanced network preset in sbx, and remove machine-wide rules that allow almost any host';
const UNKNOWN_PRESET_FIX =
  'if no network preset is chosen in sbx, choose Balanced; if you use Locked Down, tell your platform team that lab-cli cannot confirm Locked Down yet';

// Turns what was found on the machine into results. A fact that is unknown is null and fails.
//   sbxInstalled, gitInstalled, signedIn, anthropicKeyStored: true, false or null
//   nodeVersion: such as '20.1.0'
//   networkPreset: 'open', 'balanced', 'locked-down' or null
export function evaluateChecks(facts) {
  // Without sbx, every check that needs it has the same fix.
  const sbxFix = (fix) => (facts.sbxInstalled ? fix : SBX_FIX);
  const checks = [
    check('sbx', facts.sbxInstalled === true, SBX_FIX),
    check('git', facts.gitInstalled === true, 'install git from https://git-scm.com'),
    check('node', parseInt(facts.nodeVersion, 10) >= MINIMUM_NODE, `install Node ${MINIMUM_NODE} or later from https://nodejs.org`),
    check('sbx sign-in', facts.signedIn === true, sbxFix('run "sbx login"; if you are already signed in, run "sbx diagnose"')),
    check(
      'network preset',
      SAFE_PRESETS.includes(facts.networkPreset),
      sbxFix(facts.networkPreset === 'open' ? OPEN_FIX : UNKNOWN_PRESET_FIX),
    ),
  ];
  if (typeof facts.anthropicKeyStored !== 'boolean') {
    checks.push(check('secret store', false, sbxFix('run "sbx secret ls -q" and resolve the error it shows')));
  }
  return {
    ok: checks.every((result) => result.ok),
    checks,
    advisories: facts.anthropicKeyStored === true ? [KEY_ADVISORY] : [],
  };
}

const KEY_ADVISORY = {
  // The name alone does not show whether it is an API key or a normal subscription sign-in.
  message: 'Anthropic credential stored in sbx; if it is an API key, it would override your Claude subscription',
  fix: 'if it is an API key, run "sbx secret rm anthropic" (add "--sandbox <name>" if it is stored for one sandbox)',
};

function check(name, ok, fix) {
  return ok ? { name, ok } : { name, ok, fix };
}
