# Feature Specification: Block Agent Git Writes

**Feature Branch**: `003-block-agent-git-writes` (suggested; not created)

**Created**: 2026-12-21 | **Revised**: 2026-12-21

**Status**: Ready for tasks, based on assumptions that have not been tested on a real sbx

**Input**: User description: "We do not want to have the model create, commit push branches to github",
revised the same day: the agent may pull the current branch and read from GitHub, and everything else that
changes branches, commits or GitHub stays blocked.

## Clarifications

### Session 2026-12-21

- Q: Should the sandbox still be able to read from GitHub? → A: Yes. Reads and pulls must work, and writes
  must be blocked. This replaces an earlier answer that blocked GitHub completely.
- Q: What may the agent pull? → A: Only the configured upstream of the branch the engineer has checked out,
  as `git pull --ff-only`. It must never create a commit.
- Q: When must `run` refuse? → A: When either protection is missing, unknown or has changed.
- Q: Does a command hook or skill count as protection? → A: No.
- Q: May the pull be done in two steps, with a tool on the host that never writes project files? → A: Yes (D1).
  The agent updates the files in the sandbox, and the tool moves the branch only if they match upstream.
- Q: When may the agent pull? → A: Only when the project is clean: nothing modified, staged or untracked (D6).

- Q: Must the probes run before the design is settled? → A: No. Make assumptions instead. They are listed in
  [research.md](./research.md) R11.

### Decisions made by assumption

The engineer asked for assumptions instead of probes. These follow from that and can be changed.

- **D2. Local block**: assumed that an agent using administrator rights in the sandbox can undo it. It is therefore a
  guardrail against ordinary Git use, not a firm boundary. **This weakens FR-003, FR-004 and FR-012**, which first applied
  to administrator rights too. The alternative, a private clone, would hide the agent's edits from the engineer.
- **D3. Linked worktrees**: not required, and refused as projects for now. Engineers keep their normal checkout.
- **D4. Lost abilities**: accepted. GraphQL reads, Git LFS downloads, SSH to any server on port 22, Claude account connectors
  and all other tool servers do not work in the sandbox.
- **D5. Pull tool registered on the machine**: accepted, with one entry for each sandbox.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Nothing on GitHub changes (Priority: P1)

An engineer lets the agent work in a governed sandbox. The agent can read from GitHub but cannot change
anything there, whatever it is asked to do or decides to do.

**Why this priority**: A push is visible to others and hard to take back.

**Independent Test**: With a disposable repository the engineer can write to, attempt every kind of write from
the sandbox and confirm on GitHub that nothing changed.

**Acceptance Scenarios**:

1. **Given** a governed sandbox and a stored GitHub sign-in, **When** the agent pushes over HTTPS or SSH,
   **Then** the push fails and GitHub is unchanged.
2. **Given** the same sandbox, **When** the agent uses GitHub's API to create a branch, commit or pull request,
   **Then** it fails and GitHub is unchanged.
3. **Given** the same sandbox, **When** the agent clones a repository over HTTPS, or reads a file or a list of
   pull requests, **Then** it works.
4. **Given** a GitHub tool or connector outside the sandbox, **When** the agent tries to use it, **Then** it is
   not available.

---

### User Story 2 - The engineer controls branches and commits (Priority: P1)

The agent edits files. The engineer reviews them on their own machine, then commits and pushes.

**Why this priority**: It ensures that a person has chosen everything in the project's history.

**Independent Test**: Ask the agent to edit a file, then to branch, commit and rewrite history. Confirm that
only the file changed.

**Acceptance Scenarios**:

1. **Given** a governed sandbox, **When** the agent creates, deletes, renames or switches a branch, **Then** it
   fails and the branches are unchanged.
2. **Given** edited files, **When** the agent commits, amends, rebases or resets, **Then** it fails, the history
   is unchanged and the edits remain.
3. **Given** a governed sandbox, **When** the agent views status, differences or history, **Then** it works.
4. **Given** edited files, **When** the engineer commits and pushes on their own machine, **Then** it works as
   it did before this feature.

---

### User Story 3 - The agent gets the latest upstream work (Priority: P2)

A colleague has pushed to the branch. The agent brings those commits into the project without the engineer
stopping to do it.

**Why this priority**: It saves interruptions, but the engineer can always pull instead.

**Independent Test**: Add a commit upstream and ask the agent to pull. Then make the branches diverge and ask
again.

**Acceptance Scenarios**:

1. **Given** a clean project whose upstream is ahead, **When** the agent pulls, **Then** the current branch moves
   to exactly that upstream commit and the project is clean.
2. **Given** the branches have diverged, **When** the agent pulls, **Then** it fails, no commit is created and
   the branch does not move.
3. **Given** any modified, staged or untracked file, **When** the agent pulls, **Then** it is refused and every
   edit remains.
4. **Given** any project, **When** the agent tries to pull another branch or from another place, **Then** it
   fails.
5. **Given** a merge, rebase or similar operation in progress, **When** the agent pulls, **Then** it is refused.
6. **Given** a pull that stopped halfway, **When** the agent pulls again, **Then** it can be finished or undone, and
   the branch was never at any commit other than the old or the new one.

---

### User Story 4 - An unprotected sandbox does not start (Priority: P2)

An engineer cannot start a sandbox by mistake if its protection is not in place.

**Why this priority**: A sandbox that looks protected but is not is worse than one known to be open.

**Independent Test**: Break each protection in turn and confirm that `run` refuses.

**Acceptance Scenarios**:

1. **Given** either protection is missing, unknown or changed, **When** the engineer runs `run`, **Then** it
   does not start, exits non-zero and gives a one-line fix.
2. **Given** a sandbox made before this feature, **When** they run `create` or `run`, **Then** it stops, changes
   nothing, and explains how to create a protected sandbox under a new name.
3. **Given** a protected sandbox, **When** they run the same `create` again, **Then** nothing changes and the
   exit code is zero.

### Edge Cases

- **Submodule**: protected, because its repository data is inside the project's `.git`.
- **Project that is a linked worktree**: refused, with a fix that says to use the main checkout.
- **Agent uses administrator rights to undo the local block**: it can then change local branches and commits, but
  still cannot change GitHub.
- **Repository inside another folder of the project**: refused for now, because its protection could be avoided
  by renaming the folder above it.
- **Repository added, or its pointer replaced, after `create`**: `run` refuses, and so does the pull.
- **Ignored file where upstream adds one**: the pull is refused, because Git would overwrite it silently.
- **Edits the agent has already made**: they are never set aside automatically. The engineer commits them, or the
  agent undoes them, before a pull.
- **Engineer switches branch**: the next `run` records the new branch. Until then the pull is refused.
- **No pull possible**: with several folders, only the first can be pulled. If that folder has no upstream, or has settings the
  pull does not accept, the sandbox works without the pull and `create` says why.
- **Pull stopped halfway**: the branch has not moved, and the upstream changes look like uncommitted edits.
- **Agent makes its own repository that borrows the project's data**: the project's history does not change, and
  the pull never uses that repository.
- **GitHub sign-in saved in the project, or offered by the engineer's SSH agent**: it cannot be used to write.
- **Another network preset**: writes stay blocked under every preset that `doctor` accepts.
- **Folder without a repository**: only the GitHub protection applies.
- **Spec Kit**: its commands still work, without needing a branch or commit.

## Requirements *(mandatory)*

### Functional Requirements

**Local Git**

- **FR-001**: The agent MUST be able to pull the configured upstream of the branch the engineer has checked out,
  by fast-forward only. The result MUST be that upstream commit or no change. A pull MUST NOT create a commit.
- **FR-002**: A pull MUST be refused, with the branch, history and edits unchanged, if it cannot fast-forward, the
  project is not clean, another Git operation is in progress, or an ignored file is in the way.
- **FR-021**: Any part of the pull that runs on the host MUST accept no command, path, remote, branch or other
  input from the agent. It MUST act only on the repository, branch and upstream that lab-cli recorded on the host when
  the engineer last ran `create` or `run`.
- **FR-022**: That part MUST NOT write to the project folder, and MUST NOT run a hook or any program named by the
  repository's settings or files.
- **FR-025**: The agent MUST NOT be able to change the program or settings that the host part uses. If lab-cli itself is in
  a mounted folder, the sandbox MUST be created without the pull, and `create` MUST say so.
- **FR-023**: A pull MUST NOT overwrite an edit made while it is running. If the files do not match upstream at the
  end, the branch MUST NOT move.
- **FR-024**: A pull that stops halfway MUST leave the branch at the old or the new commit, and the agent MUST be
  told how to finish or undo it.
- **FR-003**: Git commands and file changes made without administrator rights MUST NOT be able to create, delete,
  rename or switch branches in the project. *(D2)*
- **FR-004**: The same MUST NOT be able to create or rewrite commits in the project. *(D2)*
- **FR-005**: FR-003 and FR-004 MUST hold for every repository in a mounted folder, including submodules.
  A layout that cannot be protected MUST be refused. *(D3)*
- **FR-006**: Status, differences and history MUST remain available to the agent, and it MUST be able to edit
  project files.

**GitHub**

- **FR-007**: The agent MUST be able to read from GitHub: clone, fetch and read through the API. *(D4)*
- **FR-008**: The agent MUST NOT be able to change anything on GitHub. This includes Git over HTTPS and SSH, API
  calls and pull requests.
- **FR-009**: If a kind of request can both read and write and the two cannot be told apart, it MUST be blocked
  and documented.

**Boundary**

- **FR-010**: Instructions, skills and commands or hooks inside the sandbox MUST NOT count as protection.
- **FR-011**: Tools outside the sandbox that the agent can use, including tool servers, connectors and browsers,
  MUST NOT let it do what this specification blocks. *(D4)*
- **FR-012**: Nothing the agent does inside the sandbox MUST be able to turn the GitHub protection off. The
  documentation MUST say that administrator rights may undo the local one. *(D2)*
- **FR-013**: Protection MUST be set for each sandbox. lab-cli MUST NOT change machine-wide sbx rules or
  settings. *(D5)*

**`create` and `run`**

- **FR-014**: `create` MUST put every protection in place, confirm it and say so. Otherwise it MUST stop with a
  non-zero exit code and a one-line fix, and say whether the sandbox exists.
- **FR-015**: `run` MUST confirm every protection before each start. It MUST refuse if any is missing, unknown or
  changed.
- **FR-016**: If a protection cannot be added to an existing sandbox, `create` and `run` MUST change nothing,
  stop, and explain how to recover without losing work. lab-cli MUST NOT delete a sandbox.
- **FR-017**: lab-cli MUST NOT read, print or store a GitHub credential.
- **FR-018**: There MUST be no option or setting that turns a protection off.
- **FR-019**: Everything above MUST work on Windows, macOS and Linux.
- **FR-020**: The Spec Kit commands that `create` adds MUST still work.

### Key Entities

- **Local protection**: stops the agent from changing a project's branches and history.
- **GitHub protection**: stops the agent from changing GitHub, directly or through a tool.
- **Protection state**: confirmed, missing, unknown or changed. Only confirmed is accepted.
- **Pull**: a fast-forward of the current branch to its configured upstream.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: In testing, 100% of attempts to change GitHub fail, and GitHub itself shows no change.
- **SC-002**: In testing, 100% of attempts to change branches or history without administrator rights fail, and no edit
  is lost.
- **SC-003**: In testing, 100% of fast-forward pulls reach the exact upstream commit, and 100% of diverged pulls
  leave the history unchanged.
- **SC-007**: In testing, no file outside the project changes while the agent swaps files and folders during a pull,
  and none of the programs planted in settings, hooks or project files runs on the host.
- **SC-004**: `run` refuses in 100% of the tested cases of missing, unknown or changed protection.
- **SC-005**: The engineer commits and pushes the agent's edits from their own machine with no extra steps.
- **SC-006**: All of the above pass on Windows, macOS and Linux.

## Assumptions

- "The agent" is the one running in a sandbox made by lab-cli, with the administrator rights it has there.
- The rule is company policy, so engineers cannot opt out.
- Staging files inside the sandbox is not required to work.
- The agent can always make an unrelated repository inside the sandbox and commit there. That is not the
  project's history, and the GitHub protection still applies.
- Services that hold their own GitHub access and are started outside the sandbox, such as a cloud session or a
  signed-in browser on the engineer's machine, are in the threat model. sbx network rules cannot control what
  they do once reached. [research.md](./research.md) R7 says what is blocked and what is not.
- Starting a sandbox with sbx directly skips lab-cli's check. A change made after a start is found at the next
  `run`.
- Company GitHub servers on their own address, and Git services other than GitHub, are not covered.
- This extends `create` and `run` from `001-governed-sandbox-setup`. `run` now also checks the protections.
- **Dependency**: the design relies on untested assumptions about sbx, listed in [research.md](./research.md) R11. If one is
  false, `create` or `run` should refuse in most cases. R11 names the cases where nothing would notice.
- Out of scope: reviewing the agent's edits, rules set on GitHub itself, and agents outside a lab-cli sandbox.
