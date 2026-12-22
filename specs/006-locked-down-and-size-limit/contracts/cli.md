# Contract: Changes to the commands

Everything else in [the first contract](../../001-governed-sandbox-setup/contracts/cli.md) stays the same.

## `doctor`, and the same checks in `create`

| Situation | Output |
|---|---|
| Denied by default: Locked Down, Balanced or no preset | `OK    network preset` |
| Almost any host is allowed | `FAIL  network preset`. The fix is to remove the rule, or change from Open to Locked Down |
| Rules missing, unreadable or not recognized | `FAIL  network preset`. The fix names `sbx policy init deny-all` and `sbx policy ls` |

lab-cli never says which preset is chosen.

## `create`

If sbx cannot create the sandbox, the fix names `sbx policy init deny-all`, for a machine without a preset, and `sbx diagnose`.

## Runner

It starts only `sbx` and `git`, never through a shell. Any other name is an error in lab-cli.
