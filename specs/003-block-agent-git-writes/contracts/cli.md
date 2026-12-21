# Contract: Git protection in `create` and `run`

Based on the assumptions in [research.md](../research.md) R11. Extends the contracts of
[the first](../../001-governed-sandbox-setup/contracts/cli.md) and
[second](../../002-bootstrap-speckit/contracts/cli.md) features. There is no new option or setting.

## Network rules

All use `--sandbox <name>`. Paths ignore letter case.

| Decision | Host | Methods | Path or query |
|---|---|---|---|
| Allow | `github.com`, `**.github.com` | `GET`, `HEAD` | all |
| Allow | `github.com` | `POST` | `/*/*/git-upload-pack` |
| Deny | `github.com`, `**.github.com` | any | `/**/git-receive-pack` |
| Deny | `github.com`, `**.github.com` | any | `service=git-receive-pack` |
| Deny | `github.com`, `**.github.com` | `PUT`, `PATCH`, `DELETE` | all |
| Deny | `github.com` | `POST` | `/login/**`, `/repos/**`, `/graphql` |
| Deny | `github.com` | any | `/*/*/info/lfs/**` |
| Deny | `api.github.com` | `POST` | all |
| Deny | `uploads.github.com`, `ssh.github.com`, `api.githubcopilot.com`, `**.ghe.com` | all traffic | |
| Deny | `mcp-proxy.anthropic.com` | all traffic | |
| Deny | `github.com:22`, `**.github.com:22` | all traffic | |

A denial by default does not count, because approving the host later would open it. A rule must deny the request.

SSH to an address, such as `140.82.112.3:22`, is the exception. sbx v0.57.0 refuses a rule for every address on one port, so this
is blocked only by default. `create` and `run` ask about one GitHub address, and stop if it is allowed.

Any host in this table, or under one of its wildcards, any host on port 22 and `*.com` are refused in `allowedHosts` and `LAB_ALLOWED_HOSTS` with exit
code 2. lab-cli sets GitHub access itself, and a plain allow rule would open every request that is not denied.

## `create`

1. Run the `doctor` and folder checks, then find the repositories. Refuse an unsupported layout.
2. Look up the sandbox. If it exists and lacks something fixed at creation, stop and change nothing.
3. Create the sandbox if absent, with `.git` mounted read-only and only its own pull tool attached. Until the pull tool
   exists, no tool is attached.
4. Add the missing deny rules, then the allow rules.
5. Confirm every part of the protection, and say that administrator rights in the sandbox may undo the local block.
   Continue with Spec Kit as before.

## `run`

1. Confirm that the sandbox exists and uses the configured agent, as before.
2. Find the repositories again and confirm every part of the protection.
3. Record the current branch, upstream and remote address for the pull tool.
4. Start the agent.

## Failures

| Situation | Fix line | Exit code |
|---|---|---|
| Nested repository, link or bare repository | `move nested, linked and bare Git repositories out of the project folder` | 1 |
| Project is a linked worktree | `use the main checkout of this repository instead` | 1 |
| Something fixed at creation is missing | `copy any files you need out with "sbx cp", then run "lab create" with a new sandbox name` | 1 |
| A rule cannot be added or confirmed | `look for a conflicting rule in "sbx policy ls <name>", then rerun this command` | 1 |
| `run`: a network rule is missing | `run "lab create" again with the same name and folders` | 1 |
| Another tool server is attached | `run "sbx mcp unload <server> --sandbox <name>"` | 1 |
| `run`: a pointer was changed or a repository added | As for a nested repository. The message says not to run Git there | 1 |
| A new sandbox lacks what it was created with | `run "sbx diagnose". If it finds nothing, ask your platform team to check this sbx version` | 1 |
| Output from sbx is not recognized | `run "sbx diagnose". If it finds nothing, ask your platform team to check this sbx version` | 1 |

Each failure names what is wrong and says whether the sandbox exists.

## Pull tool

Two tools, both without arguments. Any argument, other tool name or malformed message is refused.

| Tool | Success | Changes |
|---|---|---|
| `pull_start` | Old and target commit, and the command to run in the sandbox; or `Already up to date` | Only the record of the upstream branch and its objects |
| `pull_finish` | `Moved from <old> to <target>` | The branch and index |

- **Refusals**: diverged, not clean, staged changes, an ignored file in the way, a submodule change, another Git operation in
  progress, a changed branch, upstream, remote address or pointer, or a repository setting that is not allowed.
- `create` leaves the tool out, and says why, if lab-cli or its settings are inside a mounted folder, a path contains a comma,
  the first folder has no upstream, or a repository setting is not allowed.
- Every refusal starts with `Refused:` and leaves the branch and files as they were.
- It starts only Git, by absolute path, without a shell and with a time limit.
- It never returns Git's own messages or the remote address, because those can hold a credential.

## Recovery for an existing sandbox

`create` and `run` print these steps, and delete nothing:

1. Copy anything you need out of the sandbox with `sbx cp`.
2. Run `lab create <new name> <folders>`.
3. Check the new sandbox. Then remove the old one yourself, if you want to.
