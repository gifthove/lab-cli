# Feature Specification: Step-by-Step README

**Feature Branch**: `feature/documenting_tool` (current branch, no new one was created)

**Created**: 2026-12-21

**Status**: Ready for implementation

**Input**: User description: "The read me should start from scratch, tell the developer to start from root and clone repo in the root or subfolder, then it should give instructions for creating a folder for a new sandbox. Should also give clear step by step instructions. The engineer should work from the folder. It should also have steps for brownfield already existing repos."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Set up from nothing (Priority: P1)

An engineer who has never used lab-cli opens the README. They start at the root of their drive or home folder, get lab-cli
there or in a subfolder, and prepare their machine by following numbered steps in order.

**Why this priority**: Nothing else works until lab-cli is on the machine and its checks pass.

**Independent Test**: Give the README to someone new to lab-cli, on a machine without it. They reach a passing machine
check without other help.

**Acceptance Scenarios**:

1. **Given** a machine without lab-cli, **When** the engineer follows the steps from the top, **Then** they have a copy of
   lab-cli and its machine check passes.
2. **Given** a required program is missing, **When** they reach the step that needs it, **Then** the README has already told
   them to install it and where to get it.
3. **Given** the setup is done, **When** they open a terminal in any other folder, **Then** they can use lab-cli there.

---

### User Story 2 - Start a new project in its own folder (Priority: P1)

The engineer creates a folder for a new project, moves into it, creates a sandbox for it and starts the agent, all without
leaving that folder.

**Why this priority**: This is the main reason to use lab-cli.

**Independent Test**: After Story 1, follow only this section. The agent starts and can edit files in the new folder.

**Acceptance Scenarios**:

1. **Given** lab-cli is set up, **When** the engineer follows the section, **Then** they have a new folder, a sandbox for it
   and a signed-in agent.
2. **Given** they are in the project folder, **When** they run each step, **Then** no step needs them to go back to the
   lab-cli folder.
3. **Given** the agent has changed files, **When** they want to keep the work, **Then** the README shows how to review,
   commit and push it from the same folder on their own machine.

---

### User Story 3 - Use a repository that already exists (Priority: P1)

The engineer has an existing repository, on their machine or only on GitHub. A separate section takes them from there to a
working sandbox, without losing or changing their work.

**Why this priority**: Most engineers already have code, and existing repositories are where setup is most likely to be refused.

**Independent Test**: After Story 1, follow only this section with an existing repository. The agent starts, and no existing
file or commit has changed.

**Acceptance Scenarios**:

1. **Given** a repository on the machine, **When** the engineer follows the section, **Then** the sandbox uses that folder and
   every existing file is unchanged.
2. **Given** a repository that is only on GitHub, **When** they follow the section, **Then** it tells them to clone it first and
   then continue with the same steps.
3. **Given** a repository with a file that looks like a credential, **When** creation is refused, **Then** the README explains
   why and what the choices are.
4. **Given** a repository in a layout that lab-cli refuses, **When** creation is refused, **Then** the README explains what to do.

---

### User Story 4 - Come back later (Priority: P2)

An engineer who has a sandbox returns another day, or gets an error, and finds the answer quickly.

**Why this priority**: Useful every day, but only after the first setup.

**Independent Test**: Ask someone with a working sandbox to start it again and to resolve a refusal, using only the README.

**Acceptance Scenarios**:

1. **Given** an existing sandbox, **When** the engineer returns, **Then** a short section shows the steps to start it from the
   project folder.
2. **Given** a sandbox made before the GitHub protection existed, **When** it is refused, **Then** the README gives the
   recovery steps, starting with saving their files.
3. **Given** they need details such as settings or limits, **When** they look, **Then** these are in reference sections after
   the steps.

### Edge Cases

- **System root that cannot be written to**: on macOS and Linux the engineer starts from their home folder instead.
- **Whole drive or home folder as a project**: lab-cli refuses it. The README says to always use a folder of its own.
- **New project inside the lab-cli folder**: the README says to keep them side by side, not one inside the other.
- **New folder without a Git repository**: the README makes the engineer create the repository *before* the sandbox, because
  adding it later stops the sandbox from starting.
- **Short command cannot be set up**: the README gives a way to use lab-cli from the project folder without it.
- **Folder name with spaces**: the commands still work as written.
- **Sandbox name already used**: the README explains the allowed names and that each project needs its own.
- **Existing repository with unsaved work**: the README tells the engineer to commit or back it up first.

## Requirements *(mandatory)*

### Functional Requirements

**Structure**

- **FR-001**: The README MUST be rewritten from the beginning, in the order an engineer needs it: what lab-cli does, what to
  install, get lab-cli, new project, existing repository, daily use, problems, then reference.
- **FR-002**: Every procedure MUST be a numbered list. Each step MUST have one action, the exact command if there is one, and
  what the engineer should see when the result is not obvious.
- **FR-003**: Commands MUST work when copied. Where Windows, macOS and Linux differ, the README MUST show each version. Every
  value to replace MUST be named and have an example.
- **FR-004**: Each procedure MUST say which folder the engineer is in when it starts and whenever that changes.

**Get lab-cli**

- **FR-005**: The steps MUST begin at the root, meaning the root of the drive on Windows and the home folder on macOS and
  Linux, and MUST show how to clone lab-cli there or in a subfolder.
- **FR-006**: The steps MUST make lab-cli usable from any folder, and end with the machine check and what to do if it fails.

**New project**

- **FR-007**: The steps MUST cover creating a folder for the project beside lab-cli, moving into it, creating its Git repository,
  creating the sandbox, starting the agent and signing in, in that order.
- **FR-008**: After the engineer enters the project folder, every step MUST work from there.

**Existing repository**

- **FR-009**: A separate section MUST cover repositories already on the machine and those that must first be cloned.
- **FR-010**: It MUST list what to check first: unsaved work, files that look like credentials, and Git layouts that are refused.
- **FR-011**: It MUST say what lab-cli adds to the repository, that it does not change existing files, and how to skip the additions.

**Working with the sandbox**

- **FR-012**: The README MUST show how to start the sandbox again, and how to review, commit, push and pull from the project
  folder on the engineer's own machine.
- **FR-013**: It MUST say what the agent cannot do with Git and GitHub, what else stops working because of that, and the known
  limits. It MUST NOT claim a protection that has not been confirmed on a real sandbox.
- **FR-014**: It MUST give the recovery steps for older sandboxes that are refused.

**Reference**

- **FR-015**: Correct information in the current README MUST be kept, after the steps. Statements that are no longer true MUST be
  corrected, including that starting a sandbox repeats no checks.
- **FR-016**: The README MUST NOT contain a secret, or tell the engineer to put one in a command or a project file.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An engineer new to lab-cli, with the required programs installed, has an agent running in a new project within 15
  minutes, not counting downloads, using only the README.
- **SC-002**: The same is true for an existing repository, and none of its files or commits has changed.
- **SC-003**: Every command in the steps works as written on Windows, macOS and Linux.
- **SC-004**: After entering the project folder, the engineer changes folder zero times to finish the steps.
- **SC-005**: Each refusal an engineer can meet while creating or starting a sandbox has an answer in the README.

## Assumptions

- **"Root"** means the root of the drive on Windows, such as `C:\`, and the home folder on macOS and Linux, where the system root
  normally cannot be written to. "Subfolder" means one such as `dev`.
- **"Clone repo"** in the first steps means lab-cli itself. Existing projects have their own section.
- **"Work from the folder"** means the project folder, not the lab-cli folder.
- Engineers know how to open a terminal, but may not know Docker Sandboxes or Spec Kit.
- The README stays one file, in English, without screenshots.
- This changes documentation only. If a step cannot work without a change to lab-cli, that is raised during planning.
- **Dependency**: the README describes the behavior of `003-block-agent-git-writes`, which has not been tested on a real sandbox.
  It replaces that feature's README task, T034.
- Out of scope: installing the required programs in detail, which their own sites cover, and a pull done by the agent, which
  does not exist yet.
