# Research: Block Agent Git Writes

Sources: Docker's documentation and `sbx` command reference, read on 2026-12-21, and tests in scratch
repositories inside a sandbox. Those tests show how Git and Linux behave. They do not show what sbx enforces.

## Status of each protection

| Protection | Status | Probe |
|---|---|---|
| GitHub REST API: reads allowed, writes blocked | Documented | D |
| Git over HTTPS: fetch allowed, push blocked | Rule types documented, this combination is not | D |
| Every other write on `github.com` | **Not enforceable** as a complete rule under Balanced. Known paths are listed | D |
| Git over SSH blocked | Port rules documented | D |
| GraphQL: queries allowed, mutations blocked | **Not enforceable**. Both are blocked | D |
| Branch and commit changes by ordinary Git | Read-only file in a writable folder documented, a folder is not | B, C |
| The same, against `sudo` | Not documented, except for clone mode | B, C |
| The agent's own `git pull`, with commits blocked | **Not enforceable** | none |
| Fast-forward pull in two steps with a host tool | Host tool servers documented. Prototype passes its tests here | E |
| No edit lost to another process in the sandbox during step 2 | **Not enforceable** by the host tool. See R9 | E, measured |
| Only approved tool servers | Documented | F |
| Claude account connectors blocked | Not documented | F |
| Cloud sessions and a signed-in host browser | **Not enforceable** by sbx | F, in part |
| No commits in unrelated repositories | **Not enforceable** | none |
| `run` detects missing, unknown or changed protection | Commands documented, output is not | G |

No protection is **confirmed by a probe**. The engineer chose to go ahead on assumptions. See R11.

## R1. A pull and a commit cannot be told apart

- **Finding**: a fast-forward pull and a commit both write the index, new objects, the branch file and the logs.
  Making `.git` read-only blocks both. Making those files writable allows both.
- **Consequence**: whatever runs the pull must be outside the agent's control. The agent has `sudo`, so nothing
  inside the sandbox qualifies, including a wrapper, a hook or a skill.
- **Decision (D1, accepted)**: a pull in two steps, described in R9. An earlier version proposed that the host run
  `git pull --ff-only`. Tests showed that this is unsafe, so it is withdrawn.

## R2. Protecting the repository data

- **Layout 1**: mount `<project>` writable and `<project>/.git` read-only over it.
  - The `sbx run` reference documents a read-only *file* inside a writable workspace. An earlier version of this
    document wrongly said that this was undocumented. A read-only *folder* there is not mentioned.
  - **Tested by simulation**: viewing works, every ordinary and low-level command in `probe.sh` fails, and the data is
    unchanged afterwards. With `sudo`, mounting the project again, remounting, unmounting and a privileged container
    each undid it. The simulation was a mount made inside the sandbox.
    sbx may enforce `:ro` on the host, but the writable project share would still contain `.git`.
- **Layout 2**: the project is a linked worktree, and the main `.git` is a separate read-only workspace. The
  writable share then does not contain the repository data. The pointer file gets its own read-only mount, which Docker
  documents for single files.
- **Another possible way around both**: mounting the whole host share again. Not tested.
- **Clone mode**: Docker documents that even root in the sandbox cannot change the host repository. But the agent
  can commit in its copy, and its edits do not appear in the project folder. Not chosen (D2).
- **Rejected**: Git hooks and wrappers (R1), and organization file policies, which only decide what may be mounted.

## R3. Repository layouts

| `.git` is | Repository data | Handling |
|---|---|---|
| A folder at the project root | In that folder | Layout 1 |
| A pointer, submodule | Parent's `.git/modules` | Covered by the parent's protection |
| A pointer, linked worktree | Main repository's `.git` | Refused (D3) |
| A folder deeper in the project | In that folder | Refused |
| A link, any other pointer, or a bare repository | Anywhere | Refused |

- **Nested folders**: Docker documents that a read-only file in a subfolder can be replaced by renaming its parent
  folder. The same is likely for a nested `.git`.
- **Worktrees today**: Docker documents that the agent has no Git access in a mounted worktree, because its pointer
  leads outside. Mounting the main `.git` read-only fixes that, but also shows the agent every branch.
- **Windows pointers**: Git writes an absolute Windows path, which Linux cannot follow. Git's option for relative
  worktree paths adds a repository setting that Git 2.47, the version in this sandbox, rejects. **Tested**: a
  hand-written relative pointer works without that setting.
- **Replaced pointers**: the agent can swap the pointer for a repository of its own. Git on the host would then use
  that repository's settings, which can run programs. `run` must detect this. Until then the engineer is exposed,
  as Docker already warns for any writable `.git/hooks`.

## R4. GitHub over HTTPS

- **How rules combine** (documented): deny wins over allow. A host allow with an HTTP deny blocks only the matching
  requests. With only HTTP allows, everything else is blocked. Rules can be limited to one sandbox.
- **How Git behaves** (**tested** against a public repository): fetch sends `GET .../info/refs?service=git-upload-pack`,
  then `POST .../git-upload-pack`. Push uses `git-receive-pack` in both places, so the two can be told apart.
- **Rules**: see [contracts/cli.md](./contracts/cli.md).
- **API**: every method except `GET` and `HEAD` is blocked on `api.github.com`.
- **GraphQL**: queries and mutations are both `POST /graphql`, with the difference in the body, which rules cannot
  see. Both are blocked. Commands such as `gh pr view` use GraphQL and fail. `gh api` with `GET` should work.
- **Git LFS**: uploads and downloads start with the same request. Both are blocked.
- **Gap under Balanced**: that preset allows code hosts, deny rules cannot have exceptions, and lab-cli must not
  change machine-wide rules. So "block every `POST` except fetch" cannot be written. The remaining `POST` paths on
  `github.com` are website forms, which should need a signed-in browser session.
- **Safest alternative**: Locked Down has no host allow, so only the listed requests would pass. The README
  recommends it since `006-locked-down-and-size-limit`. Not required: the remaining paths are accepted as an assumption.
- **Host names**: Docker documents cases where a blocked host that shares an address with an allowed one can be
  reached. Probe D includes a mismatched host name.

## R5. GitHub over SSH

- sbx forwards the engineer's SSH agent by default. Turning that off is a machine-wide setting, so lab-cli leaves
  it alone.
- HTTP rules never match SSH, and fetch cannot be separated from push. SSH is therefore blocked, and reads use HTTPS.
- Docker documents that a connection without a host name can match another allowed name at the same address. Port 22
  was therefore to be denied for every address. sbx refuses that rule, so addresses rely on the default denial (R12). SSH to
  other servers is blocked only by default too.

## R6. Existing sandboxes

- **Can change later** (documented): network rules, and attaching or detaching tool servers.
- **Fixed at creation** (documented): clone mode, and starting with a fixed tool set.
- **Workspace mounts** (documented): Docker says that workspace configuration is fixed when a sandbox is created.
- **Decision**: if a mount or the tool mode is missing, change nothing. The fix is to copy out files with `sbx cp`
  and create a sandbox under a new name. The old one stays until the engineer removes it.

## R7. Tools outside the sandbox

- **Tool servers registered with sbx**: by default the agent can find and attach any of them, and their calls do not
  pass through the sandbox's network rules. Creating with a fixed set removes that ability (documented).
  Unloading every server from a named set and restarting sbx brings it back, so `run` must check.
- **Claude account connectors**: `mcp-proxy.anthropic.com` is on Docker's list of Anthropic hosts. That connectors use
  it is an assumption. Probe F records the real host.
- **Cloud sessions and scheduled agents**: Claude Code can start these through the engineer's account. If that account
  has GitHub access, they can write. They may use the same hosts as Claude Code itself, which cannot be blocked. The
  control would be in the Claude account, not in sbx.
- **Browsers**: one in the sandbox follows the network rules. One on the host, signed in to GitHub and controlled by
  a tool or extension, does not. A fixed tool set blocks it only if it is reached through sbx.
- **Consequence**: FR-011 cannot be fully met by sbx. The remaining control belongs to the platform team.

## R8. Checking in `run`

- `sbx inspect <name> --json` reports mounts and network policy, and Docker points to it for the tool set.
- `sbx policy check http --sandbox <name> --method <method> --json <url>` tests a request without sending it. It does
  not check SSH. Use `sbx policy check network` for port 22.
- Docker notes that these checks do not cover everything that happens at run time. They confirm the rules, and probe D
  confirms the effect.
- Any output that is not recognized is unknown, and `run` refuses.

## R9. Threat model for the pull tool

The tool runs on the host with the engineer's permissions. The sandbox's network rules do not apply to it. The agent
controls every file in the project folder, can change them at any moment, and chooses when to call the tool. It must
not control anything else.

**Why the host must not update files** (tested in scratch repositories):

- While a second process kept swapping a folder for a link, 504 ordinary checkouts wrote 162 files outside the project.
- With hooks and file monitoring turned off, `git pull` still ran a program from a `filter` setting and one from
  `remote.origin.uploadpack`. A fetch also ran `core.sshCommand`.
- `git pull --ff-only` accepts uncommitted edits if they are in other files, so "clean" needs its own check.
- `git read-tree -m -u` overwrites an ignored file without a warning.

**The two steps**:

1. `pull_start`, on the host: check the repository, fetch by address into the protected data, and confirm a
   fast-forward and a clean project. Return two commits and a command.
2. The agent runs that command in the sandbox. It updates the files with a temporary index.
3. `pull_finish`, on the host: confirm that the files match the upstream commit, then move the branch only if it is still
   at the old commit.

| Threat | Control | Tested with the prototype |
|---|---|---|
| Agent supplies a command, path, remote or ref | No arguments. Everything is recorded on the host | Yes |
| Swapped links lead a write elsewhere | The host never writes to the project folder | Yes, in two runs with over 20,000 swaps each. 23 and 9 pulls got past the first checks |
| Hooks | An empty hooks folder is used | Yes, eight hooks |
| Programs in repository settings | Any setting that is not on a short harmless list is refused | Yes, 32 settings |
| Programs through `.gitattributes` | They need a setting, which is refused or not loaded | Yes |
| Pointer led to another repository | Compared with the pointer recorded at setup | Yes |
| Edit made during the pull | The files must match upstream before the branch moves | Yes |
| Agent edits the tool itself, when lab-cli is in a mounted folder | The tool is left out of that sandbox | Not in the prototype |
| Tool is ended at any moment | The branch moves in one step | Yes, 12 times |
| Remote address holds a token | Git's own messages are never returned | By design |

**What this does not show**:

- A race test can only fail to find a problem. The stronger argument is that the tool has no code that writes to the
  project folder. Probe E also watches its file writes on a real host.
- During step 2, another process in the sandbox could save a file that Git then replaces. The host does not cause this and
  cannot prevent it. FR-023 is met for the host, but not fully for the sandbox.
- If the tool is ended between moving the branch and updating the index, the project shows staged changes and the next
  pull is refused. The engineer fixes that with `git reset` on the host.
- The engineer's personal Git settings are used for the fetch, because it needs their sign-in. They are trusted.
- Repositories that use Git LFS or change a submodule are refused.
- Another sandbox that finds the tool can call it, but it still acts only on its own repository.

## R10. Repositories the agent makes itself

- **Tested**: the agent can create a repository that borrows the project's read-only objects and commit there. The
  project's own history does not change.
- It becomes dangerous only if the project's pointer leads to it. The pull tool compares the pointer, `run` must do the
  same, and in layout 2 the pointer file has its own read-only mount.
- **Tested by simulation**: a read-only pointer file cannot be edited, renamed or deleted by ordinary commands. After
  `sudo` removes the mount, it can.

## R11. Assumptions made instead of probes

None of these has been tested on a real sbx. "If false" says what happens.

| # | Assumption | Basis | If false |
|---|---|---|---|
| A1 | sbx accepts `<project>/.git:ro` over a writable project, on all three systems | Documented for a file, not a folder | `create` fails. Nothing is left open |
| A2 | An agent with `sudo` can undo that mount | It could in simulation. This is the worst case | The block is stronger than promised |
| A3 | The mount is really read-only for ordinary commands | Documented for workspaces | **Not noticed**: the agent could commit |
| A4 | HTTP rules see the method, path and query of HTTPS requests to GitHub | Documented, with GitHub's API as the example | **Not noticed**: writes could pass, or fetches could fail |
| A5 | A deny rule for one sandbox wins over the preset's allow | Documented | `run` refuses, if A7 holds |
| A6 | A rule for every address on port 22 stops SSH to GitHub | Port and address rules are documented, an address range with a port is not. GitHub's names have their own rules | sbx refuses the rule and `create` stops |
| A7 | `sbx policy check http` gives the same answer as real traffic | Documented, with stated exceptions | **Not noticed** |
| A8 | The remaining `POST` paths on `github.com` need a browser session | How GitHub's website works | **Not noticed** |
| A9 | With a fixed tool set, the agent cannot find or attach another server | Documented | **Not noticed** |
| A10 | Claude connectors use `mcp-proxy.anthropic.com` | Only that Docker lists the host | **Not noticed**: a GitHub connector could write |
| A11 | `sbx inspect --json` and `sbx policy check --json` have the fields that lab-cli reads | Recorded from sbx v0.57.0, including `mcp_mode` `static` for a fixed tool set. One value is still assumed: a denial by a rule has a `rule` or a `deny_kind` other than `implicit` | `create` and `run` refuse every sandbox until lab-cli is corrected |
| A12 | The pull tool behaves on the host as it did in its tests | 57 tests pass, on Linux only | It refuses, or a pull fails |

- **Most important to check**: A4 and A6, because the GitHub block is the firm one. Probe D checks both, and takes one
  sandbox and one disposable repository.
- **Most likely to be wrong**: the value in A11 that was not recorded, and the address range in A6. The first real
  `lab create` that finishes shows both.
- An allowed host on GitHub that sbx cannot inspect is blocked, not let through. Docker documents this, and it lowers the
  risk in A4.

## R12. Results from a real sbx

sbx v0.57.0 on Windows, 2026-12-21, from output that the engineer pasted. A3, A4 and A5 were tried from inside
`lab-test-3`. The rest are settings and predictions by sbx.

- **A1 confirmed on Windows**: `<project>\.git:ro` over a writable project is accepted and reported as read-only.
- **A3 confirmed on Windows**: in `lab-test-3`, `touch` in the project's `.git` and in a `--read` folder failed with `Read-only file
  system`, and `touch` in the project worked. `sudo` and remounting were not tried.
- **A11 confirmed**: a fixed tool set is `static`, and a denial by a rule has `deny_kind` `explicit`.
- **A4 confirmed for Git over HTTPS on Windows**: the start of a push (`service=git-receive-pack`) got `403 Blocked by local rule`. The
  start of a fetch (`service=git-upload-pack`) reached GitHub. Only the query differs, so sbx reads it.
- **A5 confirmed on Windows**: `POST https://api.github.com/graphql`, which the preset allows, got `403 Blocked by local rule`.
- **A7 holds for GraphQL**: `sbx policy check` in `lab-test-2` gave the same answer. Other requests were not compared.
- **Not tried as real traffic**: REST writes, uploads, SSH, a full push, and a fetch with a sign-in.
- **A6 partly false**: names on port 22 are denied by a rule, but `0.0.0.0/0:22` is refused. SSH to an address now relies on the default
  denial, which `run` checks for one address before each start. With that change, sbx accepted every rule and `create` finished. An approval made during a session is noticed at the next start.
- **Still open**: the rest of A4 and A7, A8 to A10, macOS and Linux.
