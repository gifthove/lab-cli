# Feature Specification: Bootstrap Spec Kit

**Feature Branch**: `002-bootstrap-speckit` (suggested; not created)

**Created**: 2026-12-21

**Status**: Draft

**Input**: User description: "I want to bootstrap speckit when you create the sandbox"

## Clarifications

### Session 2026-12-21

- Q: What should `create` do when Spec Kit is already in the folder? → A: Still run the setup, adding only missing files. Nothing the engineer has is replaced.
- Q: If a project already uses a different version of Spec Kit from the one lab-cli provides, what should `create` do? → A: Leave Spec Kit as it is, say which version was found, and finish `create` successfully.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Start a project with Spec Kit ready (Priority: P1)

An engineer runs `create` for a project that does not use Spec Kit yet. When they start Claude Code in
the new sandbox, the Spec Kit commands are already available.

**Why this priority**: This is the feature. Without it, each engineer sets up Spec Kit by hand, or skips
it.

**Independent Test**: Run `create` on a project without Spec Kit, start the sandbox, and confirm that
`/speckit-specify` is available without any further setup.

**Acceptance Scenarios**:

1. **Given** a safe project folder without Spec Kit, **When** the engineer runs `create`,
   **Then** the sandbox is created, Spec Kit is added to the project, and the output says so.
2. **Given** that sandbox, **When** they run `run`, **Then** the Spec Kit commands are available in
   Claude Code.
3. **Given** a `doctor` or folder safety check fails, **When** they run `create`, **Then** no Spec Kit
   file is added.

---

### User Story 2 - Keep my existing work (Priority: P1)

An engineer runs `create` for a project that already uses Spec Kit, or has files of its own in the same
places. Nothing they wrote is changed.

**Why this priority**: The setup writes into the engineer's real project, so overwriting a constitution
or a command would lose work.

**Independent Test**: Run `create` on projects with complete and partial Spec Kit setups, and compare
every existing file before and after.

**Acceptance Scenarios**:

1. **Given** a project with a complete Spec Kit setup, **When** the engineer runs `create`, **Then** no
   project file changes and the output says that Spec Kit is already complete.
2. **Given** a project with its own file where Spec Kit would place one, **When** they run `create`,
   **Then** that file is left exactly as it was and the output names it.
3. **Given** a previous `create` succeeded, **When** they run the same command again, **Then** nothing
   changes and the exit code is zero.
4. **Given** a project whose Spec Kit setup is missing some files, **When** they run `create`, **Then**
   only the missing files are added and every existing file is left exactly as it was.
5. **Given** a project that uses a different version of Spec Kit, **When** they run `create`, **Then**
   no Spec Kit file is added or changed, the output gives the version found and the version lab-cli
   provides, and the exit code is zero.

---

### User Story 3 - Opt out for a project (Priority: P2)

An engineer does not want Spec Kit in a particular project. They opt out when they run `create` and get
a normal sandbox.

**Why this priority**: Setup adds files to a real project, so engineers need a way to decline. Most will
use the default.

**Independent Test**: Run `create` with the opt-out on a project without Spec Kit, and confirm that the
sandbox works and no project file was added.

**Acceptance Scenarios**:

1. **Given** a project without Spec Kit, **When** the engineer runs `create` with `--no-speckit`,
   **Then** the sandbox is created, no project file is added, and the output says that Spec Kit setup
   was skipped.
2. **Given** a project that already uses Spec Kit, **When** they run `create` with `--no-speckit`,
   **Then** its Spec Kit files are left exactly as they were.
3. **Given** an engineer opted out earlier, **When** they run `create` without `--no-speckit`, **Then**
   Spec Kit is added.

---

### User Story 4 - Recover from a failed setup (Priority: P2)

Spec Kit setup fails partway, for example because the disk is full. The engineer learns what happened
and finishes by running the same command again.

**Why this priority**: Setup writes to the engineer's disk, so failures can happen, but they are not the
usual case.

**Independent Test**: Make the setup fail, confirm the message and exit code, then run `create` again.

**Acceptance Scenarios**:

1. **Given** the sandbox was created but Spec Kit setup fails, **When** `create` stops, **Then** it says
   that the sandbox exists, gives a one-line fix, and exits non-zero.
2. **Given** that failure has been resolved, **When** they run the same command again, **Then** only the
   missing parts are added and the exit code is zero.

### Edge Cases

- **Several folders**: only the first folder given to `create` is set up. The others are not changed.
- **Sandbox already exists without Spec Kit**: running `create` again adds it, like any other missing
  part.
- **Unknown Spec Kit version**: if Spec Kit files are present but their version cannot be determined,
  they are treated as a different version, unless they match the files lab-cli provides.
- **Unsupported agent**: if Spec Kit does not support the configured agent, `create` stops before it
  changes anything, and the fix mentions `--no-speckit`.
- **Project that is not a Git repository**: setup still works, and no repository is created.
- **Folder that cannot be written to**: `create` stops with a one-line fix.
- **Scripts that Git has changed**: if existing Spec Kit scripts cannot run in the sandbox, because they
  have Windows line endings or no permission to run, `create` names them and gives a fix. It does not
  change them.
- **`create` is killed partway**: running it again finishes the setup and leaves no temporary files.
- **Link that leads outside the project**: if a Spec Kit file would be written through one, `create`
  stops before it changes anything and names the link.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `create` MUST be able to set up Spec Kit in the first folder it is given.
- **FR-002**: `create` MUST set up Spec Kit by default. The engineer MUST be able to opt out for a single
  `create` with the option `--no-speckit`.
- **FR-015**: When the engineer opts out, `create` MUST add no Spec Kit files, MUST leave any existing
  ones unchanged, and MUST say that setup was skipped. Everything else MUST work as usual.
- **FR-003**: Setup MUST start only after all `doctor` and folder safety checks have passed.
- **FR-004**: Setup MUST make the Spec Kit commands available to the configured agent, with no further
  steps by the engineer.
- **FR-005**: Setup MUST NOT change, overwrite or delete any file that already exists in the project.
- **FR-006**: If existing files prevent part of the setup, `create` MUST name each one.
- **FR-007**: If the same version of Spec Kit is already in the folder, `create` MUST still run the
  setup. It MUST change nothing if no file is missing, and say so.
- **FR-016**: If a different version of Spec Kit is in the folder, `create` MUST NOT add or change any
  Spec Kit file. It MUST report both versions and finish successfully.
- **FR-008**: If files of the same version are missing, whether from an interrupted setup or because they
  were removed, `create` MUST add only those files.
- **FR-009**: A setup failure MUST stop `create` with a non-zero exit code and a one-line fix, and MUST
  say that the sandbox exists if it does.
- **FR-010**: Every new setup made with the same version of lab-cli MUST use the same version of Spec Kit.
- **FR-011**: `create` MUST list what it added to the project, and MUST NOT stage or commit it.
- **FR-012**: Setup MUST NOT require the engineer to install anything else on their machine.
- **FR-013**: Setup MUST NOT allow any network host beyond the configured ones.
- **FR-014**: Setup MUST behave the same on Windows, macOS and Linux.

### Key Entities

- **Spec Kit setup**: the files that make Spec Kit work in a project: its templates, scripts, starting
  constitution and agent commands. It has a version, and is absent, partial or complete.
- **Project folder**: the first folder given to `create`. It receives the setup.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An engineer can start their first specification immediately after opening the sandbox, with
  no manual setup steps.
- **SC-002**: Across all test cases, no file that existed before `create` is changed.
- **SC-003**: Running `create` twice leaves the same project files as running it once, in 100% of test
  cases.
- **SC-004**: Setup adds less than one minute to `create` on a normal connection.
- **SC-005**: Every setup failure in testing gives a non-zero exit code and a one-line fix.

## Assumptions

- Spec Kit is the open source toolkit already used in the lab-cli repository.
- The engineer's project receives Spec Kit's standard starting constitution. Supplying a company
  constitution is a separate feature.
- The opt-out applies to one `create` command and is not remembered. There is no setting that turns
  Spec Kit off for everyone.
- The engineer decides whether to commit the added files.
- lab-cli provides the Spec Kit files itself and copies them into the project, so setup needs no network
  access and nothing else is installed on the engineer's machine.
- This extends the `create` command from `001-governed-sandbox-setup`. All of its rules still apply.
- Out of scope: upgrading or removing Spec Kit, setting it up in more than one folder, and running any
  Spec Kit command for the engineer.
