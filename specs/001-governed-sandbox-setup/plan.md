# Implementation Plan: Governed Sandbox Setup

**Branch**: `001-governed-sandbox-setup` (suggested; not created) | **Date**: 2026-12-21 | **Spec**: [spec.md](./spec.md)

## Summary

lab-cli gives engineers three commands, `doctor`, `create` and `run`, for setting up and using a
governed Claude Code sandbox through sbx. It is a small Node.js tool with a light domain-driven
design: pure rules in the center, use cases around them, and all contact with sbx, git and the file
system at the edge.

## Technical Context

**Language/Version**: JavaScript (ES modules) on Node.js 20 or later

**Primary Dependencies**: None from npm. External tools: sbx and git

**Storage**: No stored state. Reads `lab.config.json` and each folder's `.labignore`

**Testing**: `node --test` with a fake runner; temporary folders for file scans

**Target Platform**: Windows 11 (x64), macOS 14+ (Apple silicon), Ubuntu 24.04+

**Project Type**: Command-line tool

**Performance Goals**: None beyond SC-001. Folder scans report failure rather than skip content

**Constraints**: No npm packages, no secret values, one process runner, readable in 30 minutes

**Scale/Scope**: 3 commands, 9 source files, planning budget of about 600 source lines

## Constitution Check

*GATE: Passed before Phase 0 and re-checked after Phase 1 design, subject to the probes below.*

| Principle | How the design complies | Result |
|---|---|---|
| I. Security First | Uses the names-only secret listing; never prints raw output captured from sbx | Pass, probe P2 |
| II. Fail Closed | Unknown output, unreadable folders and invalid config all stop with a fix | Pass |
| III. Idempotent | `create` reads the current state and performs only the missing steps | Pass |
| IV. No Runtime Dependencies | Node built-ins only; Node, sbx and git are prerequisites | Pass |
| V. Testable Without Real Tools | Only `runner.js` may import `node:child_process`; a test enforces this | Pass |
| VI. Windows, macOS and Linux | Tests run on all three in CI; path rules take the platform as input | Pass |
| VII. Small and Readable | Plain functions and data; no classes, repositories or event buses | Pass |

The API key warning is an advisory by specification (FR-004), not a downgraded check.

## Project Structure

### Documentation (this feature)

```text
specs/001-governed-sandbox-setup/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── cli.md
│   ├── configuration.md
│   └── runner.md
└── tasks.md             # created later by /speckit-tasks
```

### Source Code (repository root)

```text
bin/
└── lab.js                   # entry: loads config, wires real dependencies, sets exit code
src/
├── domain/                  # pure rules, no I/O
│   ├── checks.js            # check results, fixes, overall outcome
│   ├── config.js            # settings and sandbox name validation, environment overrides
│   ├── failure.js           # expected failures: message, one-line fix, exit code
│   └── folder-safety.js     # unsafe paths, credential names, .labignore rules
├── application/
│   └── commands.js          # doctor, create and run use cases
└── infrastructure/
    ├── files.js             # path resolution, folder scan, file loading
    ├── runner.js            # the only code that starts a process
    └── sbx.js               # sbx and its output, translated to and from domain terms
test/                        # *.test.js files that mirror src/
test-support/
└── fake-runner.js           # scripted results and a record of calls
.github/workflows/test.yml   # Windows, macOS and Ubuntu
lab.config.json
package.json                 # "type": "module", "bin", "engines"; no dependencies
```

**Structure Decision**: One project in three layers. Dependencies point inward: `domain` imports
nothing from the other layers, `application` imports only `domain`, and `infrastructure` may import
`domain`. `bin/lab.js` passes the infrastructure functions into the commands. The CI file assumes
GitHub Actions.

## Command Flow

- **Every command**: load and validate `lab.config.json`, then apply overrides.
- **`doctor`**: run all checks, print each result, then print the API key advisory if it applies.
- **`create`**: run the `doctor` checks, resolve and scan every folder, look up the sandbox, stop if
  it conflicts, create it if absent, add its missing rules, and print the `/login` reminder.
- **`run`**: confirm the sandbox exists, then hand the terminal to the agent.

## Probes Before Coding

The sbx documentation leaves these open, and sbx is not installed in the planning environment.
Someone MUST run them on a real sbx before `sbx.js` is written. Details are in
[research.md](./research.md).

- **P1**: which command fails without prompting when the user is signed out.
- **P2**: that `sbx secret ls -q` prints only names, and what a stored Anthropic key looks like.
- **P3**: the JSON fields for sandbox name, agent and folders, and for sandbox-scoped rules.
- **P4**: how to detect the machine's network preset. `doctor` fails on Open (FR-026). Include
  machines where no preset is chosen or an organization manages the policy.

## Complexity Tracking

No constitution violations to justify.
