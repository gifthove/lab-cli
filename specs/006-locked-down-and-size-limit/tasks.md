# Tasks: Accept Locked Down and Set an Honest Size Limit

**Input**: Design documents from `specs/006-locked-down-and-size-limit/`

**Branch**: `feature/documenting-tool-2`. Do not create another.

**Tests**: Required by the constitution. Write the tests of each story first and see them fail.

## Phase 1: User Story 1 - Use the strictest network preset (P1)

**Goal**: Denied by default passes, whatever the preset is called.
**Independent test**: `node --test test/sbx.test.js test/checks.test.js test/doctor.test.js`

- [X] T001 [US1] Test every row of data-model.md `NetworkDefault` in `test/sbx.test.js`, `test/checks.test.js` and `test/doctor.test.js`
- [X] T002 [US1] Replace `readPreset` in `src/infrastructure/sbx.js` and the preset rule and fixes in `src/domain/checks.js` per contracts/cli.md
- [X] T003 [US1] Name the preset in the fix when a sandbox cannot be created, in `src/infrastructure/sbx.js`, tested in `test/create.test.js`

## Phase 2: User Story 4 - Remove what is no longer used (P3)

Done early, because it makes room for the size limit.

- [X] T004 [US4] Test in `test/runner.test.js` that `az` is refused and that no shell is used
- [X] T005 [US4] Remove `az`, the shell path and `platform` from `src/infrastructure/runner.js`

## Phase 3: User Story 3 - Trust the size limit (P2)

- [X] T006 [US3] Amend Principle VII in `.specify/memory/constitution.md` to version 2.0.0, with the reason and effect
- [X] T007 [US3] Test the limits of data-model.md `SizeLimit` in `test/architecture.test.js`, and see each one fail when it is passed

## Phase 4: User Story 2 - Be guided to Locked Down (P1)

- [X] T008 [US2] Recommend Locked Down in `README.md`, explain blocked downloads and resets, remove `az`, and stay within 492 lines

## Phase 5: Polish

- [X] T009 Mark what this feature replaces in the documents of features 001, 003, 004 and 005
- [X] T010 Run all tests, and confirm at most 1,387 lines of code and 492 of README

## Phase 6: Before a release, by people

- [ ] T011 Follow "With a real sbx" in quickstart.md
- [ ] T012 Do the timed reading in quickstart.md with someone new to the code, and record the time in research.md R4

## Phase 7: Convergence

- [X] T013 CRITICAL: Make `readNetworkDefault` in `src/infrastructure/sbx.js` count a denial of `**` only if its `actions` include `net:connect:tcp`, so that `doctor` prints FAIL when only UDP or some HTTP requests are denied or the actions are missing; test each case in `test/sbx.test.js` per FR-001, FR-002 and Constitution II (contradicts)
- [X] T014 Name Locked Down in the fix for an open network in `src/domain/checks.js`, as contracts/cli.md describes, and test the wording for the Open preset in `test/doctor.test.js` per FR-004 (partial)
