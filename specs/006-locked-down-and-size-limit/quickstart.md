# Quickstart: Check This Feature

## Without sbx

Run `node --test`. Every test passes. To see the size limit work, add 100 lines to a file in `src` and run it again: one test fails and
names the limit and the size. Undo the change.

## With a real sbx

Use a test machine or one without a preset. A reset deletes all local rules.

1. Before choosing a preset, save the output of `sbx policy ls --json`, then run `lab doctor`. Expect `OK    network preset`.
2. Run `sbx policy init deny-all`. Save the output again and compare. `lab doctor` still prints OK.
3. Follow the README from Step 2 to a new project. Sign in with `/login` and ask Claude Code to change a file.
4. In the sandbox, clone a public repository over HTTPS. It works. A push is refused.
5. In the sandbox, request `https://registry.npmjs.org`. It is blocked. Allow the host as the README says, and try again. It works.
6. Add the shapes from numbers 1 and 2 to `test-support/sbx-samples.js`, without personal data, and the results to [research.md](./research.md) R2.

If number 3 or 4 fails, add the missing host to `lab.config.json` before a release.

## Timed reading

Someone new to the code reads every file in `bin` and `src`, and writes down the time. Then they explain what each command checks. More
than 60 minutes means that code must be cut.
