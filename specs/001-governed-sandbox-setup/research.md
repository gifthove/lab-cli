# Research: Governed Sandbox Setup

sbx facts come from Docker's published documentation, read on 2026-12-21. Items marked **Probe** are
not documented and need a real sbx.

## R1. Language and packaging

- **Decision**: Node.js 20 or later, ES modules, no npm packages.
- **Rationale**: Requested. Built-ins cover processes, files and testing.
- **Alternatives considered**: A Go binary would need no preinstalled runtime and could report a
  missing Node.
- **Note**: Node 20 reached end of life in April 2026. 20 stays as the minimum as requested, but
  engineers are better served by a supported release. CI tests Node 20 and a current LTS release.

## R2. Domain-driven design

- **Decision**: Three layers, shared vocabulary from the spec, and `sbx.js` as the translation layer
  that keeps sbx formats out of the domain.
- **Rationale**: The rules worth protecting (folder safety, check outcomes, settings) become pure
  functions that are easy to test.
- **Alternatives considered**: Full tactical DDD with aggregates, repositories and events was rejected
  under Principle VII, because the tool stores nothing and has three commands.

## R3. Starting external commands

- **Decision**: One runner that passes arguments as a list without a shell. A tool declared as a
  Windows `.cmd` file is started through a shell, and only with fixed arguments defined in the code.
- **Rationale**: Node refuses to start `.cmd` files without a shell. A shell would interpret special
  characters in user input, so user input never reaches one.
- **Replaced in part**: `006-locked-down-and-size-limit` removed `az`, the only such tool, and the shell path.

## R4. Creating and starting sandboxes

- **Decision**: `sbx create --no-input --name <name> <agent> <folder>...` and `sbx run <agent> --name <name>`.
- **Rationale**: Both forms are documented. The `run` form also verifies that the sandbox uses the
  configured agent.
- **Precaution**: sbx reads `:` in a folder argument as a mount option, so folders whose path contains
  `:` (other than a Windows drive prefix) are refused.

## R5. Finding existing sandboxes

- **Decision**: `sbx ls --json`, matched on the exact name. Unrecognized output is a failure.
- **Rationale**: JSON output is documented, and the listing includes agent and workspace.
- **Probe P3, answered**: a list of objects with `name`, `agent` and `workspaces` (host paths). `mounts`
  also includes folders sbx adds itself, so lab-cli does not use it.

## R6. Sign-in check

- **Decision**: Treat a successful `sbx ls --json --no-input` as signed in, if the probe confirms it.
  Otherwise use `sbx diagnose --json`.
- **Rationale**: No status command is documented. `--no-input` is documented to fail, not prompt.
- **Probe P1, half answered**: the command succeeds while signed in. Its signed-out result is still
  unknown. If it also succeeds then, the sign-in check would wrongly print OK.

## R7. Stored API key

- **Decision**: `sbx secret ls --service anthropic -q`. Any output means a key is stored.
- **Rationale**: `-q` is documented as names only, and no scope flag means all scopes. The docs do not
  say whether the other formats show values, so lab-cli does not use them.
- **Known risk**: Docker documents that the `anthropic` entry can hold a subscription sign-in (OAuth),
  an API key, or both. Names alone may not tell them apart, which could cause a false warning.
- **Probe P2, answered**: `-q` prints only `anthropic`. That entry was present on a machine whose sandbox
  uses a subscription sign-in, so the name does not prove an API key. The advisory therefore says
  "Anthropic credential" and FR-004 was reworded.
- **Not verified**: that a stored key really overrides the subscription.

## R8. Network rules

- **Decision**: `sbx policy allow network --sandbox <name> <host>`, run after the sandbox exists and
  only for hosts missing from `sbx policy ls <name> --json`.
- **Rationale**: Sandbox scope is documented. Adding a rule before the sandbox exists is not. This
  order also means that an interruption leaves less access, not more.
- **Probe P3, answered**: `rules` holds objects with `applies_to` (`all` or `sandbox:<name>`),
  `resource_type`, `decision`, `status` and `resources`. A host added without a port is stored without
  one. The listing for one sandbox also includes machine-wide rules, so filter on `applies_to`.

## R9. Limits of allow rules

- **Finding**: sbx has each user choose a machine-wide preset: Open (allow all), Balanced (default
  deny with a broad baseline list) or Locked Down (deny all). lab-cli's host list is the full limit
  only under Locked Down. Under Balanced it adds to the baseline, and under Open it restricts nothing.
- **Decision**: `doctor` fails when the preset is Open, not chosen or unknown (FR-026). Balanced and
  Locked Down pass. lab-cli reports the preset and never changes it.
- **Probe P4, partly answered**: sbx does not name the preset. lab-cli reads the machine-wide network
  rules. An allow that is effectively open (`**`, `*.com`, `0.0.0.0/0` and similar) means Open. An
  active deny for `**` plus allows marked `created_via: default` means Balanced. Anything else is
  unknown and fails. Only Balanced output has been seen.
- **Replaced by `006-locked-down-and-size-limit`**: denied by default is enough for `doctor` to pass, because Locked Down and
  no preset are both at least as strict as Balanced. The marks on Balanced's rules are no longer read.
- **Agent hosts**: sbx adds rules for the agent's own hosts to each sandbox, whatever the preset.
- **Also**: sbx prompts for a preset if none is chosen, so `create` must run it with `--no-input`.

## R10. Folder scan

- **Decision**: Resolve each folder to its real path, then walk every subfolder. Do not follow links
  found inside, but flag them when their own name matches. Flag files and links, not folders.
- **Rationale**: Following links risks loops and files outside the mount. Python environments are
  sometimes folders named `.env`.
- **Known limit**: `.labignore` is inside the mounted folder, so an agent can edit it. Review changes
  to it like any other code.

## R11. Tests

- **Decision**: `node --test` with no arguments. Tests live in `test/`, helpers in `test-support/`.
- **Rationale**: Node 20 treats every script under `test/` as a test and does not accept glob patterns.

## R12. Supported systems

- **Decision**: Windows 11 (64-bit Intel or AMD), macOS 14+ (Apple silicon), Ubuntu 24.04+ (64-bit
  Intel, AMD or Arm).
- **Rationale**: These are the systems Docker documents. Ubuntu derivatives are explicitly untested.
