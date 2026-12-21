# Contract: Runner

The only way lab-cli starts another program. `src/infrastructure/runner.js` is the only file that may
import `node:child_process`.

## Call

`run(tool, args, options)` returns a promise.

- `tool`: a name from a fixed list in the runner.
- `args`: a list of separate strings.
- `options.interactive`: attach the terminal and capture nothing. Defaults to false.

## Result

- `found`: false if the program could not be found.
- `code`: exit code, or null if it did not start or was ended by a signal.
- `stdout`, `stderr`: captured text, empty when interactive.

A failing program is a result, not an exception. Callers treat anything other than `code` 0 as failed.

## Rules

- No shell, except for tools marked as `.cmd` files when running on Windows.
- Calls through a shell accept only fixed arguments defined in the code. The runner rejects any
  argument containing characters outside letters, digits, `-`, `_`, `.`, `=` and `/`.
- The runner never logs arguments or output.

## Fake runner

Same call and result. It is given scripted results, records each call in order, and fails the test on
any call that was not scripted. This is what proves that refused commands changed nothing.
