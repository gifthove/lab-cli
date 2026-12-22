# Feature Specification: Governed Sandbox Setup

**Feature Branch**: `001-governed-sandbox-setup` (suggested; not created)

**Created**: 2026-12-21

**Status**: Draft

**Input**: User description: "Build lab-cli, a command-line tool a platform team gives engineers to set up a governed Claude Code sandbox using Docker Sandboxes (sbx). Engineers sign in with their own Claude subscription inside the sandbox; the tool never handles that sign-in. Commands: doctor, create <name> <folder> [more folders], run <name>. Settings (allowed hosts, agent name) come from a configuration file in the repository, with environment-variable overrides. Out of scope: deleting sandboxes, installing tools, cloud sandboxes, managing API keys."

## Clarifications

### Session 2026-12-21

- Q: Should engineers be able to allow extra network hosts by setting an environment variable on their own machine? → A: Yes. The variable can replace the list with any hosts, and the tool only reports the override.
- Q: When `create` allows a network host, should that apply only to the new sandbox or to every sandbox on the engineer's machine? → A: Only the named sandbox. Each new sandbox gets its own set of rules.
- Q: Should the credential file check also search inside installed dependency folders such as `node_modules` and Python virtual environments? → A: Yes. Search every subfolder, and list harmless files one by one in `.labignore`.
- Q: Should `run` repeat the safety checks each time an engineer starts Claude Code, or rely on the checks made when the sandbox was created? → A: Rely on `create`. `run` only confirms that the sandbox exists.
- Q: Should `doctor` fail when the machine's sbx network preset is Open? → A: Yes. Under Open, the allowed hosts list restricts nothing.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Check that my machine is ready (Priority: P1)

An engineer runs `doctor` and sees whether their machine can host a governed sandbox. Anything
that is wrong comes with a one-line fix.

**Why this priority**: `create` depends on these checks, and they are useful on their own.

**Independent Test**: Run `doctor` with each prerequisite present and then missing, and compare the
printed results and exit code.

**Acceptance Scenarios**:

1. **Given** sbx, git and Node are installed and the engineer is signed in to sbx, **When** they run
   `doctor`, **Then** every check prints OK and the exit code is zero.
2. **Given** git is missing, **When** they run `doctor`, **Then** the git check prints FAIL with a
   one-line fix, the other checks still report, and the exit code is non-zero.
3. **Given** sbx is installed but the engineer is not signed in, **When** they run `doctor`, **Then**
   the sign-in check prints FAIL with a one-line fix and the exit code is non-zero.
4. **Given** all checks pass and an Anthropic credential is stored in the sbx secret store, **When**
   they run `doctor`, **Then** it warns that an API key there would override their Claude subscription,
   says how to resolve it, never shows the value, and exits zero.
5. **Given** the machine's sbx network preset is Open, **When** they run `doctor`, **Then** the network
   preset check prints FAIL with a one-line fix and the exit code is non-zero.

---

### User Story 2 - Create a governed sandbox safely (Priority: P1)

An engineer runs `create` with a sandbox name and one or more project folders. They get a sandbox
that can reach the approved hosts and has no unapproved credential files mounted.

**Why this priority**: This is the tool's main purpose.

**Independent Test**: Run `create` against safe and unsafe folders, and confirm which runs produce a
sandbox and which stop without changing anything.

**Acceptance Scenarios**:

1. **Given** all checks pass and the folder is safe, **When** the engineer runs `create demo <folder>`,
   **Then** missing network allow rules are added, the sandbox is created with that folder mounted,
   and they are told to type `/login` inside Claude Code on first run.
2. **Given** a doctor check fails, **When** they run `create`, **Then** it stops with that failure and
   fix, and no rule or sandbox is created.
3. **Given** the folder is the home folder or a drive root, **When** they run `create`, **Then** it
   refuses, explains why, and changes nothing.
4. **Given** the folder contains `config/.env` that is not listed in `.labignore`, **When** they run
   `create`, **Then** it refuses, names that file without showing its contents, and changes nothing.
5. **Given** every credential-looking file in the folder is listed in its `.labignore`, **When** they
   run `create`, **Then** the folder is accepted.
6. **Given** two folders of which only the second is unsafe, **When** they run `create`, **Then** it
   refuses and changes nothing.
7. **Given** a previous `create` succeeded, **When** they run the same command again, **Then** no rule
   or sandbox is duplicated or changed and the exit code is zero.

---

### User Story 3 - Start Claude Code in my sandbox (Priority: P2)

An engineer runs `run` with a sandbox name and lands in Claude Code inside that sandbox.

**Why this priority**: It completes the daily workflow but needs a sandbox to exist first.

**Independent Test**: Run `run` with an existing name and with an unknown name.

**Acceptance Scenarios**:

1. **Given** the sandbox `demo` exists, **When** the engineer runs `run demo`, **Then** an interactive
   Claude Code session starts in it.
2. **Given** no sandbox is named `demo`, **When** they run `run demo`, **Then** it stops with a
   non-zero exit code and a one-line fix pointing to `create`, and creates nothing.

---

### User Story 4 - Set the policy in one place (Priority: P3)

A platform team member edits one configuration file to set the allowed hosts and agent name. An
environment variable can override either setting for a particular machine or run.

**Why this priority**: Shipped settings are enough for first use; this keeps them maintainable.

**Independent Test**: Change each setting in the file, then through its environment variable, and
confirm which value takes effect.

**Acceptance Scenarios**:

1. **Given** a host is added to the file, **When** an engineer next runs `create`, **Then** the allow
   rule for that host is added if it is missing.
2. **Given** a setting is in both the file and an environment variable, **When** a command uses it,
   **Then** the environment value is used and the output says that the setting was overridden.
3. **Given** the file is missing or invalid, **When** a command needs it, **Then** the command stops
   with a non-zero exit code and a one-line fix.

### Edge Cases

- **Different folders for an existing sandbox**: `create` stops and explains that the sandbox exists
  with other folders. It never implies that the new folders were mounted.
- **Disguised unsafe paths**: relative paths and links are resolved before the home folder and drive
  root checks. Letter case is ignored where the file system ignores it. A folder that contains the home folder is also refused.
- **Missing or unreadable content**: a folder that does not exist, is not a folder, or cannot be fully
  scanned is refused.
- **Interrupted creation**: rerunning `create` completes the missing steps without repeating others.
- **Secret store cannot be listed**: `doctor` reports FAIL, because the check could not be completed.
- **sbx is missing**: checks that depend on sbx print FAIL and point to the sbx fix.
- **Conflicting network policy**: if a required allow rule cannot be added, `create` stops with a fix.
- **Bad usage**: missing arguments, invalid names and unknown commands stop with a usage message.

## Requirements *(mandatory)*

### Functional Requirements

**Readiness checks (`doctor`)**

- **FR-001**: `doctor` MUST check that sbx, git and Node (version 20 or later) are installed and that
  the user is signed in to sbx.
- **FR-002**: `doctor` MUST run every check and print OK or FAIL for each, with a one-line fix for
  each FAIL.
- **FR-003**: `doctor` MUST exit non-zero if any check fails, and zero otherwise.
- **FR-004**: `doctor` MUST warn if an Anthropic credential is stored in the sbx secret store. sbx uses
  the same name for an API key and a subscription sign-in, so the warning MUST say that it matters only
  for an API key, which would override the Claude subscription. It MUST NOT by itself change the exit
  code.
- **FR-005**: The API key check MUST use only the names of stored secrets, never their values.
- **FR-006**: A check that cannot be completed MUST be reported as FAIL.
- **FR-026**: `doctor` MUST check the machine's sbx network preset. Open MUST be reported as FAIL, and
  Balanced and Locked Down as OK. If it cannot be determined, FR-006 applies. Replaced in part by
  `006-locked-down-and-size-limit`: having no preset is OK too, because access is then denied by default.

**Sandbox creation (`create`)**

- **FR-007**: `create` MUST accept a sandbox name and one or more folders.
- **FR-008**: `create` MUST run all `doctor` checks first and stop if any fails.
- **FR-009**: `create` MUST validate every folder before it adds a rule or creates a sandbox.
- **FR-010**: `create` MUST refuse the user's home folder, any folder that contains it, and any drive
  or filesystem root.
- **FR-011**: `create` MUST refuse a folder if it or any subfolder contains an unlisted
  credential-looking file: `.env`, `.env.*`, `*.pem`, `*.key`, `id_rsa` or `credentials.json`,
  regardless of letter case. No subfolder is skipped, including hidden and dependency folders.
- **FR-012**: A credential-looking file MUST be accepted only if its path is listed in the `.labignore`
  file at the top of the folder being mounted. Each entry MUST be an exact file path; folders and
  wildcards MUST NOT be accepted.
- **FR-013**: A refusal MUST name every offending path and give a one-line fix. File contents MUST NOT
  be read or shown, except for `.labignore` itself.
- **FR-014**: `create` MUST add an allow rule for each configured host, applying only to the named
  sandbox, and only if that sandbox does not already have the rule. It MUST NOT add machine-wide
  rules, and MUST leave all other rules unchanged.
- **FR-015**: `create` MUST create the sandbox, with the given folders and configured agent, only if no
  sandbox with that name exists.
- **FR-016**: `create` MUST stop with a fix if the named sandbox exists with different folders.
- **FR-017**: After success, `create` MUST tell the user to type `/login` inside Claude Code on first
  run.

**Starting a session (`run`)**

- **FR-018**: `run` MUST start the configured agent, Claude Code by default, interactively in the named
  sandbox.
- **FR-019**: `run` MUST confirm that the sandbox exists, stop with a fix if it does not, and MUST NOT
  create it. It MUST NOT repeat the `doctor` checks or the folder safety checks.

**Settings and general behavior**

- **FR-020**: Allowed hosts and agent name MUST come from a configuration file in the lab-cli
  repository, and each MUST be overridable by an environment variable. An override replaces the
  file's value entirely, and MAY allow hosts that are not in the file.
- **FR-021**: `create` and `run` MUST say when an environment variable has overridden a setting they
  use.
- **FR-022**: Missing or invalid required settings MUST stop the command with a fix.
- **FR-023**: The tool MUST NOT perform, request or store the engineer's Claude sign-in.
- **FR-024**: Every command MUST behave the same on Windows, macOS and Linux.
- **FR-025**: Every failure MUST produce a non-zero exit code and a one-line fix.

### Key Entities

- **Check result**: a check's name, its outcome (OK or FAIL) and, for a failure, its fix. The API key
  warning is separate from these outcomes.
- **Sandbox**: a named environment with its mounted folders and agent.
- **Project folder**: a folder to mount, with its safety result and any offending files.
- **Exception list (`.labignore`)**: one relative file path per line, for credential-looking files the
  engineer accepts mounting. Listed files are still visible inside the sandbox.
- **Settings**: the allowed hosts and agent name, each from the file or an override.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An engineer whose machine passes all checks can go from their first command to a
  running Claude Code sign-in prompt in under 10 minutes, excluding downloads.
- **SC-002**: In testing, 100% of unsafe folder cases are refused with no rule or sandbox created.
- **SC-003**: Running any setup command twice in a row leaves the same rules and sandboxes as running
  it once, in 100% of test cases.
- **SC-004**: Every failure case in testing gives a non-zero exit code and a one-line fix.
- **SC-005**: No secret value appears in any output or stored file across all test cases.
- **SC-006**: All acceptance scenarios pass on Windows, macOS and Linux.

## Assumptions

- Engineers have a Claude subscription, and install sbx, git and Node themselves.
- Supported systems are those Docker documents for sbx: Windows 11 (64-bit Intel or AMD), macOS 14 or
  later (Apple silicon), and Ubuntu 24.04 or later (64-bit Intel, AMD or Arm).
- For sbx and git, presence is enough. lab-cli itself needs Node to start, so `doctor` can report an
  outdated Node but not a missing one.
- The API key condition is an advisory, not a failed check, because the request calls for a warning.
  It therefore does not conflict with the constitution's Fail Closed principle.
- sbx supports allow rules that apply to a single sandbox. `create` adds them after the sandbox
  exists, so an interrupted run leaves it with less access, never more.
- Under the Balanced preset, sandboxes can also reach the hosts on Docker's own baseline list. This is
  accepted. Under every preset, sbx also allows the few hosts that the chosen agent needs.
- Engineers are trusted to use environment overrides, including ones that add allowed hosts. The tool
  makes overrides visible but does not block them.
- Credential files or API keys added after `create` are not detected by `run`. This risk is accepted;
  engineers can rerun `doctor` or `create` to check again.
- Out of scope: deleting sandboxes, installing tools, cloud sandboxes, managing API keys, and removing
  network rules that are no longer configured.
