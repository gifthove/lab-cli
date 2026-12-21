# Implementation Plan: Block Agent Git Writes

**Branch**: `003-block-agent-git-writes` (suggested; not created) | **Date**: 2026-12-21 | **Spec**: [spec.md](./spec.md)

**Status**: ready for `/speckit-tasks`. The design rests on assumptions about sbx that have not been tested, at the
engineer's request. See [research.md](./research.md) R11.

## Summary

- **Pull**: in two steps. A narrow tool on the host fetches and checks, the agent updates the files in the sandbox, and
  the tool moves the branch if they match upstream. The host never writes project files.
- **Local Git**: the project's `.git` is mounted read-only over the writable project. The agent can view history but not
  change it, unless it uses administrator rights to undo the mount. *(D2)*
- **GitHub**: network rules for the one sandbox allow reads and block writes. SSH is blocked. *(D4)*
- **Tools**: the sandbox is created with only the pull tool attached. *(D4, D5)*
- **`run`**: rechecks all of this before each start.

[research.md](./research.md) gives the evidence and the status of each protection.

## Decisions

- Use layout 1, the normal checkout. Refuse linked worktrees, nested repositories, links and bare repositories.
- Treat the local block as a guardrail and the GitHub block as the firm one.
- Include the pull tool. It does not rely on the local block: it refuses unknown repository settings and ignores hooks, even
  if the agent has changed `.git`.
- Read sbx output strictly. If its format differs from what is assumed, refuse rather than guess.
- The probes are now optional. They remain the quickest way to test the assumptions before a release.

## Technical Context

**Language/Version**: Node.js 20 or later, ES modules

**Primary Dependencies**: None at runtime. sbx and git are existing prerequisites

**Storage**: None planned. The expected state is worked out from the project and compared with sbx

**Testing**: `node --test` with the fake runner. Pull tests use real Git in temporary folders, as the prototype's do

**Target Platform**: Windows, macOS and Linux

**Project Type**: Command-line tool, plus a local tool server for the pull

**Performance Goals**: `run` gains about 12 short sbx calls, which can run at the same time

**Constraints**: No machine-wide sbx rule or setting is changed, and no sandbox is deleted

**Scale/Scope**: about 450 to 550 new lines, of which about 300 are the pull tool. Without that
tool, the code grew from about 930 to 1,240 lines, which is more than the 200 expected

## Constitution Check

| Principle | Result now |
|---|---|
| I. Security First | Open: the pull tool runs on the host. The prototype passes its own tests. Not tried with sbx |
| II. Fail Closed | Pass by design: anything unknown or changed is refused |
| III. Idempotent | Pass by design: only missing rules are added |
| IV. No Runtime Dependencies | Pass: the tool server needs only Node |
| V. Testable Without Real Tools | Needs a choice in tasks: pull tests need real Git, which today's tests never call. Keep Git calls behind the runner, and run those tests separately |
| VI. Windows, macOS and Linux | Assumed. The principle still requires a check on all three before a release |
| VII. Small and Readable | At risk: the code grows by about half. Without the pull tool it would grow by about a fifth |

"Assumed" and "at risk" were accepted to go ahead without probes. They must be settled before a release.

## Project Structure

Places for the change:

```text
src/
├── application/commands.js        # create sets and confirms; run confirms
├── domain/git-protection.js       # New: rules, supported layouts, comparison of expected and actual state
├── domain/pull.js                 # New: allowed repository settings and refusals
├── infrastructure/files.js        # Finds repositories and reads pointers
├── infrastructure/sbx.js          # Mounts, rules, tool set, inspect and policy checks
├── infrastructure/runner.js       # Working folder, environment, time limit and absolute program path
└── infrastructure/pull-server.js  # New: the two pull tools
test-git/pull.test.js              # New: pull tests with real Git, run separately
```

`probes/pull-tool.mjs` is a prototype. It is not product code and must not be copied into `src` without
review: it starts Git itself, while Principle V requires the shared runner.
