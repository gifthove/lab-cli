# Implementation Plan: Bootstrap Spec Kit

**Branch**: `002-bootstrap-speckit` (suggested) | **Date**: 2026-12-21 | **Spec**: [spec.md](./spec.md)

## Summary

`create` adds Spec Kit to the first project folder unless the engineer passes `--no-speckit`. lab-cli ships
a fixed copy of Spec Kit's files and adds only those that are missing. See [research.md](./research.md)
for why it does not run Spec Kit's own setup command.

## Technical Context

**Language/Version**: Node.js 20 or later, ES modules

**Primary Dependencies**: None at runtime. The bundled Spec Kit files are data that lab-cli copies

**Storage**: Files in the engineer's project folder

**Testing**: `node --test` with the fake runner and temporary folders. No network and no real `specify`

**Target Platform**: Windows, macOS and Linux

**Project Type**: Command-line tool

**Performance Goals**: Setup takes under one second on a local disk

**Constraints**: Never replace an existing file; never write outside the project folder; no new hosts

**Scale/Scope**: 30 bundled files; about 240 new lines of code

## Constitution Check

| Principle | Before design | After design |
|---|---|---|
| I. Security First | Pass: no secrets involved | Pass: links that lead outside the project are refused |
| II. Fail Closed | Pass | Pass: blocked paths stop `create` before any change; a failed write stops it with a fix |
| III. Idempotent | Pass | Pass: only missing files are added, and a killed run leaves nothing that a rerun cannot finish or remove |
| IV. No Runtime Dependencies | Pass: nothing to install | Pass |
| V. Testable Without Real Tools | Pass: no new external command | Pass |
| VI. Windows, macOS and Linux | Pass | Pass: line endings, separators and script permissions are handled and tested |
| VII. Small and Readable | Pass with a note | Pass: the bundle is third-party data, excluded from the 30-minute limit |

## Project Structure

```text
bin/lab.js                       # --no-speckit option
speckit/
├── LICENSE                      # Spec Kit's MIT license
└── files/                       # Fixed copy; "dot-" stands for a leading dot
    ├── dot-claude/skills/
    └── dot-specify/
src/
├── application/commands.js      # Setup step in create
├── domain/speckit.js            # Decides what to add, keep or leave alone
└── infrastructure/speckit.js    # Reads the bundle, reads and adds project files
test/
├── speckit.test.js              # Domain rules, bundle and file access
└── create-speckit.test.js       # create, end to end with a fake runner
```

**Structure Decision**: Keep the existing layers. File access for Spec Kit gets its own infrastructure
module so that `files.js` keeps to settings and folder safety.
