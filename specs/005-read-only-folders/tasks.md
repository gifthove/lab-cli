# Tasks: Read-Only Context Folders

**Input**: Design documents from `specs/005-read-only-folders/`

**Branch**: `feature/documenting_tool`, the same as 003 and 004. Do not create another.

**Tests**: Required by the constitution. In each phase, write the tests first and see them fail.

## Phase 1: Setup

- [X] T001 The engineer finishes the write test in `lab-test-2` (done in `lab-test-3`): changing `.git` must fail with `Read-only file system`. Record the result in `specs/003-block-agent-git-writes/research.md` R12. If writing works, stop, because this design does not hold

## Phase 2: Foundational

- [X] T002 [P] Add `additional_workspaces`, as recorded in research.md R3, to the samples in `test-support/sbx-samples.js` and to `inspect` in `test-support/protection.js`, with a way to add context folders
- [X] T003 [P] Test in `test/lab.test.js` that `--read <folder>` is accepted anywhere after `create` and can be repeated, and that a missing folder, an option in its place, no project folder, and use with `run` or `doctor` each exit 2 and reach no command
- [X] T004 Read `--read` in `bin/lab.js`, pass the folders to `create` apart from the project folders, and add the option to the usage text

**Checkpoint**: `create` without `--read` behaves as before.

## Phase 3: User Story 1 - Give the agent folders to read (P1)

**Goal**: `create` shares context folders read-only and confirms it.
**Independent test**: With the fake runner, `create --read` passes `<folder>:ro`, and stops if sbx reports the folder as missing or writable.

- [X] T005 [P] [US1] Test in `test/sbx.test.js` that `inspect` returns the read-only folders with their place in the sandbox, that an absent `additional_workspaces` means none, and that an entry in another form counts as not recognized
- [X] T006 [P] [US1] Test in `test/folder-safety.test.js` the table "Folders of an existing sandbox" in data-model.md, with Windows, macOS and Linux paths and with `.git` entries ignored
- [X] T007 [P] [US1] Test in `test/create.test.js`: one and several context folders, the order of paths in contracts/cli.md, one named twice, one that is a repository in an unsupported layout, a rerun, other folders or access on a rerun, a new sandbox where one is missing or writable, and no Spec Kit files in it
- [X] T008 [US1] Return context folders from `inspect` in `src/infrastructure/sbx.js`, with data-model.md `ContextFolder.host` and `ContextFolder.target`
- [X] T009 [US1] Compare folders and access in `src/domain/folder-safety.js`
- [X] T010 [US1] In `create` in `src/application/commands.js`, mount, confirm and list the context folders as contracts/cli.md describes, and refuse an existing sandbox that differs

**Checkpoint**: The agent can read context folders if the engineer tells it where they are.

## Phase 4: User Story 2 - Refuse unsafe folders (P1)

**Goal**: A context folder that is unsafe stops `create` before sbx is asked for a sandbox.
**Independent test**: Name folders that each break one rule. Each is refused with one fix, and `sbx create` is never called.

- [X] T011 [P] [US2] Test in `test/folder-safety.test.js` the overlap rule of data-model.md `ContextFolder.host` on each system, with similar names such as `app` and `app-2`, and that `.credentials.json` counts as a credential in any letter case
- [X] T012 [P] [US2] Test in `test/create.test.js` that the home folder, a drive root, a missing folder, a credential file and an overlap are refused for context folders, that `.labignore` works there, and that all problems are reported together with those of project folders
- [X] T013 [US2] Add the overlap rule, its reason and fix, and `.credentials.json` to `src/domain/folder-safety.js`
- [X] T014 [US2] Check context folders in `safeFolders` in `src/application/commands.js`, without the rules for Git layouts, following data-model.md `ContextFolder.host`

**Checkpoint**: This is the MVP. T010 must not be released without this phase.

## Phase 5: User Story 3 - The agent knows what it can read (P2)

**Goal**: Claude Code is told about its context folders at every start, and no file is added.
**Independent test**: With the fake runner, `run` passes the exact text in contracts/cli.md, and without context folders only the first part of it.

- [X] T015 [P] [US3] Test in `test/sbx.test.js` the arguments of `sbx run` with and without instructions, including a path with spaces, and that nothing follows `--` except the option and its text
- [X] T016 [P] [US3] Test in `test/run.test.js`: the text for one and several folders, control characters in a path, another agent, a folder that is missing or cannot be opened, and a context folder that holds a nested repository, which must not stop the start
- [X] T017 [US3] Accept instructions in `start` in `src/infrastructure/sbx.js`
- [X] T018 [US3] In `run` in `src/application/commands.js`, check that each context folder can be opened, then pass the instructions, or print the note for another agent

**Checkpoint**: All stories work with the fake runner.

## Phase 6: Polish

- [X] T019 Document `--read` in `README.md`: an example in the steps for new and existing projects, the option in "Commands", `.credentials.json`, answers for the new refusals, and the limits: `sudo`, credentials added later, and that what the agent reads can be sent to Anthropic and copied into the project
- [X] T020 Break each new check on purpose in a scratch copy and confirm that a test in `test/` fails. Then run `node --test` on Node 20 and Node 24
- [ ] T021 Measure the size of `bin/` and `src/` together with T037 in `specs/003-block-agent-git-writes/tasks.md`, and simplify if lab-cli can no longer be read in 30 minutes (Replaced by `006-locked-down-and-size-limit` T012: 1,400 lines and 60 minutes)
- [ ] T022 The engineer follows `specs/005-read-only-folders/quickstart.md` with a real sbx on Windows, macOS and Ubuntu

## Dependencies

- Setup → Foundational → US1 → US2 → US3 → Polish.
- US2 and US3 can be tested alone, but both change `src/application/commands.js` after US1, so do them in order.
- T001 and T022 need a real sbx, so only the engineer can do them. T001 can run alongside the others, but its result decides whether
  they are worth finishing.

## Parallel work

Tasks marked [P] in the same phase change different files:

- **Foundational**: T002 and T003
- **US1**: T005 to T007
- **US2**: T011 and T012
- **US3**: T015 and T016

## Implementation strategy

1. **MVP**: T001 to T014. Folders are shared safely, and the engineer tells the agent where they are.
2. **Then**: T015 to T018, so that the agent knows by itself.
3. **Release**: only after T022, together with 003 and 004.
