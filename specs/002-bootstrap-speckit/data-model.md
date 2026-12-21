# Data Model: Bootstrap Spec Kit

## Spec Kit bundle

- `files`: text of each file by project path, always with `/` separators
- `version`: `speckit_version` in its `.specify/init-options.json`

## Project setup

- `existing`: text of each bundled path that is already in the project
- `blocked`: paths that cannot be used: a folder where a file belongs, a file where a folder belongs, a
  link that leads outside the project, or something unreadable
- `notRunnable`: shell scripts without permission to run; always empty on Windows, which has none
- `version`: a non-empty string, or unknown

## Setup plan

| State of the project | `otherVersion` | `missing` | `kept` | `blocked` |
|---|---|---|---|---|
| Absent | none | all files | none | none |
| Partial, same version | none | absent files | files that differ | none |
| Complete, same version | none | none | files that differ | none |
| Different or unknown version | set | none | none | none |
| Same version or absent, with blocked paths | none | not used | not used | set |

- `missing` always ends with `.specify/init-options.json` when that file is missing.
- `kept` never includes the constitution, which engineers are meant to edit.

## Transitions

Absent → partial → complete, by adding files. No transition changes or removes an existing file.
