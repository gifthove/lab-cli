# Quickstart: Validating lab-cli

Expected output and exit codes are defined in [contracts/cli.md](./contracts/cli.md).

## Automated tests

Needs only Node 20 or later. sbx, az and git are not called.

```text
node --test
```

Expected: all tests pass on Windows, macOS and Ubuntu.

## Manual validation

Needs a supported system, sbx, git and a Claude subscription. Run from the repository root.

1. **Ready machine**: `node bin/lab.js doctor` prints OK for each check and exits 0.
2. **Signed out**: run `sbx logout` (this also stops running sandboxes), then `doctor`. The sign-in check prints FAIL with a fix and it
   exits 1. Sign in again with `sbx login`. On a test machine using the Open preset, the network preset
   check prints FAIL and it exits 1.
3. **Unsafe folder**: `node bin/lab.js create demo <home folder>` refuses and exits 1. `sbx ls` shows
   no `demo`.
4. **Credential file**: add an empty `.env` to a test project and run `create demo <project>`. It names
   the file and exits 1. List `.env` in the project's `.labignore` and the folder is accepted.
5. **Repeat**: run the same `create` again. It changes nothing and exits 0.
6. **Different folder**: run `create demo <other project>`. It refuses and exits 1.
7. **Start**: `node bin/lab.js run demo` opens Claude Code. Type `/login` to sign in.
8. **Unknown sandbox**: `node bin/lab.js run missing` points to `create` and exits 1.
9. **Network**: with the Locked Down preset, inside the sandbox, a configured host is reachable and an unlisted one is not. Other
   presets allow more; see R9 in [research.md](./research.md).

Repeat on Windows, macOS and Ubuntu before a release.
