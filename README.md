# lab-cli

lab-cli sets up a sandbox for Claude Code with Docker Sandboxes (sbx). The agent can read and edit your project
folder, while you keep control of commits, branches and GitHub. The main blocks were tried in a real sandbox on
Windows. They are **not yet confirmed on macOS and Linux**, so do not rely on them alone there.

1. [Before you start](#before-you-start)
2. [Step 1: Get lab-cli](#step-1-get-lab-cli), once for each machine
3. [Step 2: Start a new project](#step-2-start-a-new-project), or [use an existing repository](#or-use-an-existing-repository)
4. [Share folders to read](#share-folders-to-read), if the agent needs them
5. [Work every day](#work-every-day)
6. [What the agent cannot do](#what-the-agent-cannot-do)
7. [If something goes wrong](#if-something-goes-wrong)
8. [Reference](#reference)

## Before you start

You need:

- Windows 11 (64-bit Intel or AMD), macOS 14 or later (Apple silicon), or Ubuntu 24.04 or later
- [Git](https://git-scm.com)
- [Node](https://nodejs.org) 20 or later
- [Docker Sandboxes (sbx)](https://docs.docker.com/ai/sandboxes/)
- A Claude subscription

Then prepare sbx, once:

1. Open a terminal. On Windows, use PowerShell.
2. Sign in to sbx:

   ```text
   sbx login
   ```

3. Choose the Locked Down network preset. Sandboxes can then reach only the hosts that they are given.

   ```text
   sbx policy init deny-all
   ```

   If sbx says that a preset is already set, go on. Balanced also works, but lets sandboxes reach many more hosts.

## Step 1: Get lab-cli

Do this once. You start at the root: the root of the drive on Windows, or your home folder on macOS and Linux.

1. Go to the root.

   Windows:

   ```text
   cd C:\
   ```

   macOS and Linux:

   ```text
   cd ~
   ```

2. Create a subfolder for your work. The examples use `dev`. To work directly in the root, skip to number 4.

   ```text
   mkdir dev
   ```

3. Go into it:

   ```text
   cd dev
   ```

4. Clone lab-cli:

   ```text
   git clone https://github.com/gifthove/lab-cli.git
   ```

5. Go into the lab-cli folder:

   ```text
   cd lab-cli
   ```

6. Make the `lab` command work in every folder. This downloads nothing.

   ```text
   npm link
   ```

7. Check your machine:

   ```text
   lab doctor
   ```

   Every line should start with `OK`. If one starts with `FAIL`, do what its `Fix:` line says and run the command again.
   A `WARN` line does not stop you, but read it.

8. Go back to the folder that holds lab-cli:

   ```text
   cd ..
   ```

You are now in `C:\dev` or `~/dev`. Keep your projects here, beside `lab-cli` and not inside it:

```text
dev
├── lab-cli
├── my-app
└── my-repo
```

## Step 2: Start a new project

Start in the folder that holds `lab-cli`, such as `C:\dev` or `~/dev`. Replace `my-app` with your project's name, using
lowercase letters, digits and hyphens. The folder and the sandbox get the same name.

1. Create a folder for the project:

   ```text
   mkdir my-app
   ```

2. Go into it. **Do everything from here on in this folder.**

   ```text
   cd my-app
   ```

3. Create its Git repository. Do this before you create the sandbox, because lab-cli can only protect a repository that
   already exists.

   ```text
   git init
   ```

4. Create the sandbox. The dot means "this folder". The first time can take a few minutes.

   ```text
   lab create my-app .
   ```

   To let the agent read other folders too, see [Share folders to read](#share-folders-to-read) first. You can only choose them now.

   The command ends with `Sandbox my-app is ready`. It also adds [Spec Kit](#spec-kit) files to the folder and lists them.

5. Start Claude Code in the sandbox:

   ```text
   lab run my-app
   ```

6. The first time, type `/login` in Claude Code to sign in with your Claude subscription, and follow what it shows.

Claude Code can now work in this folder. To leave it, type `/exit`. Next, see [Work every day](#work-every-day).

## Or use an existing repository

lab-cli does not change files that you already have. Start in the folder that holds `lab-cli`, such as `C:\dev` or `~/dev`.
Replace `my-repo` with your repository's name.

1. If the repository is only on GitHub, clone it. If it is already on your machine, skip this. It can stay where it is.

   ```text
   git clone https://github.com/<owner>/my-repo.git
   ```

2. Go into it. If it is somewhere else, use its full path. **Do everything from here on in this folder.**

   ```text
   cd my-repo
   ```

3. Look for unsaved work:

   ```text
   git status
   ```

   Commit or back up anything you want to keep, because the agent will be able to edit these files.

4. Check that the folder can be used:

   - **Credentials**: move files such as `.env`, `*.pem` and `*.key` out of the folder. See [Credential files](#credential-files).
   - **Worktrees**: use the main checkout, not a folder made with `git worktree`.
   - **Repositories inside the repository**: move them out. Submodules are fine.

   If you miss something, the next command stops and names it.

5. Create the sandbox. The dot means "this folder".

   ```text
   lab create my-repo .
   ```

   This also adds [Spec Kit](#spec-kit) files that are missing, and lists them. To add nothing, use this instead:

   ```text
   lab create my-repo . --no-speckit
   ```

   To let the agent read other folders too, see [Share folders to read](#share-folders-to-read) first. You can only choose them now.

6. Start Claude Code in the sandbox:

   ```text
   lab run my-repo
   ```

7. The first time, type `/login` in Claude Code to sign in with your Claude subscription, and follow what it shows.

## Share folders to read

Use this for notes, documentation or another repository that the agent should know about. It can read these folders, but not
change them. Add `--read` and the folder when you create the sandbox, once for each folder:

```text
lab create my-app . --read ../docs --read ../notes
```

`create` shows where the agent finds each folder, and `lab run` tells Claude Code about them at every start. Nothing is added to
them. When you change a file there, the agent sees the change.

- **Choose with care.** What the agent reads can be sent to Anthropic, and the agent can copy it into your project.
- Folders with credentials, your home folder and folders that overlap the project are refused.
- The list cannot be changed later. To change it, create a sandbox with a new name.
- The agent does not save its own notes there.
- An agent that uses `sudo` may be able to make these folders writable.

## Work every day

Open a terminal in your project folder, such as `C:\dev\my-app` or `~/dev/my-app`. Do not work from the lab-cli folder.

### Start the sandbox again

```text
lab run my-app
```

You do not need `lab create` again, and normally you do not need to sign in again.

### Keep the agent's work

The agent edits files, and you commit them. Use a terminal on your own machine, in the same project folder.

1. See which files changed:

   ```text
   git status
   ```

2. Read the changes. New files are not shown here, so open those yourself.

   ```text
   git diff
   ```

3. Choose what to commit. The dot means everything in this folder.

   ```text
   git add .
   ```

4. Commit it:

   ```text
   git commit -m "Describe the change"
   ```

5. For a new project's first push only, create an empty repository on GitHub, then connect it:

   ```text
   git remote add origin https://github.com/<owner>/my-app.git
   ```

6. Push the current branch:

   ```text
   git push -u origin HEAD
   ```

### Get new work from GitHub

Stop the sandbox first, so that the agent cannot change files while Git updates them.

1. Leave Claude Code with `/exit`.
2. Stop the sandbox with `sbx stop my-app`. This keeps it and its files.
3. Pull with `git pull`.
4. Start again with `lab run my-app`.

## What the agent cannot do

These blocks are designed into each sandbox, and lab-cli checks their settings before every start. In a
real sandbox on Windows, writing to Git data and to `--read` folders, starting a push over HTTPS, and a GitHub GraphQL request were
refused. Other GitHub changes, SSH, macOS and Linux are not yet confirmed on a real sandbox.

- **Git in your project**: commit, or create, delete, rename or switch branches. It can still read status, differences and history.
- **GitHub**: push, open or change pull requests, or change anything else. It can still clone, fetch and read over HTTPS.

Some useful things stop working as a result:

- SSH to any server on port 22. Use HTTPS addresses.
- GitHub commands that use GraphQL, such as `gh pr view`
- Git LFS downloads
- Connectors from your Claude account, and other tool servers
- Pulling from inside the sandbox

`lab run` tells Claude Code that this is intended, so that it asks you to commit and push instead of suggesting ways around it. If an
agent still suggests `sbx run --clone`, removing sbx rules or adding a GitHub token that can write, do not do it.

Know these limits:

- An agent that uses `sudo` in the sandbox may be able to undo the Git block. The GitHub block is outside the sandbox.
- `sbx run` skips lab-cli's checks. Always start with `lab run`.
- lab-cli does not control Claude cloud sessions, or a browser on your machine that is signed in to GitHub.
- Under the Balanced network preset, sandboxes can also reach the hosts on Docker's own list. Locked Down has no such list.

## If something goes wrong

lab-cli prints a `Fix:` line with every problem. Start there.

| What you see | What to do |
|---|---|
| `lab` is not found, or PowerShell does not allow scripts | See [The lab command does not work](#the-lab-command-does-not-work) |
| `npm` does not run because PowerShell does not allow scripts | Use `npm.cmd link` |
| `FAIL  network preset` | If no preset is set, run `sbx policy init deny-all`. Otherwise see [Change the network preset](#change-the-network-preset) |
| A download or website is blocked in the sandbox | See [Allow a host](#allow-a-host) |
| `is your home folder or contains it`, or `is the root of a drive` | Create a folder for the project, and use that |
| `looks like a credential file` | See [Credential files](#credential-files) |
| `keeps its Git data outside the folder` | You are in a worktree or a submodule. Use the main checkout |
| `is a Git repository that lab-cli cannot protect` | Move that repository out of the project folder |
| `Invalid sandbox name` | Use up to 63 lowercase letters, digits or hyphens, starting with a letter or digit |
| `already exists with other folders`, or `can read or change other folders` | Each project needs its own sandbox name. For the same sandbox, give the same folders, with `--read` where you used it before |
| `overlaps a project folder` | Use a folder outside the project with `--read`. The agent can already read everything in the project |
| `these folders cannot be opened` | A folder shared with `--read` was moved or deleted. Put it back, or create a sandbox with a new name |
| `it cannot be protected` | See [An older sandbox is refused](#an-older-sandbox-is-refused) |
| `a GitHub rule is missing` | In the project folder, run the same `lab create` command again |
| `these tool servers are attached` | Run the command in the `Fix:` line, then start again |
| `Do not run Git in these places` | The agent may have added or replaced a repository. Look at the places listed before you use Git there |
| `could not be read` or `could not be checked` | Run `sbx diagnose`. If it finds nothing, ask your platform team |
| `sbx refused the GitHub rule`, `have no effect` `did not protect it as requested` or `did not share its folders as requested` | Do not use that sandbox. Send the message to your platform team |
| `lab-cli sets access to GitHub and SSH itself` | Remove that host from `allowedHosts`. Sandboxes can already read from GitHub |

### Allow a host

Locked Down blocks everything that is not allowed, including package downloads from npm or PyPI. Allow only hosts you trust,
because the agent can also send data to them.

- For one sandbox: `sbx policy allow network --sandbox my-app registry.npmjs.org`
- For everyone: the platform team adds it to `allowedHosts` in [Settings](#settings). Then run the same `lab create` command again.

### Change the network preset

**A reset deletes all your local sbx rules**, including the GitHub blocks of every sandbox. Ask your platform team first.

1. Run `sbx policy reset`, then `sbx policy init deny-all`.
2. For each sandbox, run the same `lab create` command as before. This restores its rules. Until then, `lab run` refuses to start it.
3. Allow again any host that you had added yourself.

### The lab command does not work

In PowerShell, add `.cmd`:

```text
lab.cmd doctor
```

If that fails too, or `npm link` is not allowed, start lab-cli by its path. This works from a project folder beside `lab-cli`:

```text
node ../lab-cli/bin/lab.js doctor
```

Use it in place of `lab` in every command, for example:

```text
node ../lab-cli/bin/lab.js create my-app .
```

### An older sandbox is refused

Some protection can only be set when a sandbox is created. This affects sandboxes made before lab-cli had it, and projects
where `git init` was run after the sandbox was created. Files in your project folder are on your machine and are not affected.

1. If you need files from anywhere else in the sandbox, copy them out. Give the full path in the sandbox:

   ```text
   sbx cp my-app:/home/agent/notes.txt .
   ```

2. In the project folder, create a sandbox with a new name:

   ```text
   lab create my-app-2 .
   ```

3. Start it and check that you have everything:

   ```text
   lab run my-app-2
   ```

4. Remove the old sandbox if you no longer need it. **This cannot be undone.** Your project folder stays.

   ```text
   sbx rm my-app
   ```

## Reference

### Commands

```text
lab doctor
lab create <name> <folder> [more folders] [--read <folder>]... [--no-speckit]
lab run <name>
```

- `doctor` checks your machine and prints a fix for anything that is wrong.
- `create` checks your machine and folders, creates the sandbox, protects Git and GitHub, and allows the configured hosts. It
  also adds Spec Kit to the first folder. The agent can change every folder except those after `--read`. Running it again changes only what is missing.
- `run` checks the Git and GitHub protection and the folders after `--read`, then starts Claude Code in the sandbox. It never changes the protection.

Exit codes: 0 for success, 1 for a failed check or operation, 2 for wrong usage or settings. `run` returns Claude Code's own
exit code.

### Settings

The platform team owns `lab.config.json`:

| Setting | Meaning | Override |
|---|---|---|
| `allowedHosts` | Hosts each new sandbox may reach | `LAB_ALLOWED_HOSTS`, separated by commas |
| `agent` | Agent to run | `LAB_AGENT` |

- An override replaces the whole value. `create` and `run` say when they use one.
- `allowedHosts` cannot contain GitHub hosts, `*.com` or a host on port 22, because lab-cli sets that access itself.
- Removing a host from the settings does not remove it from existing sandboxes.

### Credential files

`create` refuses a folder if it, or any subfolder, contains `.env`, `.env.*`, `*.pem`, `*.key`, `id_rsa`,
`credentials.json` or `.credentials.json`. This includes folders after `--read`. Move real credentials out of the folder. Never list one as safe.

If a file only looks like a credential, list its exact path in a `.labignore` file at the top of the folder:

```text
# Test certificate, not a real key
test/fixtures/server.pem
```

- Listed files are visible in the sandbox.
- The agent can edit `.labignore`, so review changes to it.
- `run` does not look for credential files again, so it misses any that you add after `create`.

### Spec Kit

`create` copies the files of [Spec Kit](https://github.com/github/spec-kit) into `.specify` and `.claude/skills` in the first
folder, and lists what it added. You decide whether to commit them.

- It never changes a file you already have.
- If the project uses another version of Spec Kit, `create` leaves it alone and says so.
- To skip Spec Kit, add `--no-speckit`. The choice is not remembered, so add it each time.
- A Spec Kit file you delete comes back the next time you run `create` without `--no-speckit`.
- It works only when the agent is `claude`.
- If you commit the files, add `*.sh text eol=lf` to the project's `.gitattributes`. Otherwise Git on Windows can change the
  scripts so that they fail in the sandbox.
- If you commit them from Windows, run `git add --chmod=+x .specify/scripts/bash/*.sh` first, so that they can run for people
  on macOS and Linux. `create` warns about both problems.

### Maintain lab-cli

Run the tests in the lab-cli folder. They never call sbx or git.

```text
node --test
```

The Spec Kit files are a fixed copy of version 1.5.1 in `speckit/files`. To move to another version, run this in an empty
folder, with [uv](https://docs.astral.sh/uv/) installed:

```text
uvx --from specify-cli==<version> specify init --here --force --non-interactive --integration claude --script sh --ignore-agent-tools
```

Replace the contents of `speckit/files` with the result, changing the leading dot in file and folder names to `dot-`. Update
`speckit/LICENSE` if it changed, then the version and number of files in the tests and this page.
