# Quickstart: check the README

Ask someone who has not used lab-cli to follow only `README.md`. Do it once on each of Windows, macOS and Ubuntu, with
[the required programs](./contracts/readme.md) installed and no copy of lab-cli.

1. **Set up**: they follow "Get lab-cli". Expect `lab doctor` to pass, and `git status` in lab-cli to show no change.
2. **New project**: time them from the first step. Expect a signed-in agent within 15 minutes, not counting downloads, and no
   change of folder after entering `my-app`.
3. **Existing repository**: before they start, record `git log -1`, `git status` and a copy of the files. Expect all existing
   files and commits to be the same afterwards.
4. **Refusals**: add an empty `.env`, then a nested repository. Expect them to find each answer in the README.
5. **Next day**: they start the sandbox again, let the agent edit a file, then commit and push it from the project folder.
6. **Automated check**: run `node --test`. Expect every test to pass.

Record any step where they had to ask, guess or leave the page. Each one is a fault in the README.
