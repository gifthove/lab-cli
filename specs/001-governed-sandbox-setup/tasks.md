---

description: "Task list for Governed Sandbox Setup"
---

# Tasks: Governed Sandbox Setup

**Input**: Design documents from `/specs/001-governed-sandbox-setup/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/

**Tests**: Included, because the constitution requires automated tests for every behavior change.

**Organization**: Tasks are grouped by user story so that each story can be built and tested separately.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no unfinished prerequisites)
- **[Story]**: The user story the task belongs to
- Paths are relative to the repository root. Document names refer to this feature's directory

## Phase 1: Setup

**Purpose**: Create the project and settle the unknowns about sbx

- [X] T001 Create `package.json` with `"type": "module"`, a `lab` bin entry for `bin/lab.js`, `engines` set to Node 20 or later, a `test` script running `node --test`, and no dependencies
- [X] T002 [P] Create `lab.config.json` with the example values from contracts/configuration.md
- [X] T003 [P] Create `.github/workflows/test.yml` to run `node --test` on Windows, macOS and Ubuntu, each with Node 20 and a current LTS release
- [ ] T004 [P] On a machine with a real sbx, run probes P1 to P4 from plan.md using a dummy key, and record the commands, exit codes and output shapes in `specs/001-governed-sandbox-setup/research.md` with all personal and secret data removed

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Shared pieces that every command needs

**⚠️ CRITICAL**: No user story can be completed until this phase is done

- [X] T005 [P] Create the fake runner in `test-support/fake-runner.js` per contracts/runner.md: scripted results, ordered call record, and failure on any unscripted call
- [X] T006 [P] Write runner tests in `test/runner.test.js` that inject a fake process starter and cover: argument lists without a shell, program not found, non-zero exit, interactive mode, `.cmd` tools using a shell only on Windows, and rejection of unsafe shell arguments
- [X] T007 [P] Write settings and input tests in `test/config.test.js` for valid values and every invalid case of data-model.md `Settings.allowedHosts`, data-model.md `Settings.agent` and data-model.md `Sandbox.name`, plus unknown settings
- [X] T008 [P] Write an architecture test in `test/architecture.test.js` that fails if any file other than `src/infrastructure/runner.js` imports `child_process`, if `src/domain/` imports from another layer or uses I/O modules, if `src/application/` imports from `src/infrastructure/`, or if `package.json` lists dependencies
- [X] T009 Implement the runner in `src/infrastructure/runner.js` per contracts/runner.md (depends on T006)
- [X] T010 Implement validation in `src/domain/config.js` for data-model.md `Settings.allowedHosts`, data-model.md `Settings.agent` and data-model.md `Sandbox.name`, with a one-line fix for each error (depends on T007)
- [X] T011 Implement loading of `lab.config.json`, located relative to the tool, in `src/infrastructure/files.js`, with load tests for missing and malformed files in `test/files.test.js`
- [X] T012 Implement `bin/lab.js`: parse arguments, load and validate settings before any command, wire real dependencies, print failures with a `Fix:` line, and set exit codes per contracts/cli.md, with usage and invalid-configuration tests in `test/lab.test.js` (depends on T009, T010, T011)

**Checkpoint**: Invalid usage and invalid configuration stop with exit code 2 and a fix

---

## Phase 3: User Story 1 - Check that my machine is ready (Priority: P1) 🎯 MVP

**Goal**: `doctor` reports whether the machine is ready and how to fix anything that is not

**Independent Test**: Run `doctor` with each prerequisite present and then missing, and compare the
printed results and exit code

### Tests for User Story 1

> Write these first and confirm that they fail

- [X] T013 [P] [US1] Write tests in `test/checks.test.js` for the rules of data-model.md `CheckResult.name`, data-model.md `CheckResult.ok` and data-model.md `CheckResult.fix`, the overall outcome, the Node version limit, the network preset outcomes in FR-026, and an advisory leaving the outcome unchanged
- [X] T014 [P] [US1] Write tests in `test/sbx.test.js` for sbx presence, sign-in, network preset and stored-key lookups, using output shapes recorded in T004, including unrecognized output and proof that only the names-only secret listing is called
- [X] T015 [P] [US1] Write `doctor` tests in `test/doctor.test.js` for all five US1 acceptance scenarios, sbx missing, an unreadable secret store, and no secret value or raw sbx output being printed

### Implementation for User Story 1

- [X] T016 [P] [US1] Implement check results, fixes, the overall outcome, the network preset rule (FR-026) and the API key advisory in `src/domain/checks.js`, following data-model.md `CheckResult.name`, data-model.md `CheckResult.ok`, data-model.md `CheckResult.fix`, data-model.md `Advisory.message` and data-model.md `Advisory.fix`
- [X] T017 [P] [US1] Implement presence, sign-in, network preset and stored-key lookups in `src/infrastructure/sbx.js`, following research.md R6, R7 and R9 as confirmed by T004 (depends on T004, T009)
- [X] T018 [US1] Implement `doctor` in `src/application/commands.js`, running every check and printing results per contracts/cli.md (depends on T016, T017)
- [X] T019 [US1] Connect `doctor` in `bin/lab.js` and confirm that `test/doctor.test.js` passes

**Checkpoint**: `doctor` is usable on its own

---

## Phase 4: User Story 2 - Create a governed sandbox safely (Priority: P1)

**Goal**: `create` produces a sandbox with approved hosts and no unapproved credential files

**Independent Test**: Run `create` against safe and unsafe folders, and confirm which runs produce a
sandbox and which stop without changing anything

### Tests for User Story 2

> Write these first and confirm that they fail

- [X] T020 [P] [US2] Write tests in `test/folder-safety.test.js` for every problem kind of data-model.md `ProjectFolder.problems`, using Windows, macOS and Linux path styles, all credential names in mixed letter case, and valid and invalid `.labignore` entries
- [X] T021 [P] [US2] Extend `test/files.test.js` with temporary-folder scan tests: nested, hidden and dependency folders, a folder named `.env`, links by name, links not followed, unreadable content, and data-model.md `ProjectFolder.path` resolution
- [X] T022 [P] [US2] Extend `test/sbx.test.js` with tests for listing sandboxes, creating one, and listing and adding sandbox-scoped rules, using shapes from T004, including unrecognized output and machine-wide rules not counting as sandbox rules
- [X] T023 [P] [US2] Write `create` tests in `test/create.test.js` for all seven US2 acceptance scenarios, every row of the state table in data-model.md, several folders, and a rule failure followed by a successful rerun; use the call record to prove that refusals change nothing

### Implementation for User Story 2

- [X] T024 [P] [US2] Implement unsafe path, credential name and `.labignore` rules in `src/domain/folder-safety.js`, following data-model.md `ProjectFolder.problems` and taking the platform as input
- [X] T025 [P] [US2] Implement path resolution and the full folder scan in `src/infrastructure/files.js`, following data-model.md `ProjectFolder.path` and research.md R10, and reading no file contents except `.labignore`
- [X] T026 [US2] Extend `src/infrastructure/sbx.js` with sandbox lookup, creation and sandbox-scoped rules per research.md R4, R5 and R8, returning data-model.md `Sandbox.name`, data-model.md `Sandbox.agent` and data-model.md `Sandbox.folders` (depends on T017)
- [X] T027 [US2] Implement `create` in `src/application/commands.js` with the step order in contracts/cli.md, comparing data-model.md `Sandbox.agent` and data-model.md `Sandbox.folders` for conflicts (depends on T018, T024, T025, T026)
- [X] T028 [US2] Connect `create` in `bin/lab.js` and confirm that `test/create.test.js` passes

**Checkpoint**: `doctor` and `create` both work

---

## Phase 5: User Story 3 - Start Claude Code in my sandbox (Priority: P2)

**Goal**: `run` opens Claude Code in an existing sandbox

**Independent Test**: Run `run` with an existing name and with an unknown name

### Tests for User Story 3

> Write these first and confirm that they fail

- [X] T029 [US3] Write `run` tests in `test/run.test.js` for both US3 acceptance scenarios, sbx missing, the agent's exit code being returned, and no `doctor` or folder checks being repeated

### Implementation for User Story 3

- [X] T030 [US3] Extend `src/infrastructure/sbx.js` with an interactive start using `sbx run <agent> --name <name>` per research.md R4 (depends on T026)
- [X] T031 [US3] Implement `run` in `src/application/commands.js` per contracts/cli.md (depends on T027, T030)
- [X] T032 [US3] Connect `run` in `bin/lab.js` and confirm that `test/run.test.js` passes

**Checkpoint**: The full daily workflow works

---

## Phase 6: User Story 4 - Set the policy in one place (Priority: P3)

**Goal**: Settings come from one file, with visible environment overrides

**Independent Test**: Change each setting in the file, then through its environment variable, and
confirm which value takes effect

### Tests for User Story 4

> Write these first and confirm that they fail

- [X] T033 [P] [US4] Extend `test/config.test.js` with override tests covering data-model.md `Settings.overridden`, full replacement of the host list, hosts not in the file, and empty or invalid variables
- [X] T034 [P] [US4] Write tests in `test/settings.test.js` for all three US4 acceptance scenarios and for the `NOTE` line appearing in `create` and `run`

### Implementation for User Story 4

- [X] T035 [US4] Implement `LAB_ALLOWED_HOSTS` and `LAB_AGENT` in `src/domain/config.js` per contracts/configuration.md, recording data-model.md `Settings.overridden` (depends on T010)
- [X] T036 [US4] Pass the environment into settings in `bin/lab.js` (depends on T032, T035)
- [X] T037 [US4] Print the `NOTE` line for overridden settings that `create` and `run` use in `src/application/commands.js` (depends on T031, T035)

**Checkpoint**: All four stories work

---

## Phase 7: Polish & Cross-Cutting Concerns

- [X] T038 [P] Write `README.md` with prerequisites, the three commands, settings, `.labignore`, and the limits recorded in the spec and research.md R9 and R10
- [ ] T039 Review everything in `bin/` and `src/` against Principle VII: simplify anything unclear, and have someone new to the code confirm that they can read it in 30 minutes (Replaced by `006-locked-down-and-size-limit` T012: 1,400 lines and 60 minutes)
- [ ] T040 Confirm that `.github/workflows/test.yml` passes on Windows, macOS and Ubuntu
- [ ] T041 Follow `specs/001-governed-sandbox-setup/quickstart.md` on Windows, macOS and Ubuntu with a real sbx, and time the first run against SC-001

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup**: T004 needs a person with a real sbx. It blocks T014, T017 and T022, and everything after
  them. Work that does not touch `src/infrastructure/sbx.js` can go ahead without it
- **Foundational**: needs T001 and T002
- **User stories**: need Foundational
- **Polish**: needs all four stories

### User Story Dependencies

```text
Setup → Foundational → US1 → US2 → US3 → US4 → Polish
```

- **US1** depends on no other story
- **US2** uses the `doctor` checks from US1
- **US3** uses the sandbox lookup from US2, but can be tested alone with the fake runner
- **US4** settings work (T033, T035) can start after Foundational; T034, T036 and T037 need US3

### Parallel Opportunities

- **Setup**: T002, T003 and T004
- **Foundational**: T005 to T008
- **US1**: T013 to T015, then T016 and T017
- **US2**: T020 to T023, then T024 and T025
- **US4**: T033 and T034

Stories share `commands.js`, `sbx.js` and `bin/lab.js`, so build them in order, not in parallel.

---

## Parallel Example: User Story 2

```text
Task: T020 folder safety tests in test/folder-safety.test.js
Task: T021 folder scan tests in test/files.test.js
Task: T022 sbx tests in test/sbx.test.js
Task: T023 create tests in test/create.test.js
```

---

## Implementation Strategy

### MVP First

1. Complete Setup, Foundational and US1.
2. Stop and try `doctor` on real machines. It is useful on its own and proves the sbx assumptions.

### Incremental Delivery

1. Add US2 so that engineers can create sandboxes.
2. Add US3 to complete the daily workflow.
3. Add US4 for environment overrides. The configuration file already works from Foundational.
4. Finish Polish before the first release.

## Phase 8: Convergence

- [X] T042 CRITICAL: Make `readPreset` in `src/infrastructure/sbx.js` return unknown, so that `doctor` prints FAIL, when sbx's implicit fallback deny is the only sign of a preset; return Locked Down only on evidence recorded from a real sbx in T004, and cover both cases in `test/sbx.test.js` and `test/doctor.test.js` per FR-026 and Constitution II (contradicts)
- [X] T043 Make `readPreset` in `src/infrastructure/sbx.js` treat every machine-wide allow that is effectively open as Open, including `0.0.0.0/0`, `::/0`, `**:*`, `*.*` and whole top-level domains such as `**.com`, without failing the real Balanced rules recorded in T004, and cover these in `test/sbx.test.js` per FR-026 (partial)
- [X] T044 Remove control characters from the agent and folder names that conflict messages in `src/application/commands.js` take from sbx, test this in `test/create.test.js` and `test/run.test.js`, and describe these two values as the exception to the "never printed" rule in `specs/001-governed-sandbox-setup/contracts/cli.md` per plan: contracts/cli.md output rules (contradicts)

## Phase 9: Convergence

- [X] T045 (Replaced by `006-locked-down-and-size-limit` T001 and T002, without needing T004) Make `readPreset` in `src/infrastructure/sbx.js` return Locked Down, so that `doctor` prints OK, using the difference between real Locked Down and no-preset output recorded in T004; add both samples to `test-support/sbx-samples.js`, test them in `test/sbx.test.js`, and remove the related limit from `src/domain/checks.js` and `README.md` (blocked by T004) per FR-026 (contradicts)
- [ ] T046 Confirm from the signed-out output recorded in T004 that `inspectMachine` in `src/infrastructure/sbx.js` reports a signed-out user, correct the check if `sbx ls` still succeeds, and test the real output in `test/sbx.test.js` and `test/doctor.test.js` (blocked by T004) per FR-001 and US1/AC3 (partial)
- [X] T047 Refuse the home folder, and any folder that contains it, when reached by another path such as `\\localhost\C$\Users\sam` or `/System/Volumes/Data/Users/sam`, by comparing file system identity in `src/infrastructure/files.js` as well as path text, with tests in `test/files.test.js` and `test/create.test.js` per FR-010 and SC-002 (partial)
- [X] T048 Look up the home folder inside the error handling of `main` in `bin/lab.js`, stop with exit code 1 and a one-line fix when `create` cannot determine it, and test this in `test/lab.test.js` per FR-025 (partial)
