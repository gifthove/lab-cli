# lab-cli Constitution

lab-cli is a command-line tool that sets up a governed Claude Code sandbox for an engineer.

## Core Principles

### I. Security First

- lab-cli MUST NOT read, print, log or store a secret value.
- Code, configuration, output and tests MUST refer to a secret only by its location: vault name
  and secret name.
- lab-cli MUST NOT run an external command whose output it captures or displays would contain a
  secret value.

Rationale: a value the tool never holds is a value it cannot leak.

### II. Fail Closed

- Any failed check MUST stop the tool with a non-zero exit code and a one-line fix.
- A check that cannot be completed MUST be treated as failed.
- lab-cli MUST NOT downgrade a failed check to a warning or continue past it.

Rationale: a partly governed sandbox looks safe when it is not, and an engineer who is stopped
needs to know what to do next.

### III. Idempotent

- Running any command twice MUST leave the same result as running it once.
- Commands MUST inspect the current state and change only what differs from the desired state.
- Rerunning a command after an interrupted or failed run MUST be safe.

Rationale: rerunning is the natural way to recover, so it must never cause harm.

### IV. No Runtime Dependencies

- lab-cli MUST NOT require any third-party package or library to be installed at runtime.
- External tools that lab-cli operates on are prerequisites, not dependencies. Their presence MUST
  be checked before use, and a missing one fails under Principle II.
- Development-only tools MAY be used if the shipped tool runs without them.

Rationale: locked-down environments often block package registries and new installs.

### V. Testable Without Real Tools

- Every external command MUST go through one runner. No other code may start a process.
- Tests MUST replace that runner with a fake and MUST pass with none of the real tools installed.
- Tests MUST cover failure paths as well as success paths.

Rationale: a single runner lets every behavior, including rare failures, be tested on any machine.

### VI. Windows, macOS and Linux

- Every command MUST work on Windows, macOS and Linux.
- Platform differences in paths, line endings, shells and executable names MUST be handled
  explicitly and covered by tests.
- A change that does not work on all three platforms MUST NOT be released.

Rationale: engineers use all three, and governance must not depend on which machine they have.

### VII. Small and Readable

- A new team member MUST be able to read all the code that lab-cli runs, in `bin` and `src`, in 60 minutes.
- That code MUST NOT exceed 1,400 lines, and the README MUST NOT exceed 500. An automated test MUST enforce both.
- The README is outside the reading time, because people look things up in it. Tests, specifications and the bundled
  Spec Kit files do not count towards any limit.
- Code MUST favor plain, direct constructs over abstractions that serve only hypothetical needs.
- A change that would pass a limit MUST remove or simplify something else.

Rationale: people trust and maintain a security tool more readily when they can read all of it.

## Scope and Constraints

- lab-cli sets up a governed Claude Code sandbox. Work outside that purpose is out of scope.
- The implementation language is not fixed here. The first implementation plan MUST choose one and
  show that the choice satisfies Principles IV and VI.
- If principles conflict, Principle I takes precedence, followed by Principle II.

## Development Workflow

- Every implementation plan MUST include a check against each principle before design begins.
- Every behavior change MUST include automated tests that use the fake runner.
- Tests MUST pass on Windows, macOS and Linux before a release.
- Reviewers MUST reject a change that violates a principle. The remedy is to change the work or to
  amend this constitution first.

## Governance

- **Authority**: This constitution takes precedence over other project practices and documents.
- **Amendments**: An amendment MUST be proposed as a change to this file, state its reason and its
  effect on existing code, and be approved by a project maintainer before it takes effect.
- **Versioning**: Versions follow MAJOR.MINOR.PATCH. MAJOR removes or redefines a principle or
  governance rule incompatibly, MINOR adds or materially expands one, and PATCH clarifies wording
  without changing meaning.
- **Compliance review**: Every change review MUST confirm compliance with all seven principles.
  Each release MUST include a check that the tool still meets Principle VII. Before the
  first release under version 2.0.0, someone new to the code MUST read all of it, and the time MUST be recorded.

### Amendments

- **2.0.0 (2026-12-22)**: Principle VII said that all of lab-cli can be read in 30 minutes. That was not true: the
  code had 1,387 lines and the README 492, and the check that each release requires was never completed. The new
  limits are explicit and tested. The 60 minutes is an estimate until the first timed reading. If that takes
  longer, code is cut and the limit stays. **Effect on existing code**: it fits, with little room to grow. The
  planned pull tool of about 300 lines does not fit without equal cuts.

**Version**: 2.0.0 | **Ratified**: 2026-12-21 | **Last Amended**: 2026-12-22
