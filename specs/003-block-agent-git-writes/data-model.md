# Data Model: Block Agent Git Writes

Based on the assumptions in [research.md](./research.md) R11. lab-cli stores only the pull tool's settings file and registration (D5).

## Repository

- `folder`: where its `.git` was found
- `data`: real path of the repository data, after following a pointer
- `layout`: `root`, `submodule` or `unsupported`. `unsupported` is refused, and includes linked worktrees

## Expected and actual protection

| Part | Expected, worked out from | Actual, read from |
|---|---|---|
| Mounts | A read-only mount that holds each repository's `data`, over every writable mount that shows it | `sbx inspect` |
| Pointers | Each leads to `data` under one of those mounts | The project folder |
| GitHub requests | A fixed list of requests that must be allowed or denied | `sbx policy check` |
| Tool set | Fixed, with only the pull tool | `sbx inspect` |
| Pull tool | Attached, or left out for a stated reason. `run` records the current branch, upstream and address | Its settings file and registration |

## State

| State | Meaning | `create` | `run` |
|---|---|---|---|
| Confirmed | Everything matches | No change | Start |
| Missing, network rules only | A rule is absent | Add it, then confirm | Refuse |
| Missing, fixed at creation | A mount or the tool mode is absent | Change nothing, stop | Refuse |
| Changed | A pointer, repository or tool differs | Change nothing, stop | Refuse |
| Unknown | Output cannot be read or recognized | Stop | Refuse |

## Pull

- `fixed`: Git program, project folder, repository data, pointer text, branch, remote, upstream and address. Written by
  `create` and again by each `run`, in a folder that no sandbox can write to
- `started`: the old and target commit from the last `pull_start`. Kept in memory only

| Position | Branch | Files | Next |
|---|---|---|---|
| Not started | old | old | `pull_start` |
| Started | old | old | The sandbox step |
| Files updated | old | target | `pull_finish`, or the sandbox step with the commits swapped to undo |
| Finished | target | target | none |

If the tool restarts while the files are updated, `pull_start` recognizes that and allows `pull_finish`.
