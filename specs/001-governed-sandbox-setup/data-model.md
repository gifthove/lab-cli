# Data Model: Governed Sandbox Setup

All of these are plain, unchanging values. lab-cli stores none of them.

## Settings

- `allowedHosts`: one or more unique host names.
- `agent`: agent name.
- `overridden`: names of settings that came from the environment.

Rules are in [contracts/configuration.md](./contracts/configuration.md).

## CheckResult

- `name`: `sbx`, `git`, `node`, `sbx sign-in` or `network preset`, plus `secret store` when it cannot be listed.
- `ok`: true or false. A check that could not be completed is false.
- `fix`: one line, required when `ok` is false.

The overall outcome passes only if every result is OK.

## Advisory

- `message` and `fix`. Only the stored API key produces one. It never affects the outcome.

## ProjectFolder

- `path`: absolute path with links resolved.
- `problems`: zero or more, each with a `kind` and a `path`.

| Kind | Condition |
|---|---|
| `not-a-folder` | Missing, or not a folder |
| `home` | Is the home folder, or contains it, by path or by file system identity |
| `root` | Is a drive, network share or file system root, or a macOS volume or a folder that holds them |
| `unsupported-path` | Contains `:` other than a Windows drive prefix |
| `unreadable` | Any part could not be scanned |
| `credential-file` | Matches a credential name and is not listed in `.labignore` |
| `bad-exception` | Invalid `.labignore` entry |

A folder is safe only if it has no problems.

**Credential names**, ignoring letter case: `.env`, `.env.*`, `*.pem`, `*.key`, `id_rsa`,
`credentials.json`.

**`.labignore` entries**: one file path per line, relative to the mounted folder and separated by `/`.
Blank lines and lines starting with `#` are ignored. Absolute paths, `.` or `..` parts, `*`, `?`,
`\` and entries ending in `/` are invalid, and are reported by line number only. A `.labignore` that is
a link or a folder counts as `unreadable`. Letter case must match.

## Sandbox

- `name`: starts with a lowercase letter or digit, then lowercase letters, digits or hyphens; at most
  63 characters.
- `agent`: agent name.
- `folders`: set of absolute paths. Order does not matter.

## Sandbox states in `create`

| Current state | Action |
|---|---|
| Absent | Create it, then add missing rules |
| Present, same folders and agent, rules missing | Add missing rules |
| Present, same folders and agent, all rules present | Change nothing |
| Present, different folders or agent | Stop with a fix and change nothing |
