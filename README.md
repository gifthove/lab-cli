# lab-cli

Sets up a governed Claude Code sandbox with Docker Sandboxes (sbx).

## Before you start

- Windows 11 (64-bit Intel or AMD), macOS 14 or later (Apple silicon), or Ubuntu 24.04 or later
- [sbx](https://docs.docker.com/ai/sandboxes/), signed in with `sbx login`
- [git](https://git-scm.com) and [Node](https://nodejs.org) 20 or later
- A Claude subscription. You sign in inside the sandbox; lab-cli never handles that sign-in

There is nothing to install with npm. Run lab-cli from this folder.

## Commands

```text
node bin/lab.js doctor
node bin/lab.js create <name> <folder> [more folders] [--no-speckit]
node bin/lab.js run <name>
```

- `doctor` checks your machine and prints a fix for anything that is wrong.
- `create` checks your machine and folders, creates the sandbox, and allows the configured hosts.
  It also adds [Spec Kit](https://github.com/github/spec-kit) to the first folder. Running it again
  changes only what is missing.
- `run` starts Claude Code in the sandbox. The first time, type `/login`.

To use `lab` instead of `node bin/lab.js`, run `npm link` once in this folder.

Exit codes: 0 for success, 1 for a failed check or operation, 2 for wrong usage or settings. `run`
returns Claude Code's own exit code.

## Settings

The platform team owns `lab.config.json`:

| Setting | Meaning | Override |
|---|---|---|
| `allowedHosts` | Hosts each new sandbox may reach | `LAB_ALLOWED_HOSTS`, separated by commas |
| `agent` | Agent to run | `LAB_AGENT` |

An override replaces the whole value. `create` and `run` say when they use one.

## Credential files

`create` refuses a folder if it, or any subfolder, contains `.env`, `.env.*`, `*.pem`, `*.key`,
`id_rsa` or `credentials.json`. If a file is safe to share, list its exact path in a `.labignore` file
at the top of the folder:

```text
# Test certificate, not a real key
test/fixtures/server.pem
```

Listed files are visible inside the sandbox.

## Spec Kit

`create` copies Spec Kit's files into `.specify` and `.claude/skills` in the first folder, and lists what
it added. You decide whether to commit them.

- It never changes a file you already have.
- If the project uses another version of Spec Kit, `create` leaves it alone and says so.
- To skip Spec Kit, add `--no-speckit`. The choice is not remembered, so add it each time.
- It works only when the agent is `claude`.
- If you commit the files, add `*.sh text eol=lf` to the project's `.gitattributes`. Otherwise Git on
  Windows can change the scripts so that they fail in the sandbox.
- If you commit them from Windows, run `git add --chmod=+x .specify/scripts/bash/*.sh` first, so that they
  can run for people on macOS and Linux. `create` warns about both problems.

The files are a fixed copy of Spec Kit 1.5.1 in `speckit/files`. To move to another version, a maintainer
runs this in an empty folder, with [uv](https://docs.astral.sh/uv/) installed:

```text
uvx --from specify-cli==<version> specify init --here --force --non-interactive --integration claude --script sh --ignore-agent-tools
```

Replace the contents of `speckit/files` with the result, changing the leading dot in file and folder names
to `dot-`. Update `speckit/LICENSE` if it changed, then the version and number of files in the tests and
this page.

## Limits

- `run` does not repeat the checks, so it misses credential files added after `create`.
- The agent can edit `.labignore`, so review changes to it.
- `doctor` cannot confirm the Locked Down network preset yet, so it prints FAIL there.
- Under the Balanced network preset, sandboxes can also reach the hosts on Docker's own list.
- A Spec Kit file you delete comes back the next time you run `create` without `--no-speckit`.
- Removing a host from the settings does not remove it from existing sandboxes.

## Tests

```text
node --test
```

The tests never call sbx, az or git.
