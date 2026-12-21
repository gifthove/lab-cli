# Implementation Plan: Read-Only Context Folders

**Branch**: `feature/documenting_tool` (shared with 003 and 004) | **Date**: 2026-12-21 | **Spec**: [spec.md](./spec.md)

## Summary

`lab create` gets the option `--read <folder>`, which can be repeated. Each folder is checked like a project folder and mounted
read-only. `lab run` finds these folders in the sandbox's own description, checks that they still exist, and tells Claude Code about
them when it starts. lab-cli stores nothing.

## Technical Context

**Language/Version**: Node.js 20 or later, ES modules

**Primary Dependencies**: None at runtime

**Storage**: None. sbx holds the list of mounts

**Testing**: `node --test` with the fake runner and temporary folders

**Target Platform**: Windows, macOS and Linux

**Project Type**: Command-line tool

**Performance Goals**: One scan for each context folder in `create`. `run` only checks that each one can be opened

**Constraints**: No file added to any folder of the engineer. Creating without `--read` runs the same sbx commands as today

**Scale/Scope**: estimated at 90 new lines of code on top of 1,240. The code now has 1,381 lines

## Constitution Check

The result is the same before and after design.

| Principle | Result |
|---|---|
| I. Security First | Pass: the credential check applies, and now also finds `.credentials.json`. No file contents are printed |
| II. Fail Closed | Pass: a context folder that is missing, writable or unknown stops `create` and `run` |
| III. Idempotent | Pass: a rerun with the same folders changes nothing |
| IV. No Runtime Dependencies | Pass |
| V. Testable Without Real Tools | Pass: no new program, only new arguments |
| VI. Windows, macOS and Linux | Pass in tests with paths of each kind. A real check on all three is needed before a release |
| VII. Small and Readable | At risk: 003 already used most of the room. T037 in 003 measures it, and this feature must be included |

## Project Structure

```text
bin/lab.js                     # Reads --read, and shows it in the usage text
src/
├── application/commands.js    # create checks, mounts and confirms; run checks and tells the agent
├── domain/folder-safety.js    # Overlap rule, .credentials.json, comparison of folders
└── infrastructure/sbx.js      # Passes the agent's extra instructions to sbx run
test/                          # lab, create, run, sbx and folder-safety tests
README.md                      # Example, limits and answers to the new refusals
```

**Structure Decision**: No new module. Every part extends something that exists.
