# Feature Specification: Accept Locked Down and Set an Honest Size Limit

**Feature Branch**: `feature/documenting-tool-2` (current branch, no new one was created)

**Created**: 2026-12-22

**Status**: Planned

**Input**: User description: "Locked Down fails doctor, so your README tells people to use Balanced (196 hosts). The reason is real: Locked Down looks the same as "no preset chosen". But both possibilities are at least as strict as Balanced, and sbx prompts for a preset if none is set. Failing closed is about unknown risk, not an unknown label. Treat "deny-all with no preset rules" as safe, and recommend Locked Down.
You're breaking your own Principle VII. It's about 1,400 lines of source plus a 490-line README, which nobody reads in 30 minutes. Your constitution says every release must check this. Either amend it honestly, or cut. An easy cut: az is still in the runner, but Azure is gone."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Use the strictest network preset (Priority: P1)

An engineer whose machine uses Locked Down runs `lab doctor`. The network check passes, and they can create and start sandboxes.

**Why this priority**: Today lab-cli rejects the safest setting and sends people to a weaker one. That is a security fault.

**Independent Test**: Run `doctor` with recorded network rules of each kind. It passes when everything is denied by default and no
rule allows almost any host, and fails otherwise.

**Acceptance Scenarios**:

1. **Given** everything is denied by default and there are no preset rules, **When** the engineer runs `doctor`, **Then** the
   network check prints OK, whether Locked Down or no preset was chosen.
2. **Given** the Balanced preset, **When** they run `doctor`, **Then** the check prints OK, as today.
3. **Given** the Open preset, or a machine-wide rule that allows almost any host, **When** they run `doctor`, **Then** the check
   prints FAIL with a one-line fix, even if there is also a rule that denies everything.
4. **Given** the rules cannot be read, or no active rule denies everything by default, **When** they run `doctor`, **Then** the
   check prints FAIL with a one-line fix.

---

### User Story 2 - Be guided to Locked Down (Priority: P1)

A new engineer follows the README and ends up with Locked Down. They know what this blocks and how to allow a host that the
project needs.

**Why this priority**: Most people use what the README recommends. Accepting Locked Down without recommending it helps few people.

**Independent Test**: On a machine with no preset, follow only the README until Claude Code answers in a sandbox. Then allow one
more host using only the README.

**Acceptance Scenarios**:

1. **Given** a machine with no preset, **When** the engineer follows the README, **Then** they choose Locked Down, `doctor`
   passes, and Claude Code starts, signs in and answers.
2. **Given** a project that downloads packages, **When** a download is blocked, **Then** the README explains why and how to get
   the host allowed.
3. **Given** a machine that already uses Balanced, **When** the engineer reads the README, **Then** they learn that Balanced still
   works, and what they would lose by resetting the preset.

---

### User Story 3 - Trust the size limit (Priority: P2)

A maintainer preparing a release can tell whether lab-cli meets its own size rule. The rule states a limit that is true and that
a check enforces.

**Why this priority**: A rule that everyone knows is broken weakens the other six. It does not put a sandbox at risk today.

**Independent Test**: Run the automated tests on the current code, then again with enough lines added to pass the limit. The first
run passes and the second fails, naming the limit and the actual size.

**Acceptance Scenarios**:

1. **Given** the amended constitution, **When** a maintainer reads Principle VII, **Then** it says what counts, what does not, and
   the limit for each part.
2. **Given** a change that takes the code or README over its limit, **When** the tests run, **Then** they fail and say by how much.
3. **Given** a release, **When** the maintainer does the compliance review, **Then** there is a recorded reading by someone new to
   the code, with its time.

---

### User Story 4 - Remove what is no longer used (Priority: P3)

A reviewer reads the part that starts other programs and finds only the programs that lab-cli uses.

**Why this priority**: It is a small cut, but it is in the most security-sensitive part: the only path that uses a shell.

**Independent Test**: Ask for the Azure program to be started. It is refused as unknown, and all other behavior is unchanged.

**Acceptance Scenarios**:

1. **Given** the list of programs that lab-cli may start, **When** a reviewer reads it, **Then** it holds only sbx and Git.
2. **Given** any command on any supported system, **When** it starts a program, **Then** no shell is used.

### Edge Cases

- **No preset chosen**: `doctor` passes, because access is denied by default. sbx may still ask for a preset or refuse to create the
  sandbox. If `create` then fails, its fix also mentions choosing a preset.
- **Open chosen later**: `run` does not check the preset today, so it does not notice if someone chooses Open after `create`,
  including at an sbx prompt. This already applies to any later change. See Assumptions.
- **Extra machine-wide rules that allow specific hosts**: accepted, as they are with Balanced today.
- **Preset rules present but inactive**: accepted if everything is denied by default, because they allow nothing.
- **Real Locked Down output differs from what is expected**: the check fails unless an active rule denies everything.
- **Machine moves from Balanced to Locked Down**: the reset deletes all local sbx rules, including the GitHub rules of existing
  sandboxes. `run` refuses those until `create` is run again.
- **Code is exactly at the limit**: passes. One line more fails.

## Requirements *(mandatory)*

### Functional Requirements

**Network check**

- **FR-001**: The check MUST pass when an active machine-wide rule denies all hosts by default and no machine-wide rule allows almost
  any host. It MUST NOT depend on knowing which preset was chosen.
- **FR-002**: The check MUST fail with a one-line fix when a machine-wide rule allows almost any host, when no active rule denies all
  hosts by default, or when the rules cannot be read or recognized.
- **FR-003**: lab-cli MUST NOT say that Locked Down was chosen when it knows only that access is denied by default.
- **FR-004**: Fixes about the preset MUST recommend Locked Down, and MUST NOT say that lab-cli cannot confirm it.
- **FR-005**: If `create` cannot create a sandbox, its fix MUST include choosing a preset as something to check.
- **FR-006**: lab-cli MUST NOT choose, change or reset the preset.

**README**

- **FR-007**: The README MUST recommend Locked Down in the setup steps, with the exact command, and say that Balanced also works.
- **FR-008**: It MUST say what Locked Down blocks that Balanced allows, such as package downloads, and how to allow a host.
- **FR-009**: It MUST warn that resetting a preset deletes all local sbx rules, and say how to restore existing sandboxes.

**Size limit**

- **FR-010**: Principle VII MUST be amended through the constitution's own process, stating the reason and the effect on existing
  code. The reason MUST say that the 30-minute limit was not met and that the release check was never completed.
- **FR-011**: The amended principle MUST set these limits:
  - the code that lab-cli runs: at most 1,400 lines, and readable by a new team member in 60 minutes
  - the README: at most 500 lines, outside the reading time because people look things up in it
- **FR-012**: It MUST say that tests, specifications and the bundled Spec Kit files do not count.
- **FR-013**: It MUST keep the rule that a change that would pass a limit removes or simplifies something else.
- **FR-014**: An automated test MUST fail when a line limit is passed, and name the limit and the actual size.
- **FR-015**: Before the next release, someone new to the code MUST read all of it, and the time MUST be recorded. If it takes more
  than 60 minutes, code MUST be cut. The limit MUST NOT be raised to fit the result.
- **FR-016**: This feature MUST NOT leave the code or the README longer than it found them: 1,387 and 492 lines.

**Cut**

- **FR-017**: lab-cli MUST be able to start only sbx and Git, and MUST NOT use a shell to start them.
- **FR-018**: Everything that served only the Azure program MUST be removed, including its tests and its mention in the README.

**Earlier specifications**

- **FR-019**: Requirements, decisions and open tasks in earlier features that this one replaces MUST say so. These include FR-026,
  R3, R9 and T045 of `001-governed-sandbox-setup`.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: `doctor` passes on 100% of tested machines where access is denied by default, and fails on 100% of those that are open
  or cannot be read.
- **SC-002**: A new engineer using only the README gets from no preset to a working agent under Locked Down within 15 minutes, not
  counting downloads.
- **SC-003**: In a sandbox made that way, an unlisted host cannot be reached, and a host can be reached after it is allowed.
- **SC-004**: Someone new to lab-cli reads all of its code in 60 minutes or less, and can then explain what each command checks.
- **SC-005**: Every change that passes a size limit is stopped before it is merged.
- **SC-006**: The code and the README are each no longer than before this feature.

## Assumptions

- **Fail closed still holds**: the check is completed, because it establishes that access is denied by default. Only the name of the
  preset stays unknown. Principle II needs no amendment.
- **Amend and cut, not cut alone**: removing Azure saves only about 10 lines. Meeting 30 minutes would mean removing whole features,
  such as Spec Kit setup or folders to read. The maintainer decides by approving or rejecting the amendment.
- **60 minutes is an estimate**. Nobody has timed a reading, so FR-015 tests it.
- **Effect on `003-block-agent-git-writes`**: its unbuilt pull tool was estimated at 300 lines and does not fit the limit. It would
  need equal cuts or a new amendment. This feature does not decide that.
- **Checking the preset in `run`** is out of scope, because it is an existing gap for every preset.
- The number of hosts that Balanced allows comes from the request. The README does not repeat it, because Docker can change it.
- **Dependency**: no real Locked Down output has been recorded, and no sandbox has been used under it. Before release, someone MUST
  record that output and confirm sign-in, normal use and reading from GitHub. If the configured hosts are not enough, the missing
  ones are added to the settings.
- **Dependency**: the exact sbx command that chooses Locked Down is confirmed during planning.
