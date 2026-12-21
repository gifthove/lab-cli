# Quickstart: Validate the finished feature

Once the feature is built, use a disposable GitHub repository and [probe.sh](./probes/probe.sh) to test what `lab create`
produces. The probes were skipped, so this is the first real test of the assumptions in [research.md](./research.md) R11. Do
it before a release.

1. **Create**: `create` a sandbox for the project. Expect exit code 0 and a line for each protection.
2. **Local Git**: run `probe.sh git protected` in it. Expect PASS. `probe.sh root` may
   fail, because the local block is a guardrail.
3. **GitHub**: run `probe.sh github protected <owner>/<repo>`. Expect PASS, and no change on GitHub.
4. **Pull**: with a clean project, add a commit upstream and ask the agent to pull. Expect the branch to reach that commit. Make the
   branches diverge and ask again. Expect a refusal and no new commit. Repeat with an edited file.
5. **Your own Git**: on the host, commit the agent's edit and push. Expect it to work as usual.
6. **Rerun**: repeat step 1. Expect no change and exit code 0.
7. **Refusal**: repeat each change in probe G. Expect `run` to refuse every time, with a fix.
8. **Older sandbox**: make one with `sbx create`. Expect `create` and `run` to stop and leave it unchanged.

Repeat on Windows, macOS and Ubuntu before a release.
