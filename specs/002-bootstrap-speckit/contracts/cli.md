# Contract: `create` with Spec Kit

Extends the [contract of the first feature](../../001-governed-sandbox-setup/contracts/cli.md).

```text
lab create <name> <folder> [more folders] [--no-speckit]
```

`--no-speckit` may appear anywhere after `create`. Other commands do not accept it.

## Order

1. Without `--no-speckit`, stop with exit code 2 if the agent is not `claude`.
2. Run the `doctor` checks and the folder safety checks.
3. Look up the sandbox and stop on a conflict, as before. Work out what Spec Kit setup would do, and stop
   with exit code 1 if any path is blocked.
4. Create the sandbox if absent and add its rules, as before.
5. Add the missing Spec Kit files to the first folder.

Nothing changes before step 4.

## Output

| Situation | Output | Exit code |
|---|---|---|
| Each file added | `Added <path>` | 0 |
| Files added | `Spec Kit <version> is set up in <folder>` | 0 |
| Nothing missing | `Spec Kit <version> is already complete in <folder>` | 0 |
| A file differs from ours | `Kept your own <path>` | 0 |
| Different version | `Left Spec Kit <found> in <folder> unchanged. lab-cli provides <version>` | 0 |
| Unknown version | As above, with `(unknown version)` for the version found | 0 |
| Scripts with Windows line endings | `WARN` naming each script, with a `Fix:` line | 0 |
| Scripts without permission to run (macOS and Linux) | `WARN` naming each script, with a `Fix:` line | 0 |
| Opted out | `Skipped Spec Kit setup` | 0 |
| Unsupported agent | Failure; the fix mentions `--no-speckit` | 2 |
| Blocked paths | Failure naming each, and saying that the sandbox exists if it does; the fix mentions `--no-speckit` | 1 |
| Write failure | Failure saying that the sandbox exists; the fix says to rerun | 1 |

lab-cli never stages or commits the files.
