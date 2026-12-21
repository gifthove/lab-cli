# Feature Specification: Read-Only Context Folders

**Feature Branch**: `feature/documenting_tool` (current branch, no new one was created)

**Created**: 2026-12-21

**Status**: Planned

**Input**: User description: "When creating the sandbox we want to be able to specify other folders that the agent will have access to and should be able to read from for context and memory"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Give the agent folders to read (Priority: P1)

An engineer creates a sandbox for a project and names one or more other folders, such as shared documentation, notes or a related
repository. The agent can read everything in them, and cannot change them.

**Why this priority**: This is the feature. Today every extra folder can also be changed by the agent, so engineers cannot
share reference material safely.

**Independent Test**: Create a sandbox with one project folder and one context folder. In the sandbox, read a file in the context
folder, then try to change, add and delete files there. Reading works and every change fails.

**Acceptance Scenarios**:

1. **Given** a project folder and a context folder, **When** the engineer creates the sandbox, **Then** the agent can edit the
   project and can only read the context folder.
2. **Given** several context folders, **When** the sandbox is created, **Then** all of them can be read and none can be changed.
3. **Given** the engineer edits a file in a context folder on their machine, **When** the agent reads it again, **Then** it sees
   the new content without the sandbox being created again.
4. **Given** no context folder is named, **When** the sandbox is created, **Then** everything works as it does today.

---

### User Story 2 - Refuse unsafe folders (Priority: P1)

The engineer names a context folder that holds credentials or is too broad, such as their home folder. lab-cli refuses it and
says what to do.

**Why this priority**: Being able to read a secret is enough to leak it, so read-only access needs the same checks.

**Independent Test**: Name folders that each break one rule. Each is refused with a reason and a fix, and no sandbox is created.

**Acceptance Scenarios**:

1. **Given** a context folder that contains a file that looks like a credential, **When** the engineer creates the sandbox,
   **Then** it is refused, the file is named and its contents are not shown.
2. **Given** the home folder or the root of a drive as a context folder, **When** they create the sandbox, **Then** it is refused.
3. **Given** a context folder that is inside a project folder, contains one, or is the same folder, **When** they create the
   sandbox, **Then** it is refused, because it would be unclear whether the agent may change it.
4. **Given** a safe project and one unsafe context folder, **When** they create the sandbox, **Then** nothing is created.

---

### User Story 3 - The agent knows what it can read (Priority: P2)

When the agent starts, it knows which context folders it has and where they are. The engineer does not need to explain this in
every session.

**Why this priority**: Folders the agent does not know about give no context. Until this exists, the engineer can type the
location into the conversation.

**Independent Test**: Start a new session and ask the agent which extra folders it can read. It names each one correctly.

**Acceptance Scenarios**:

1. **Given** a sandbox with context folders, **When** a session starts, **Then** the agent can name each folder and knows that it
   is read-only.
2. **Given** the engineer creates the sandbox, **When** it is ready, **Then** they see each context folder and where the agent
   finds it.
3. **Given** the agent has been told about the folders, **When** the engineer looks at the project and the context folders,
   **Then** no file has been added or changed for this.

### Edge Cases

- **Rerun with the same folders**: nothing changes.
- **Rerun with different context folders, or a project folder given as a context folder**: refused, because folders are fixed when a
  sandbox is created. The fix is to use another sandbox name.
- **Same context folder named twice**: used once.
- **Context folder is a Git repository, in any layout**: accepted. The agent can read its history and cannot change it.
- **Context folder has links to places outside it**: the links are not followed when checking, and the agent cannot reach their
  targets through them.
- **Context folder deleted or moved later**: `run` refuses to start and says which folder is missing.
- **Credential added to a context folder later**: not noticed by `run`, as for project folders today. The README says so.
- **Folder with the agent's own settings on the engineer's machine**: refused, because it holds sign-in details.
- **Spec Kit files**: never added to a context folder.
- **Only context folders, no project**: refused. A sandbox needs at least one project folder.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `create` MUST let the engineer name any number of context folders, clearly separate from project folders.
- **FR-002**: The agent MUST be able to read every file in a context folder, including subfolders.
- **FR-003**: The agent MUST NOT be able to change, add, rename or delete anything in a context folder without administrator rights
  in the sandbox. The README MUST say that administrator rights may undo this, unless a real sandbox shows otherwise.
- **FR-004**: `create` MUST apply today's folder and credential checks to context folders, including the list of accepted files.
- **FR-005**: `create` MUST also refuse a folder that holds the agent's sign-in details, for project and context folders alike.
- **FR-006**: `create` MUST refuse a context folder that is the same as, inside or around a project folder.
- **FR-007**: The rules about unsupported Git layouts MUST NOT apply to context folders, because the agent cannot change them.
- **FR-008**: `create` MUST confirm that each context folder is read-only in the sandbox before it says that the sandbox is ready.
  If one is not, it MUST stop with a fix and say whether the sandbox exists.
- **FR-009**: If the sandbox exists with other project or context folders, `create` MUST change nothing, stop and explain what to do.
- **FR-010**: `run` MUST refuse to start if a context folder no longer exists or can no longer be read.
- **FR-011**: `create` MUST show each context folder and where the agent finds it.
- **FR-012**: At the start of each session the agent MUST be told where its context folders are and that they are read-only.
  This MUST NOT add or change a file in any of the engineer's folders.
- **FR-013**: The behavior of project folders MUST NOT change. Extra project folders stay writable.
- **FR-014**: This MUST work on Windows, macOS and Linux, and the README MUST describe it with an example.

### Key Entities

- **Project folder**: a folder the agent can read and change. A sandbox has at least one.
- **Context folder**: a folder the agent can only read. A sandbox has none, one or more. The set is fixed when it is created.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An engineer adds a context folder to a new sandbox with one addition to the command they already use.
- **SC-002**: In testing, 100% of ordinary attempts to change a context folder fail, and its files are identical afterwards.
- **SC-003**: In testing, 100% of unsafe context folders are refused before a sandbox is created.
- **SC-004**: In 10 out of 10 new sessions, the agent correctly names its context folders when asked.
- **SC-005**: Creating a sandbox without context folders gives the same result as before.

## Assumptions

- **"Read from for context and memory"** means that the agent reads material the engineer already has, such as documentation, notes
  and decisions from earlier work. The agent does **not** save its own memory there. Letting it write notes that last between
  sessions would be a separate feature.
- Context folders are named each time a sandbox is created. A shared list in the settings file is out of scope.
- Content the agent reads can be sent to Anthropic as part of the conversation, and the agent could copy it into the project.
  Engineers choose folders with that in mind, and the README says so.
- Changing the folders of an existing sandbox is out of scope, because they are fixed when it is created.
- Only folders are supported, not single files.
- **Dependency**: this uses the same read-only mounts as `003-block-agent-git-writes`, which were confirmed on a real
  sandbox on Windows, but not yet on macOS or Linux. If they do not work there, this feature does not either.
- **Dependency**: how the agent is told about the folders (FR-012) is decided in planning. If it is not possible without changing
  the engineer's files, that is raised then.
