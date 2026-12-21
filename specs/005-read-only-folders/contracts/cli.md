# Contract: `--read` in `create`, and context folders in `run`

Extends the contracts of 001, 002 and 003.

```text
lab create <name> <folder> [more folders] [--read <folder>]... [--no-speckit]
```

- `--read` takes the next argument as its folder. It can be anywhere after `create`, and can be repeated.
- Without a folder after it, or with another option there, it is wrong usage: exit code 2.
- At least one project folder is needed. `doctor` and `run` do not accept `--read`.

## `create`

1. Check project and context folders together, and report every problem at once.
2. If the sandbox exists, compare folders and access as in [data-model.md](../data-model.md).
3. Create with this order of paths: project folders, their `.git:ro`, then `<context folder>:ro`.
4. Confirm with `sbx inspect` that each context folder is there and read-only. Then continue as in 003.
5. For each one print `The agent can read <host> at <target>, but not change it`. Also print once that `sudo` may undo this.

Spec Kit goes only into the first project folder.

## `run`

1. Confirm the protection from 003. Context folders are not searched for repositories.
2. Check that each context folder can still be opened.
3. Start with the instructions below. The first part is always there. The second is added when there are context folders.

```text
sbx run claude --name <name> -- --append-system-prompt "<instructions>"
```

The two parts below are joined by a space into one line. Control characters in paths are replaced:

```text
lab-cli made the project's Git data and GitHub read-only in this sandbox on purpose. The engineer commits, switches branches, pulls and pushes on their own machine. When that is needed, say what to run there. Do not suggest ways around these blocks, such as removing sbx rules, adding a GitHub token or using a sandbox made with --clone.
The engineer shared these folders with you for context. Read them when they help. You cannot change them: <target>; <target>
```

For another agent, start without them and print `NOTE  <agent> was not told about these folders: <targets>`.

## Failures

| Situation | Fix line | Exit code |
|---|---|---|
| `--read` without a folder | `use one of the commands shown above` | 2 |
| Overlaps a project folder | `use a separate folder with --read, or leave out --read` | 1 |
| Existing sandbox has other folders | `use another sandbox name, or give exactly those folders, with --read for the ones it can only read` | 1 |
| Existing sandbox has other access | `use another sandbox name, or give exactly the same folders` | 1 |
| New sandbox: context folder missing or writable | `run "sbx diagnose". If it finds nothing, ask your platform team to check this sbx version` | 1 |
| `run`: context folder missing or cannot be opened | `put <folder> back, or run "lab create" with a new sandbox name` | 1 |

Other problems use the messages for project folders. `.credentials.json` is now one of the credential names.
