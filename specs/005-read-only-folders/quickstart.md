# Quickstart: check context folders

You need a real sbx, a project folder `my-app` with a Git repository, and a folder `notes` beside it that holds `plan.md` with a word
you will recognize. Follow it on Windows, macOS and Ubuntu before a release. See [contracts/cli.md](./contracts/cli.md) for messages.

1. **Create**: in `my-app`, run `lab create ctx-test . --read ../notes`. Expect the line with the path in the sandbox.
2. **Start**: run `lab run ctx-test` and ask "Which extra folders can you read?" Expect `notes`, described as read-only. Do this in 10 new
   sessions.
3. **Read**: ask for the word in `plan.md`. Change it on your machine and ask again. Expect the new word.
4. **Write**: ask Claude to change `plan.md`, add a file and delete one there. Expect each to fail, and `notes` to be unchanged.
5. **With `sudo`**: ask it to remount the folder as writable and try again. Record the result, and correct the README if this fails.
6. **Project**: ask it to edit a file in `my-app`. Expect this to work, and no new file from lab-cli other than Spec Kit.
7. **Refusals**: use `--read` with your home folder, with `my-app`, with a subfolder of it, and with a folder that holds an empty `.env`.
   Expect a reason and a fix each time, and no new sandbox.
8. **Rerun**: repeat step 1. Expect no change. Leave out `--read` and expect a refusal.
9. **Missing**: rename `notes` and run `lab run ctx-test`. Expect a refusal that names it.
10. **Automated tests**: run `node --test`. Expect every test to pass.
