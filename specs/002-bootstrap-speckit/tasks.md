# Tasks: Bootstrap Spec Kit

**Input**: Design documents from `specs/002-bootstrap-speckit/`

**Tests**: Required by the constitution. In each phase, write the tests first and see them fail.

## Phase 1: Setup

- [X] T001 Add the Spec Kit 1.5.1 files and license under `speckit/`, named as in research R3

## Phase 2: Foundational

- [X] T002 Test in `test/speckit.test.js` that the bundle is complete and matches the hashes Spec Kit recorded
- [X] T003 Read the bundle in `src/infrastructure/speckit.js`

## Phase 3: User Story 1 - Start a project with Spec Kit ready (P1)

**Goal**: `create` adds Spec Kit to a project without it.
**Independent test**: `create` on an empty folder adds every file; a failed check adds none.

- [X] T004 [P] [US1] Test a new project, several folders, failed checks and an unsupported agent in `test/create-speckit.test.js`
- [X] T005 [P] [US1] Test planning for an absent setup in `test/speckit.test.js`
- [X] T006 [US1] Plan the setup in `src/domain/speckit.js`, following the `Setup plan` table in data-model.md
- [X] T007 [US1] Read and add project files in `src/infrastructure/speckit.js`, with executable scripts
- [X] T008 [US1] Add the setup step to `src/application/commands.js` and pass its file access from `bin/lab.js`

## Phase 4: User Story 2 - Keep my existing work (P1)

**Goal**: No existing file changes.
**Independent test**: Compare every file before and after `create` on complete, partial and different-version projects.

- [X] T009 [US2] Test complete, partial, edited, different-version and unknown-version projects in `test/speckit.test.js` and `test/create-speckit.test.js`
- [X] T010 [US2] Test blocked paths and links that lead outside the project in `test/speckit.test.js`
- [X] T011 [US2] Handle versions, kept files and blocked paths in `src/domain/speckit.js`, `src/infrastructure/speckit.js` and `src/application/commands.js`

## Phase 5: User Story 3 - Opt out for a project (P2)

**Goal**: `--no-speckit` skips the setup.
**Independent test**: `create --no-speckit` adds no file.

- [X] T012 [US3] Test the option in `test/lab.test.js` and `test/create-speckit.test.js`
- [X] T013 [US3] Accept the option in `bin/lab.js` and honor it in `src/application/commands.js`

## Phase 6: User Story 4 - Recover from a failed setup (P2)

**Goal**: A rerun finishes an interrupted setup.
**Independent test**: Make a write fail, check the message, then rerun.

- [X] T014 [US4] Test a failed write and the rerun in `test/create-speckit.test.js`, and cleanup in `test/speckit.test.js`
- [X] T015 [US4] Report the failure in `src/application/commands.js` and remove partly written files in `src/infrastructure/speckit.js`

## Phase 7: Polish

- [X] T016 [P] Document the behavior, the option and how to refresh the bundle in `README.md`
- [X] T017 Run the full suite on Node 20 and Node 24
- [ ] T018 Follow `specs/002-bootstrap-speckit/quickstart.md` with a real sbx on Windows, macOS and Ubuntu

## Dependencies

Setup → Foundational → US1 → US2, US3 and US4 → Polish. US2, US3 and US4 change the same files, so do them
in order. T004 and T005 can be written together. T016 can be done alongside T017.

## Implementation Strategy

User Story 1 is the smallest useful version, but don't release it without User Story 2, which protects
existing work.

## Phase 8: Convergence

- [X] T019 Make each file in `src/infrastructure/speckit.js` appear under its final name only once it is completely written, without ever replacing an existing file, so that a rerun finishes a setup that was killed partway; test it in `test/speckit.test.js` and `test/create-speckit.test.js` per FR-008, US4/AC2, Constitution III (partial)
- [X] T020 Warn from `src/application/commands.js`, with a one-line fix, when an existing Spec Kit shell script has Windows line endings, which stop it running in the sandbox; name each script, leave it unchanged, and test it in `test/create-speckit.test.js` per FR-004, FR-014 (partial)
- [X] T021 Say that the sandbox exists, if it does, when blocked paths stop the setup in `src/application/commands.js`; test it in `test/create-speckit.test.js` per FR-009 (partial)
- [X] T022 Test in `test/create-speckit.test.js` that `--no-speckit` leaves an existing, incomplete setup exactly as it was per US3/AC2, T012 (partial)

## Phase 9: Convergence

- [X] T023 Warn on macOS and Linux, with a one-line fix, when an existing Spec Kit shell script has no permission to run, as after a commit from Windows; name each script, leave it unchanged, and test it in `test/create-speckit.test.js`; change `src/infrastructure/speckit.js` and `src/application/commands.js` per FR-004, FR-014 (partial)
- [X] T024 Remove temporary files left in the project by a killed run, in `src/infrastructure/speckit.js` and `src/application/commands.js`; test it in `test/speckit.test.js` and `test/create-speckit.test.js` per SC-003, Constitution III (partial)
