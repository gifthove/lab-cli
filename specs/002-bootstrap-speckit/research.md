# Research: Bootstrap Spec Kit

## R1. How the files get into the project

**Decision**: Ship a fixed copy of the files and copy in the missing ones.

**Rationale**: `specify init --here --force --non-interactive` (1.5.1) was run in a scratch folder. It
replaced an edited skill and an edited template, which FR-005 forbids. It preserved the constitution. It
also has to be installed first, which needs network access for each sandbox.

**Alternatives considered**:
- Run `specify init` inside the sandbox: needs extra hosts and replaces files.
- Run it in a temporary folder and copy the result: safe for files, but still needs the download.
- Require it on the engineer's machine: breaks FR-012.

## R2. Source and version

**Decision**: `specify-cli` 1.5.1 from PyPI, the latest release on 2026-12-21, run with
`--integration claude --script sh`. It is MIT licensed, so its license is included.

**Rationale**: Sandboxes run Linux, so the shell scripts are the right ones on every host. Two runs gave
identical files apart from timestamps.

## R3. Names inside the bundle

**Decision**: Replace a leading dot with `dot-` in stored names.

**Rationale**: Claude Code would load a nested `.claude/skills`, and Git would apply a nested
`.gitignore`, to lab-cli itself.

## R4. Recognizing the version

**Decision**: Read `speckit_version` from `.specify/init-options.json`, and write that file last. If it
is absent, the setup counts as ours when every bundled file present in `.specify` matches, ignoring the
constitution. Otherwise the version is unknown.

**Rationale**: An interrupted setup has no version file but only our files, so a rerun can finish it.

## R5. Comparing files

**Decision**: Ignore line endings and timestamps.

**Rationale**: Git on Windows may convert line endings, and Spec Kit records when it was installed.
Neither means that the engineer edited the file.

## R6. Writing safely

**Decision**: Write each file under a temporary name, then give it its final name with a hard link, which
fails if a file is already there. Where hard links are not supported, copy it on the same condition.
Immediately before writing, check that its nearest existing folder is inside the project.

**Rationale**: A run that is killed leaves no incomplete file under a final name, so a rerun can finish.
Its temporary file, named after the final one plus `.lab-cli-tmp`, is removed by the next run.
Renaming would replace an existing file. An agent running in an existing sandbox can change the project, including by adding a
link that points elsewhere on the engineer's machine. A small window remains between check and write.
