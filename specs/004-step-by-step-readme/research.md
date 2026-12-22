# Research: Step-by-Step README

Checks were made on Linux with scratch copies. Nothing here has been checked on Windows or macOS.

## R1. Where "root" is

- **Decision**: `C:\` on Windows, the home folder on macOS and Linux. A `dev` subfolder is the example in every step.
- **Rationale**: macOS and Linux normally do not let an engineer write to the system root.
- **Alternative**: the home folder everywhere. Simpler, but not what was asked for on Windows.

## R2. Using lab-cli from the project folder

- **Decision**: `npm link` once in the lab-cli folder. Every later command is `lab ...`.
- **Checked**: it needs no network, and `lab` then works from another folder, including one with a space in its name.
- **Fallback, checked**: `node ../lab-cli/bin/lab.js` from a project folder beside lab-cli.
- **Not checked**: PowerShell can refuse the `lab` script that npm creates. `lab.cmd` should avoid that, and `npm.cmd` for npm itself.
- **Alternative**: add the lab-cli folder to `PATH`. Different on each system, and harder to undo.

## R3. `bin/lab.js` changes after `npm link`

- **Found**: Git stores the file as not executable. `npm link` makes it executable, so Git on macOS and Linux shows a change.
- **Decision (accepted)**: store it as executable in Git.

## R4. Order for a new project

- **Decision**: `git init` comes before `lab create`.
- **Rationale**: lab-cli protects `.git` only when the sandbox is created. A repository added later stops the sandbox from starting.

## R5. Pulling

- **Decision**: end the agent's session and stop the sandbox before pulling on the host.
- **Rationale**: tests for 003 showed that Git on the host can write outside the project while something in the sandbox is swapping
  folders for links.

## R6. Describing the protection

- **Decision**: "designed to block, not yet confirmed on a real sandbox". Remove "not yet confirmed" only after 003's T038 passes.
- **Rationale**: 003's tests use a stand-in for sbx.

## R7. sbx commands in the steps

From Docker's documentation:

- `sbx cp SANDBOX:/absolute/path DESTINATION` copies files or folders. The sandbox path must be absolute.
- `sbx stop SANDBOX` keeps the sandbox and its state.
- `sbx rm SANDBOX` asks first and cannot be undone. Mounted folders on the host stay.
- `sbx policy init deny-all` chooses Locked Down (`balanced` until `006-locked-down-and-size-limit`), and works only while none is set. `sbx policy reset` deletes every local rule, so the
  README sends engineers to the platform team before they use it.

## R8. Walkthrough on Linux

The README's own command blocks were run in order, from a scratch home folder, with a stand-in for sbx. A new project and an existing
repository both reached `lab run`. The existing files and commits were unchanged, and the lab-cli clone was clean after `npm link`.
This does not show how a real sbx, Windows or macOS behaves. T017 does.
