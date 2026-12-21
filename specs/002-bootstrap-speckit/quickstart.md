# Quickstart: Validate Spec Kit setup

Automated: `node --test`. The steps below need a real sbx. Use a throwaway project folder. Expected
messages are in [contracts/cli.md](./contracts/cli.md).

1. **New project**: `node bin/lab.js create sk-demo ../sk-demo`. Expect 30 `Added` lines and exit code 0.
2. **Commands available**: `node bin/lab.js run sk-demo`, sign in, type `/speckit`. Expect the Spec Kit
   commands. Run `/speckit-specify` with a short idea to confirm that its scripts work.
3. **Rerun**: repeat step 1. Expect "already complete" and no changed file (`git status`).
4. **Repair**: delete `.specify/templates/plan-template.md`, edit a skill, and repeat step 1. Expect one
   `Added` line, one `Kept` line, and your edit still in place.
5. **Other version**: set `speckit_version` in `.specify/init-options.json` to `1.4.0`, and repeat step 1.
   Expect both versions in the output and no changed file.
6. **Scripts** (macOS and Linux): run `chmod -x .specify/scripts/bash/*.sh` in a project set up by step 1,
   and repeat step 1. Expect a `WARN` naming the scripts.
7. **Opt out**: run `create` on another empty folder with `--no-speckit`. Expect no added file.

Repeat on Windows, macOS and Ubuntu before a release.
