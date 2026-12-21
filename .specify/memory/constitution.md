<!--
Sync Impact Report (temporary: remove before committing)
- Version change: unversioned template → 1.0.0
- Modified principles: none (initial adoption)
- Added principles: I. Security First; II. Fail Closed; III. Idempotent; IV. No Runtime Dependencies;
  V. Testable Without Real Tools; VI. Windows and macOS; VII. Small and Readable
- Added sections: Scope and Constraints; Development Workflow; Governance
- Removed sections: none
- Follow-up TODOs: none
-->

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

### VI. Windows and macOS

- Every command MUST work on both Windows and macOS.
- Platform differences in paths, line endings, shells and executable names MUST be handled
  explicitly and covered by tests.
- A change that works on only one of the two platforms MUST NOT be released.

Rationale: engineers use both, and governance must not depend on which laptop they have.

### VII. Small and Readable

- A new team member MUST be able to read all of lab-cli in 30 minutes.
- Code MUST favor plain, direct constructs over abstractions that serve only hypothetical needs.
- A change that would push the tool past the 30-minute limit MUST remove or simplify something else.

Rationale: people trust and maintain a security tool more readily when they can read all of it.

## Scope and Constraints

- lab-cli sets up a governed Claude Code sandbox. Work outside that purpose is out of scope.
- The implementation language is not fixed here. The first implementation plan MUST choose one and
  show that the choice satisfies Principles IV and VI.
- If principles conflict, Principle I takes precedence, followed by Principle II.

## Development Workflow

- Every implementation plan MUST include a check against each principle before design begins.
- Every behavior change MUST include automated tests that use the fake runner.
- Tests MUST pass on Windows and macOS before a release.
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
  Each release MUST include a check that the tool still meets Principle VII.

**Version**: 1.0.0 | **Ratified**: 2026-12-21 | **Last Amended**: 2026-12-21
