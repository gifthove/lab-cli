# Tasks: Block Agent Git Writes

**Input**: Design documents from `specs/003-block-agent-git-writes/`

**Tests**: Required by the constitution. In each phase, write the tests first and see them fail.

**Basis**: untested assumptions about sbx, listed as A1 to A12 in research.md R11. Tests with the fake runner show that lab-cli
does what the design says. They do not show that sbx enforces it. T038 does.

**Order**: US4 comes before US3, because both are P2 and an unprotected start is the greater risk.

## Phase 1: Setup

- [X] T001 Ask the engineer for real output of `sbx inspect <name> --json`, `sbx policy check http --json` and `sbx policy check network --json`, allowed and denied, with and without `--static-mcp none`. Add anonymous copies to `test-support/sbx-samples.js`. If it is not available, add samples marked "assumed, not recorded" and continue (A11)

## Phase 2: Foundational

- [X] T002 [P] Test in `test/files.test.js` that the folder scan reports a root `.git` folder, a submodule pointer, a linked worktree pointer, a nested `.git`, a `.git` link and a bare repository, without following links
- [X] T003 [P] Test in `test/git-protection.test.js` that each of those is classified as data-model.md `Repository.layout` defines, on Windows, macOS and Linux paths
- [X] T004 Report `.git` entries and pointer targets from `scanFolder` in `src/infrastructure/files.js`, filling data-model.md `Repository.folder` and `Repository.data`
- [X] T005 Classify repositories in `src/domain/git-protection.js`, setting data-model.md `Repository.layout`, and add the refusals from contracts/cli.md "Failures" to `src/domain/folder-safety.js`

**Checkpoint**: `create` refuses unsupported layouts and is otherwise unchanged.

## Phase 3: User Story 1 - Nothing on GitHub changes (P1)

**Goal**: The sandbox can read from GitHub, but not write to it directly or through another tool.
**Independent test**: With a fake runner, `create` adds every rule in contracts/cli.md, confirms each, and stops if one is not in effect.

- [X] T006 [P] [US1] Test in `test/git-protection.test.js` that the rules match the "Network rules" table in contracts/cli.md, and that each rule has a sample request with its expected answer, including fetch, push, API, GraphQL, LFS, uploads and port 22
- [X] T007 [P] [US1] Test in `test/config.test.js` that GitHub hosts and the other hosts in that table are refused in the file and in `LAB_ALLOWED_HOSTS` with exit code 2, including subdomains, wildcards under them and ports
- [X] T008 [P] [US1] Test in `test/sbx.test.js` the exact arguments for host, method, path, query and port rules, and that unfamiliar, empty or cut-off check output counts as unknown
- [X] T009 [P] [US1] Test in `test/create.test.js`: a new sandbox gets every rule, deny before allow and before `allowedHosts`; a rerun adds nothing; a missing rule is added; a refused rule, a wrong answer and an unknown answer each stop with exit code 1 and say that the sandbox exists
- [X] T010 [US1] Add the rules and their sample requests to `src/domain/git-protection.js`
- [X] T011 [US1] Refuse the hosts in `src/domain/config.js`
- [X] T012 [US1] Add functions to `src/infrastructure/sbx.js` that add a rule and check a request for one sandbox, with every call limited by `--sandbox`
- [X] T013 [US1] Create the sandbox with `--static-mcp none` in `src/infrastructure/sbx.js`, and read the tool set from `sbx inspect`
- [X] T014 [US1] In `create` in `src/application/commands.js`, check every sample request, add only the rules whose request gets the wrong answer, check again, then print that GitHub is read-only

**Checkpoint**: GitHub writes are blocked in new sandboxes, as far as the assumptions hold.

## Phase 4: User Story 2 - The engineer controls branches and commits (P1)

**Goal**: Ordinary Git commands in the sandbox cannot change the project's branches or history.
**Independent test**: With a fake runner, `create` mounts `.git` read-only for each root repository, and an existing sandbox without that mount is left unchanged.

- [X] T015 [P] [US2] Test in `test/git-protection.test.js` how mounts from `sbx ls --json` are compared with each data-model.md `Repository.data`: present, missing, writable, letter case and Windows paths
- [X] T016 [P] [US2] Test in `test/create.test.js`: one and several repositories, a folder without one, a submodule covered by its parent, a rerun, and an existing sandbox that lacks the mount or the fixed tool set, which must stop before any change
- [X] T017 [US2] Compare mounts in `src/domain/git-protection.js`, and ignore the added `.git` mounts in `sameFolders` in `src/domain/folder-safety.js`, so that a rerun is not a conflict
- [X] T018 [US2] Pass `<project>/.git:ro` to `sbx create` and return mounts from `find` in `src/infrastructure/sbx.js`
- [X] T019 [US2] In `create` in `src/application/commands.js`, stop with the recovery steps from contracts/cli.md if a mount or the tool set is missing, and print that administrator rights in the sandbox may undo the local block

**Checkpoint**: Both protections are set by `create`.

## Phase 5: User Story 4 - An unprotected sandbox does not start (P2)

**Goal**: `run` starts only a sandbox whose protection is confirmed.
**Independent test**: Change each part in turn and see `run` refuse without starting the agent.

- [X] T020 [US4] Test every row of data-model.md "State" for `run` in `test/run.test.js`: missing rule, missing mount, another tool attached, replaced pointer, added repository, unreadable output, and an older sandbox. Assert the fix from contracts/cli.md, exit code 1 and that `sbx run` was never called
- [X] T021 [US4] Move the confirmation from `create` into one function in `src/application/commands.js` that both commands use, and pass file access to `run` from `bin/lab.js`
- [X] T022 [US4] Call it in `run` in `src/application/commands.js` before the agent starts. `run` must not add or change any protection

**Checkpoint**: This is the MVP. Engineers pull on the host, after stopping the sandbox.

## Phase 6: User Story 3 - The agent gets the latest upstream work (P2)

**Goal**: The agent can fast-forward the current branch, and the host never writes project files.
**Independent test**: `node --test test-git/pull.test.js` passes with real Git in temporary folders.

`pull-tool.mjs` and `check-pull.mjs` in `specs/003-block-agent-git-writes/probes/` show the behavior to keep. Review them, and do not copy them unread.

- [ ] T023 [P] [US3] Test in `test/runner.test.js` the new options for working folder, environment, time limit and absolute program path, and that `git` is never looked up in the working folder on Windows
- [ ] T024 [P] [US3] Port every case in `specs/003-block-agent-git-writes/probes/check-pull.mjs` to `test-git/pull.test.js`, using the real runner. Skip with a clear message if Git is missing. Keep it outside `test/`, so that `node --test` still needs no real tools
- [ ] T025 [P] [US3] Test the tool messages in `test/pull-server.test.js` with a fake runner: arguments, unknown tools and malformed input are refused, and Git's own text and the remote address are never returned
- [ ] T026 [P] [US3] Test in `test/create.test.js` and `test/run.test.js` that the tool is registered for one sandbox, that `run` records a new branch, and each reason in contracts/cli.md "Pull tool" for leaving it out
- [ ] T027 [US3] Add those options to `src/infrastructure/runner.js`, which stays the only file that starts a process
- [ ] T028 [US3] Put the harmless settings list and the refusals in `src/domain/pull.js`
- [ ] T029 [US3] Implement `pull_start` and `pull_finish` in `src/infrastructure/pull-server.js` through the runner, reading data-model.md `Pull.fixed` from the settings file at each call and keeping data-model.md `Pull.started` in memory only
- [ ] T030 [US3] Write the settings file for one sandbox from `src/infrastructure/pull-server.js`, in a `.lab-cli` folder in the engineer's home folder, readable only by them, and refuse if that is inside a mounted folder
- [ ] T031 [US3] Add an internal `pull-server` command to `bin/lab.js` that sbx starts and that is not shown in the usage text
- [ ] T032 [US3] Register the tool as `lab-pull-<name>` with `sbx mcp add` in `src/infrastructure/sbx.js`, using absolute paths. Only change that entry, and only if it differs
- [ ] T033 [US3] In `src/application/commands.js`, create with only that tool attached, or with `--static-mcp none` and the reason. Accept exactly that tool set when confirming, and record the current branch in `run`

**Checkpoint**: All stories work with the fake runner, and the pull works with real Git.

## Phase 7: Polish

- [X] T034 [P] (Done in `specs/004-step-by-step-readme`) Document in `README.md`: what is blocked, what stops working (D4), the pull, recovery for older sandboxes, and the limits, including `sudo`, direct use of `sbx run`, cloud sessions and the untested assumptions
- [ ] T035 [P] Add `node --test test-git/pull.test.js` as a step in `.github/workflows/test.yml`
- [ ] T036 Run `node --test` and `node --test test-git/pull.test.js` on Node 20 and Node 24
- [ ] T037 Measure the size of `bin` and `src`, and check with the engineer that lab-cli can still be read in 30 minutes. If not, simplify, or drop Phase 6 (Replaced by `006-locked-down-and-size-limit` T012: 1,400 lines and 60 minutes). The pull tool in Phase 6 does not fit without equal cuts
- [ ] T038 **Before anyone relies on this**: the engineer follows `specs/003-block-agent-git-writes/quickstart.md` with a real sbx and a disposable GitHub repository, on Windows, macOS and Ubuntu. If a GitHub write gets through, do not release

## Dependencies

- Setup → Foundational → US1 → US2 → US4 → US3 → Polish.
- US1 and US2 can be tested alone, but both change `create` in `src/application/commands.js` and calls in
  `src/infrastructure/sbx.js`, so do them in order.
- US4 needs both protections. US3 needs the tool set handling from T013 and the confirmation from T021.
- T001 and T038 need a real sbx, so only the engineer can do them. T001 does not block the other tasks.

## Parallel work

Within a phase, tasks marked [P] change different files:

- **Foundational**: T002 and T003
- **US1**: T006 to T009
- **US2**: T015 and T016
- **US3**: T023 to T026
- **Polish**: T034 and T035

US4 has one test file, so nothing in it runs in parallel.

## Implementation strategy

1. **MVP**: Phases 1 to 5. Both protections are set, and `run` refuses without them. Stop here and do T038 for this part.
2. **Then US3**: the pull tool is the largest part, and runs on the host. It can be left out, but FR-001 is then unmet.
3. **Release** only after T038 passes.
