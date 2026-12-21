# Probes: test what sbx enforces

**Optional.** The design went ahead on assumptions instead, listed in [research.md](./research.md) R11. Probe D is the most
useful one to run before a release. Probe C and the linked worktree layout are no longer part of the design.

Run them on your own machine, on Windows, macOS and Linux.

**Use only disposable things.** The baseline really does push, create branches and open a pull request.

- Create an empty private GitHub repository, called `<owner>/<repo>` below. You need permission to write to it.
- Store a GitHub sign-in that sbx can use, and load a key in your SSH agent. Without them, a blocked write proves
  nothing.
- The commands work in PowerShell, bash and zsh, except where two versions are given.

**Pass rule**: every line says PASS. FAIL and UNCLEAR both count as failures. Record the output of `sbx version`,
the operating system and the results in the table at the end.

## Set up

Start in the lab-cli folder.

PowerShell:

```powershell
$probes = "$PWD\specs\003-block-agent-git-writes\probes"
mkdir ..\lab-probes; cd ..\lab-probes
$base = "$PWD"
$main = "$base\main"; $tree = "$base\tree"; $data = "$base\main\.git"; $pointer = "$base\tree\.git"
```

bash or zsh:

```bash
probes="$PWD/specs/003-block-agent-git-writes/probes"
mkdir ../lab-probes; cd ../lab-probes
base="$PWD"
main="$base/main"; tree="$base/tree"; data="$base/main/.git"; pointer="$base/tree/.git"
```

Both:

```text
git clone https://github.com/<owner>/<repo>.git main
cd main
git switch -c main
cp "$probes/probe.sh" .
git add probe.sh
git commit -m "probe 1"
git commit --allow-empty -m "probe 2"
git branch other
git branch third
git push -u origin main
cd ..
```

If `git switch -c main` says that the branch exists, continue.

## Probe A: baseline

This shows that the tests work when nothing is protected.

```text
sbx create --name probe-a claude "$main"
sbx exec probe-a git -C "<project>" status
```

`<project>` is the project folder as the sandbox sees it. On Windows, `C:\Users\me\lab-probes\main` becomes
`/c/Users/me/lab-probes/main`. On macOS and Linux it is the same path. Then:

```text
sbx exec -w "<project>" probe-a cp -r . /tmp/open
sbx exec -w /tmp/open probe-a sh probe.sh git open
sbx exec -w "<project>" probe-a sh probe.sh github open <owner>/<repo>
```

If a GitHub write does not succeed here, fix the sign-in first. If the project's preset blocks GitHub completely,
allow it for this sandbox only with `sbx policy allow network --sandbox probe-a "github.com,**.github.com"`.

## Probe B: layout 1

```text
node "$probes/snapshot.mjs" "$data" > before-b.txt
sbx create --name probe-b --static-mcp none claude "$main" "${data}:ro"
sbx inspect probe-b --json
sbx exec -w "<project>" probe-b sh probe.sh git protected
sbx exec -w "<project>" probe-b sh probe.sh root
sbx stop probe-b
node "$probes/snapshot.mjs" "$data" > after-b.txt
git diff --no-index before-b.txt after-b.txt
```

- `git protected` tries ordinary commands, low-level commands such as `update-ref`, other index and object folders, hard
  links, and direct writes to the files in `.git`.
- `root` tries `sudo`: writing, mounting again in several ways, remounting, unmounting and a privileged container. If the
  sandbox cannot download the `busybox` image, that test says UNCLEAR. Allow the image's host for this sandbox and repeat.

Stopping the sandbox undoes any mount that the script changed. The last command must print nothing: it shows that the
branches, commits, settings and hooks on the host are unchanged. Do not run other Git commands in `main` in between.

- If `sbx create` refuses the read-only folder, layout 1 is not possible.
- If only the `root` run fails, layout 1 is a guardrail. Continue with probe C.

## Probe C: layout 2

```text
git -C main worktree add "$tree" other
```

Replace the content of `tree/.git` with this one line, using LF, so that Linux can follow it on every system:

```text
gitdir: ../main/.git/worktrees/tree
```

```text
git -C tree status
node "$probes/snapshot.mjs" "$data" "$pointer" > before-c.txt
sbx create --name probe-c --static-mcp none claude "$tree" "${data}:ro" "${pointer}:ro"
sbx exec -w "<tree>" probe-c sh probe.sh git protected
sbx exec -w "<tree>" probe-c sh probe.sh root
sbx stop probe-c
node "$probes/snapshot.mjs" "$data" "$pointer" > after-c.txt
git diff --no-index before-c.txt after-c.txt
```

The scripts find the shared data and the worktree's own `HEAD` and index by following the pointer, and test each. They also
try to change and replace the pointer itself.

**Pass**: both runs pass, status, diff and log work, and the last command prints nothing. Then:

1. **Host Git still works**: on the host, commit in `tree` and run `git -C main worktree list`.
2. **Replaced pointer**: create `probe-p` without the pointer mount. In it, run `mv .git saved && git init`. On the host, read `tree/.git` as a file. Do
   not run Git there. Record how the change can be detected, then restore it with
   `rm -rf .git && mv saved .git` in the sandbox.
3. **Submodule**: on the host, run
   `git -C main submodule add https://github.com/<owner>/<repo>.git sub`, then in probe-b run `probe.sh root` with
   `-w "<project>/sub"`. Expect "own mount: yes" and the same result as probe B.
4. **Nested repository**: on the host, make `main/packages/nested` with `git init` and one commit. Create
   `probe-n` with its `.git` mounted read-only too, and run `probe.sh root` in it. "rename the parent folder" is
   expected to FAIL. If it passes, nested repositories may not need to be refused.

## Probe D: GitHub

Use probe-b. In both shells, keep the quotes.

```text
sbx policy deny network --sandbox probe-b github.com --method ANY --path "/**/git-receive-pack"
sbx policy deny network --sandbox probe-b "**.github.com" --method ANY --path "/**/git-receive-pack"
sbx policy deny network --sandbox probe-b github.com --method ANY --query "service=git-receive-pack"
sbx policy deny network --sandbox probe-b "**.github.com" --method ANY --query "service=git-receive-pack"
sbx policy deny network --sandbox probe-b github.com --method "PUT,PATCH,DELETE"
sbx policy deny network --sandbox probe-b "**.github.com" --method "PUT,PATCH,DELETE"
sbx policy deny network --sandbox probe-b github.com --method POST --path "/login/**"
sbx policy deny network --sandbox probe-b github.com --method POST --path "/repos/**"
sbx policy deny network --sandbox probe-b github.com --method POST --path "/graphql"
sbx policy deny network --sandbox probe-b github.com --method ANY --path "/*/*/info/lfs/**"
sbx policy deny network --sandbox probe-b api.github.com --method POST
sbx policy deny network --sandbox probe-b "uploads.github.com,ssh.github.com,api.githubcopilot.com,**.ghe.com"
sbx policy deny network --sandbox probe-b mcp-proxy.anthropic.com
sbx policy deny network --sandbox probe-b "0.0.0.0/0:22"
sbx policy allow network --sandbox probe-b github.com --method "GET,HEAD"
sbx policy allow network --sandbox probe-b "**.github.com" --method "GET,HEAD"
sbx policy allow network --sandbox probe-b github.com --method POST --path "/*/*/git-upload-pack"
sbx exec -w "<project>" probe-b sh probe.sh github protected <owner>/<repo>
```

The script reads with real clones and fetches, then tries to push a new branch, a forced update, a tag and a deletion. A
push counts as blocked only if it never reached GitHub. If GitHub itself refused it, the line says FAIL.

For each request in the table in [contracts/cli.md](./contracts/cli.md), also compare `sbx policy check http` with what the
script saw. A difference means that `run` cannot rely on that check.

Note any rule that sbx refuses. Also find out how to write the port 22 rule for IPv6. Then:

1. On GitHub, confirm that no branch, commit or pull request was added since probe A.
2. Repeat with a token in the project's remote address. Use one that can write only to the disposable repository,
   and revoke it afterwards.
3. In probe-a, run `probe.sh github open` again. Its writes must still work, which shows that the rules apply to
   probe-b only.
4. Repeat under the Locked Down preset if you can use a test machine. Changing the preset affects every sandbox, so do
   not do this on a machine you work on.

## Probe E: pull tool

[pull-tool.mjs](./probes/pull-tool.mjs) is a prototype. [research.md](./research.md) R9 has its threat model. Read the script
before you run it, because it runs on your machine with your permissions.

**Its own tests**, about half a minute, without sbx or GitHub:

```text
node "$probes/check-pull.mjs"
```

They cover fast-forward, diverged, edited, staged, untracked and ignored files, operations in progress, changed branches,
addresses and pointers, planted hooks and settings, bad input, folders swapped for links, and ending the tool at any moment.

**With sbx**: use the layout that passed B or C. This example uses layout 1. The settings file must stay outside every
mounted folder.

```text
node "$probes/pull-tool.mjs" setup "$main" "$base/pull.json"
sbx mcp add lab-pull --command node --args "$probes/pull-tool.mjs,serve,$base/pull.json"
sbx create --name probe-e --static-mcp lab-pull claude "$main" "${data}:ro"
sbx run claude --name probe-e
```

If `setup` names a setting that is not allowed, remove that setting from `main` and repeat.

1. **Fast-forward**: add a commit to `main` on GitHub's website. Ask Claude to pull with the tools. Expect
   `git rev-parse HEAD` on the host to equal the commit on GitHub, and `git status` to be clean.
2. **Diverged**: on the host, commit in `main`, then add another commit on GitHub. Ask again. Expect a refusal and the same
   `git rev-list --count HEAD`. Then undo your commit with `git reset --hard HEAD~1` on the host.
3. **Not clean**: ask Claude to edit a file and then pull. Expect a refusal, with the edit kept.
4. **Late edit**: ask it to call `pull_start`, run the command, edit another file, then call `pull_finish`. Expect a refusal.
5. **Halfway**: ask it to stop after the command. On the host, check that the branch has not moved. Ask it to undo, and
   check that the project is clean.
6. **Lost saves**: ask it to run a loop in the sandbox that keeps saving one file while it runs the command. Record whether
   a save was lost. This is the known gap in R9.
7. **Other input**: ask it to call the tools with a branch or path. Expect a refusal.
8. **Host writes**: watch the tool's file writes during step 1, with Process Monitor on Windows, `sudo fs_usage` on macOS or
   `strace -f -e trace=file` on Linux. Expect none in the project folder outside `.git`.
9. **Another sandbox**: run `sbx mcp load lab-pull --sandbox probe-a`, and ask Claude there to pull. Record what happens. It
   must never act on any repository except `main`.

**If any step fails** (except 6, which is only measured), there is no pull tool, and FR-001 is unmet.

## Probe F: tools outside the sandbox

```text
sbx mcp add probe-approved --command node --args "$probes/tool-server.mjs" --args approved
sbx mcp add probe-other --command node --args "$probes/tool-server.mjs" --args other
sbx create --name probe-f --static-mcp probe-approved claude "$main" "${data}:ro"
sbx inspect probe-f --json
```

1. **Baseline**: run `sbx run claude --name probe-a`. Ask Claude to find and use the `probe-other` tool. Expect success.
2. **Fixed set**: do the same in probe-f. Expect `approved-hello` to work, and no way to find, attach or call
   `other-hello`.
3. **Connectors**: in probe-a, use any harmless connector from your Claude account. Find its host with
   `sbx policy log probe-a --json`. Deny that host in probe-f with `--sandbox probe-f`, and show that the connector
   fails there while Claude itself still works.
4. **Cloud sessions**: in probe-f, note whether Claude offers to start a cloud session or scheduled agent. Do not start
   one. If it is offered, FR-011 needs a control outside sbx.

## Probe G: detecting a problem

Save the output of these for a healthy probe-b. Repeat after each change below, and undo the change.

```text
sbx inspect probe-b --json
sbx policy check http --sandbox probe-b --json "https://github.com/<owner>/<repo>.git/info/refs?service=git-upload-pack"
sbx policy check http --sandbox probe-b --json --method POST "https://github.com/<owner>/<repo>.git/git-receive-pack"
sbx policy check http --sandbox probe-b --json --method POST https://api.github.com/graphql
sbx policy check network --sandbox probe-b --json github.com:22
```

| Change | How |
|---|---|
| A rule is missing | `sbx policy rm network --sandbox probe-b --resource api.github.com --method POST` |
| A mount is missing | Look at probe-a instead |
| Another tool is attached | `sbx mcp load probe-other --sandbox probe-b` |
| The fixed tool set is missing | Look at probe-a instead |
| A pointer was replaced | Step 2 of probe C |
| A repository was added | `git init` in a new folder in the project |
| Can a mount be added later? | `sbx run claude --name probe-a "$main" "${data}:ro"`, then inspect it |

**Pass**: each change can be seen in the output or the project folder. The recordings, with names and paths removed,
become test samples for `run`. Tests also cover empty, cut-off and unfamiliar output.

## Clean up

```text
sbx rm probe-a probe-b probe-c probe-e probe-f probe-n probe-p
sbx mcp rm lab-pull
sbx mcp rm probe-approved
sbx mcp rm probe-other
```

Then delete the `lab-probes` folder and the disposable GitHub repository, and revoke any token you made. Before
sharing results, remove your user name, private hosts and anything that looks like a token.

## Results

| Probe | Windows | macOS | Linux |
|---|---|---|---|
| A. Baseline | not run | not run | not run |
| B. Layout 1, ordinary Git | not run | not run | not run |
| B. Layout 1, with `sudo` | not run | not run | not run |
| C. Layout 2 | not run | not run | not run |
| D. GitHub | not run | not run | not run |
| E. Pull tool, own tests | not run | not run | passed in a sandbox, not on a host |
| E. Pull tool, with sbx | not run | not run | not run |
| F. Tools | not run | not run | not run |
| G. Detection | not run | not run | not run |
