# Data Model: Read-Only Context Folders

lab-cli stores nothing.

## ContextFolder

- `host`: real path on the engineer's machine, with links resolved. Unique in a sandbox
- `target`: path in the sandbox, as sbx reports it. Known only after creation

Rules for `host`:

- An existing folder that passes the checks for project folders, except those for Git layouts
- Not equal to, inside or around a project folder. Letter case counts as `folder-safety.js` decides for each system
- Named twice: used once

## Folders of an existing sandbox

| Wanted by `create` | In the sandbox | Result |
|---|---|---|
| Same folders, same access | the same | Continue |
| Any folder more or less | different | Refuse, change nothing |
| Context folder | writable | Refuse, change nothing |
| Project folder | read-only | Refuse, change nothing |

## Before each start

| Context folder | `run` |
|---|---|
| Exists and can be opened | Start, and tell the agent its `target` |
| Missing, not a folder or cannot be opened | Refuse |
