# Contract: README.md

Example names used throughout: folder `dev`, project and sandbox `my-app`, existing repository `my-repo`.

## Sections, in order

| # | Section | Must contain |
|---|---|---|
| 1 | What lab-cli does | Three sentences at most, and that the protection is not yet confirmed on a real sandbox |
| 2 | Before you start | Supported systems, programs to install with links, `sbx login`, `sbx policy init balanced`, Claude subscription |
| 3 | Step 1: Get lab-cli | Commands A |
| 4 | Step 2: Start a new project | Commands B |
| 5 | Or use an existing repository | Checks, then commands C |
| 6 | Work every day | Commands D |
| 7 | What the agent cannot do | Blocked actions, what stops working because of them, known limits |
| 8 | If something goes wrong | The problems below |
| 9 | Reference | Commands and exit codes, settings, credential files, Spec Kit, tests, maintaining the bundle |

Each procedure starts by naming the folder the engineer is in, and says so again when it changes.

## Commands

**A. Get lab-cli**

| Step | Windows (PowerShell) | macOS and Linux |
|---|---|---|
| Go to the root | `cd C:\` | `cd ~` |
| Make and enter a subfolder (optional) | `mkdir dev`, `cd dev` | the same |
| Clone | `git clone https://github.com/gifthove/lab-cli.git` | the same |
| Enter it | `cd lab-cli` | the same |
| Set up the short command | `npm link` | the same |
| Check the machine | `lab doctor` | the same |
| Leave the lab-cli folder | `cd ..` | the same |

**B. New project**, starting in the folder that holds `lab-cli`

1. `mkdir my-app`
2. `cd my-app`. Everything after this happens here.
3. `git init`
4. `lab create my-app .`
5. `lab run my-app`
6. `/login`, typed in Claude Code, the first time only

**C. Existing repository**

1. Only on GitHub: `git clone <address>` in the folder that holds `lab-cli`. Otherwise skip this.
2. `cd my-repo`, or the full path. Everything after this happens here.
3. `git status`. Commit or back up unsaved work.
4. Check for credential files and unsupported layouts: linked worktrees, nested repositories, bare repositories. Submodules are fine.
5. `lab create my-repo .`, or with `--no-speckit`
6. `lab run my-repo`, then `/login` the first time

**D. Every day**, in the project folder

- Start again: `lab run my-app`
- Keep work: `git status`, `git diff`, `git add`, `git commit`, `git push`, on the engineer's own machine
- First push of a new project: create an empty repository on GitHub, then `git remote add origin <address>`
- Get new work: end the session, `sbx stop my-app`, then `git pull`

## Problems

| What the engineer sees | Answer must cover |
|---|---|
| `lab` is not found or not allowed to run | `lab.cmd` in PowerShell, or `node ../lab-cli/bin/lab.js` |
| `FAIL` from `lab doctor` | Follow the `Fix:` line. The Locked Down preset always fails for now |
| Home folder or drive root refused | Use a folder of its own |
| Credential file refused | Move it out, or list a harmless one in `.labignore`. Never list a real credential |
| Repository layout refused | Use the main checkout, or move nested repositories out |
| Name already used with other folders | One sandbox name for each project. Allowed characters |
| "cannot be protected" (older sandbox) | Save files with `sbx cp`, create with a new name, check, then remove the old one |
| "A GitHub rule is missing" | Run `lab create` again with the same name and folder |
| "Do not run Git in these places" | Look at what the agent added before using Git there |
| Mounts, tools or GitHub access could not be read | `sbx diagnose`, then the platform team |
| GitHub host refused in `allowedHosts` | Remove it. Reading from GitHub is already allowed |
| Sandbox stops starting after `git init` | The repository was added after creation. Create with a new name |

## Wording rules

- One action in each step. A command that is copied must not contain a prompt sign or a comment.
- Protection is "designed to block, not yet confirmed on a real sandbox" until 003's T038 passes.
- Correct today's statement that `run` repeats no checks. It confirms the Git and GitHub protection, but does not look again for
  credential files.
- No pull by the agent is described, because it does not exist.
