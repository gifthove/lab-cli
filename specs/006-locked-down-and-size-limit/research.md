# Research: Accept Locked Down and Set an Honest Size Limit

Docker's documentation was read on 2026-12-22: the `sbx policy init` reference and the local policy page. No sbx was available here.

## R1. What the check decides

- **Decision**: pass if an active machine-wide rule denies TCP connections to `**` and no machine-wide rule allows almost any host. Ignore how rules were
  created. This replaces the decision about Locked Down in R9 of `001-governed-sandbox-setup`.
- **Rationale**: Locked Down and "no preset" look the same, and both deny by default, which is at least as strict as Balanced.
  The remaining doubt is about a name, not a risk.
- **Alternatives considered**: waiting for output that tells the two apart. It keeps people on a weaker preset, and there may be none.

## R2. Choosing Locked Down

- **Documented**: `sbx policy init deny-all`. It is a one-time setup. Changing it needs `sbx policy reset`, which clears all policies.
- **Documented**: Locked Down has no baseline allow rules. Rules that come with the agent's kit still apply.
- **Documented**: under Balanced and Locked Down, a request that no rule matches is blocked and waits for approval.
- **Documented**: with `--no-input`, a command that needs an answer fails. `create` uses it, so it may fail if no preset is chosen.
- **Not confirmed**: the real rule list under Locked Down, and whether sign-in and normal use work with the configured hosts.
- Docker's own examples recommend Balanced. This project prefers Locked Down, because its users need fewer hosts.

## R3. Allowing a host

- **Decision**: the README gives two ways: `allowedHosts`, for everyone, then `lab create` again; or
  `sbx policy allow network --sandbox <name> <host>` for one sandbox. lab-cli already uses the second command itself.

## R4. Size limit

- **Finding**: `bin` and `src` have 1,387 lines, of which 1,144 are neither blank nor comments. The README has 492 lines and about 2,750 words.
  Nobody has timed a reading.
- **Decision**: at most 1,400 lines of code, read in 60 minutes, and at most 500 lines of README. A test counts the lines.
- **Rationale**: a count cannot prove that code is readable, but it stops growth nobody notices. The timed reading tests the rest.
- **Alternatives considered**: meeting 30 minutes, which means removing whole features. Counting words or complexity, which needs
  more code to explain.

## R5. The runner

- **Decision**: remove `az`, the shell path and the `platform` option. This replaces the shell part of R3 in
  `001-governed-sandbox-setup`.
- **Rationale**: no command uses them. sbx and git are ordinary programs on Windows and need no shell.
