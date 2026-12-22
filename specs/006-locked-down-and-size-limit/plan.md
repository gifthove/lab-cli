# Implementation Plan: Accept Locked Down and Set an Honest Size Limit

**Branch**: `feature/documenting-tool-2` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Summary

`doctor` judges the risk, not the preset's name: it passes when sbx denies all hosts by default and no rule opens almost everything.
The README recommends Locked Down. Principle VII gets limits that a test enforces, and the unused Azure and shell code goes.

## Technical Context

**Language/Version**: Node.js 20 or later, ES modules

**Primary Dependencies**: None at runtime. sbx and git are existing prerequisites

**Storage**: None

**Testing**: `node --test` with the fake runner

**Target Platform**: Windows, macOS and Linux

**Project Type**: Command-line tool

**Performance Goals**: No extra sbx calls

**Constraints**: The code stays at or below 1,387 lines and the README at or below 492. lab-cli never changes the preset

**Scale/Scope**: A net reduction in code

## Constitution Check

The result is the same before and after design.

| Principle | Result |
|---|---|
| I. Security First | Pass: a stricter preset is recommended, and the only path through a shell is removed |
| II. Fail Closed | Pass: open, unreadable and unrecognized rules still fail. The check completes, because it needs the default, not the label |
| III. Idempotent | Pass: nothing new is changed on the machine |
| IV. No Runtime Dependencies | Pass |
| V. Testable Without Real Tools | Pass: the real Locked Down output still has to be recorded |
| VI. Windows, macOS and Linux | Pass in tests. Programs now start in the same way on all three |
| VII. Small and Readable | **Fails today**. This feature amends the principle to 2.0.0 and enforces it. The maintainer approved the amendment by starting the work |

## Project Structure

```text
src/domain/checks.js             # Which defaults pass, and the fixes
src/infrastructure/sbx.js        # Works out the default from the rules; fix when a sandbox cannot be created
src/infrastructure/runner.js     # Only sbx and git, never a shell
test/architecture.test.js        # The two size limits
test/                            # checks, doctor, sbx, create and runner tests
.specify/memory/constitution.md  # Principle VII, version 2.0.0
README.md                        # Setup, blocked downloads and resets
```

**Structure Decision**: No new module.
