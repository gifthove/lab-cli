# Research: Read-Only Context Folders

Sources: Docker's documentation, read on 2026-12-21, `claude --help`, and real `sbx inspect` output from
sandboxes that lab-cli created on Windows.

## R1. How the engineer names the folders

- **Decision (accepted)**: `--read <folder>`, repeated for each folder.
- **Rationale**: today's extra folders are writable, so read-only ones must look different.
- **Alternatives**: `<folder>:ro`, which is easy to miss and conflicts with the refusal of `:` in paths; a list in `lab.config.json`,
  which would apply to every project.

## R2. Mounting

- **Documented**: extra workspaces take the form `PATH[:TARGET][:ro]` and appear at the same path as on the host.
- **Recorded on Windows**: `C:\Users\...` appears as `/c/Users/...`. lab-cli therefore uses the path that sbx reports, and never works
  it out.
- **Confirmed on Windows with sbx v0.57.0**: `<folder>:ro` is accepted and reported as read-only. Writing
  there fails with `Read-only file system`, also for a `--read` folder (003 research, R12).
- **Not documented**: whether `sudo` can undo it. The spec assumes that it can.

## R3. Knowing which folders are context folders

- **Recorded**: `sbx inspect` lists every folder after the first under `additional_workspaces`, as `{ dir, read_only }`. The field is absent
  when there is none. sbx's own skills folder is not listed there.
- **Decision**: a context folder is a read-only entry there that is not the `.git` of a project folder. Its place in the sandbox comes
  from `host_mounts`, matched by path.
- **Not recorded**: what a second *writable* folder looks like there. lab-cli therefore uses only `dir` from this list, and takes the access
  from `host_mounts`, which always states it. A folder that is not in both counts as not recognized.
- **Alternative**: a file kept by lab-cli. It could disagree with the sandbox.

## R4. Telling the agent

- **Decision**: `sbx run claude --name <name> -- --append-system-prompt "<text>"`.
- **Documented**: options after `--` are added to the default ones if the first starts with `-`, also for an existing sandbox. A prompt
  there would replace the defaults, so lab-cli never passes one.
- **Checked**: Claude Code has this option. Docker does not mention it, but it works on Windows with sbx v0.57.0: the agent
  named its folder and read a file there.
- **If it does not work**: the folders can still be read, and the engineer sees their paths when `create` ends.
- **Also used for the Git and GitHub blocks (accepted 2026-12-21)**: in the first real test the agent suggested a `--clone` sandbox, removing
  the rules and adding a GitHub token. lab-cli now tells it that the blocks are intended. This is guidance, not a control.
- **Rejected**: a `CLAUDE.md` in the project, because it would change the engineer's files; `--add-dir`, because it does not say that
  a folder is read-only; sbx kits, because they are experimental.
- **Other agents (accepted)**: the option belongs to Claude Code. For another agent, `create` and `run` print a note instead.

## R5. Safety of what can be read

- The home, drive and credential checks apply unchanged.
- **Found**: `.credentials.json`, where Claude Code can keep its sign-in, is not on the list today. It is added for every folder.
- **Overlap**: a context folder that is, contains or is inside a project folder is refused. Mounts on top of each other would make it
  unclear which one applies.
- **Git layouts**: not checked, because the agent cannot change anything there.
- **Links**: Docker says that an agent cannot follow links to host paths outside the sandbox.
- **Other ways out**: what the agent reads can reach Anthropic, the allowed hosts and the project folder. The README says so.
