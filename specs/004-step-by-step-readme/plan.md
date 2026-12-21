# Implementation Plan: Step-by-Step README

**Branch**: `feature/documenting_tool` (shared with 003, by decision) | **Date**: 2026-12-21 | **Spec**: [spec.md](./spec.md)

## Summary

Rewrite `README.md` as numbered steps: get lab-cli, start a new project or use an existing repository, work every day, fix
problems, then reference. [contracts/readme.md](./contracts/readme.md) sets the sections and commands.

## Technical Context

**Language/Version**: Markdown. The one test uses Node.js 20 or later, like the rest of the project

**Primary Dependencies**: None

**Storage**: N/A

**Testing**: `node --test` checks that lab-cli accepts every `lab` command in the README. People test the steps with
[quickstart.md](./quickstart.md)

**Target Platform**: Windows, macOS and Linux

**Project Type**: Documentation of a command-line tool

**Performance Goals**: A new engineer has an agent running within 15 minutes, not counting downloads (SC-001)

**Constraints**: One file. No claim about protection that has not been confirmed on a real sandbox (FR-013)

**Scale/Scope**: `README.md`, one small test, and the file mode of `bin/lab.js`

## Constitution Check

The result is the same before and after design.

| Principle | Result |
|---|---|
| I. Security First | Pass: no secret appears, and the engineer is told not to put one in a project |
| II. Fail Closed | Pass: no behavior changes. The README explains each refusal and never says how to get around one |
| III. Idempotent | Pass: the steps say that `lab create` can be run again |
| IV. No Runtime Dependencies | Pass: `npm link` downloads nothing, and there is a way to work without it |
| V. Testable Without Real Tools | Pass: the test replaces the commands and starts nothing |
| VI. Windows, macOS and Linux | Open until the steps have been followed on all three. This blocks a release, not the writing |
| VII. Small and Readable | Pass: no new product code |

## Project Structure

```text
README.md             # Rewritten
bin/lab.js            # Marked as executable in Git. Its text does not change
test/readme.test.js   # New: lab-cli accepts every "lab" command in the README
```

**Structure Decision**: Keep one README. A separate guide would split the steps from the answers to their problems.
No `data-model.md`, because this feature has no data.
