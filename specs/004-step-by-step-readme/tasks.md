# Tasks: Step-by-Step README

**Input**: Design documents from `specs/004-step-by-step-readme/`

**Branch**: `feature/documenting_tool`, the same as 003. Do not create another.

**Tests**: One small automated test. The steps themselves are tested by people, with quickstart.md.

## Phase 1: Setup

- [X] T001 [P] Mark `bin/lab.js` as executable in Git with `git update-index --chmod=+x`, without changing its text (research.md R3)
- [X] T002 [P] Check the syntax of `sbx cp`, `sbx stop` and `sbx rm` in Docker's documentation and record it in `specs/004-step-by-step-readme/research.md`

## Phase 2: Foundational

- [X] T003 Test in `test/readme.test.js` that lab-cli accepts every `lab` and `node ../lab-cli/bin/lab.js` command in the code blocks of `README.md`, using replaced commands so that nothing starts. Fail if none is found
- [X] T004 Replace `README.md` with the section headings from contracts/readme.md, in order. Write "What lab-cli does" and "Before you start", and move today's reference text to "Reference" unchanged

**Checkpoint**: Nothing from the old README is lost.

## Phase 3: User Story 1 - Set up from nothing (P1)

**Goal**: Someone new gets lab-cli and a passing machine check.
**Independent test**: quickstart.md step 1.

- [X] T005 [US1] Write "Step 1: Get lab-cli" in `README.md` from commands A in contracts/readme.md, starting at the root, with a version for each system where they differ
- [X] T006 [US1] Add the answers about `lab` not being found and `FAIL` results to "If something goes wrong" in `README.md`

## Phase 4: User Story 2 - Start a new project in its own folder (P1)

**Goal**: From an empty folder to a signed-in agent, without leaving the folder.
**Independent test**: quickstart.md step 2.

- [X] T007 [US2] Write "Step 2: Start a new project" in `README.md` from commands B, with `git init` before `lab create` and the reason
- [X] T008 [US2] Add the answers about refused folders, names already used and a repository added later to "If something goes wrong" in `README.md`

## Phase 5: User Story 3 - Use a repository that already exists (P1)

**Goal**: An existing repository gets a sandbox, and its files and commits do not change.
**Independent test**: quickstart.md steps 3 and 4.

- [X] T009 [US3] Write "Or use an existing repository" in `README.md` from commands C: on the machine or cloned first, what to check, what lab-cli adds, and `--no-speckit`
- [X] T010 [US3] Add the answers about credential files and repository layouts to "If something goes wrong" in `README.md`

**Checkpoint**: This is the MVP. New and existing projects are both covered.

## Phase 6: User Story 4 - Come back later (P2)

**Goal**: Someone with a sandbox can start it again, keep the work and solve a refusal.
**Independent test**: quickstart.md step 5.

- [X] T011 [US4] Write "Work every day" in `README.md` from commands D, including stopping the sandbox before a pull (research.md R5)
- [X] T012 [US4] Write "What the agent cannot do" in `README.md`: what is blocked, what stops working (003 spec, D4), and the limits: `sudo`, `sbx run` used directly, cloud sessions, and protection not yet confirmed
- [X] T013 [US4] Add the remaining answers from contracts/readme.md to "If something goes wrong" in `README.md`, including the recovery of older sandboxes with the syntax from T002

## Phase 7: Polish

- [X] T014 Correct the "Reference" section in `README.md` against the code: `lab` commands, what `run` checks, GitHub hosts refused in `allowedHosts`, and the limits that changed
- [X] T015 Compare `README.md` with FR-001 to FR-016 and with every failure message in `src/` and `bin/lab.js`, and correct what is missing
- [X] T016 Follow commands A to C in `README.md` on Linux with scratch copies, as far as possible without sbx, and run `node --test`
- [ ] T017 The engineer follows `specs/004-step-by-step-readme/quickstart.md` with a real sbx on Windows, macOS and Ubuntu

## Dependencies

- Setup → Foundational → US1 → US2 → US3 → US4 → Polish.
- Each story can be tested alone after US1, but all of them edit `README.md`, so do them in order.
- T013 needs T002. T017 needs a real sbx and people, so only the engineer can arrange it.
- The wording "not yet confirmed" stays until T038 in `specs/003-block-agent-git-writes/tasks.md` passes.

## Parallel work

Only T001 and T002. Every story changes the same file.

## Implementation strategy

1. **MVP**: T001 to T010. It covers new and existing projects.
2. **Then**: T011 to T016, which finish the README.
3. **Release**: only after T017, and together with 003.
