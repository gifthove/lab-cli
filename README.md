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
node bin/lab.js create <name> <folder> [more folders]
node bin/lab.js run <name>
```

- `doctor` checks your machine and prints a fix for anything that is wrong.
- `create` checks your machine and folders, creates the sandbox, and allows the configured hosts.
  Running it again changes only what is missing.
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

## Limits

- `run` does not repeat the checks, so it misses credential files added after `create`.
- The agent can edit `.labignore`, so review changes to it.
- `doctor` cannot confirm the Locked Down network preset yet, so it prints FAIL there.
- Under the Balanced network preset, sandboxes can also reach the hosts on Docker's own list.
- Removing a host from the settings does not remove it from existing sandboxes.

## Tests

```text
node --test
```

The tests never call sbx, az or git.
