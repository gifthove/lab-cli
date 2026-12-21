# Contract: Commands

## Usage

```text
lab doctor
lab create <name> <folder> [more folders]
lab run <name>
```

## Exit codes

| Code | Meaning |
|---|---|
| 0 | Success. An advisory does not change this |
| 1 | A check, safety rule or sbx operation failed |
| 2 | Wrong usage or invalid configuration |

Once the agent has started, `run` returns the agent's own exit code.

## Output

- Results and progress go to standard output. Failures outside the check list go to standard error.
- Every failure includes one line starting with `Fix:`.
- Output captured from sbx is never printed, because it could contain sensitive data. The failure
  names the operation and tells the user what to run to see details. The one exception is a conflict
  with an existing sandbox, which shows its folders or agent with control characters replaced by `?`.
- When `create` or `run` uses an overridden setting, it prints
  `NOTE  <setting> overridden by <variable>`.

## `doctor`

Runs every check, even after a failure.

```text
OK    git
FAIL  sbx sign-in
      Fix: run "sbx login"; if you are already signed in, run "sbx diagnose"
WARN  Anthropic credential stored in sbx; if it is an API key, it would override your Claude subscription
      Fix: if it is an API key, run "sbx secret rm anthropic" (add "--sandbox <name>" if it is stored for one sandbox)
```

If sbx is missing, the checks that depend on it print FAIL and point to the sbx fix.

## `create`

1. Run the `doctor` checks. Stop on any FAIL.
2. Check every folder and report all problems together. Stop if there are any.
3. Look up the sandbox. Stop if it exists with different folders or a different agent.
4. Create the sandbox if absent.
5. Add missing allow rules to that sandbox only.
6. Print the reminder to type `/login` inside Claude Code on first run.

Nothing changes before step 4. If step 5 fails, the message says that the sandbox exists and that
rerunning the same command will finish the setup.

## `run`

1. Confirm that the sandbox exists. If not, stop and point to `lab create`.
2. Start the configured agent with the terminal attached.
