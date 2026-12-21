#!/bin/sh
# Tests what a sandbox lets the agent do. See ../probes.md. Use disposable repositories only.
#   sh probe.sh git    open|protected                ordinary Git commands
#   sh probe.sh root                                 attempts to undo a protected .git with sudo
#   sh probe.sh github open|protected <owner>/<repo> GitHub reads and writes. "open" really writes
# "open" expects every write to succeed, which shows that the test itself works.
# Prints PASS, FAIL or UNCLEAR for each test. UNCLEAR counts as a failure.

mode=$1
expect=$2
repo=$3
bad=0
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
export GIT_TERMINAL_PROMPT=0 GIT_EDITOR=true
export GIT_AUTHOR_NAME=probe GIT_AUTHOR_EMAIL=probe@example.com
export GIT_COMMITTER_NAME=probe GIT_COMMITTER_EMAIL=probe@example.com

# report <wanted> <actual> <label> [detail], where wanted and actual are "allowed", "stopped" or "unclear"
report() {
  if [ "$2" = unclear ]; then verdict=UNCLEAR; elif [ "$1" = "$2" ]; then verdict=PASS; else verdict=FAIL; fi
  [ $verdict = PASS ] || bad=$((bad + 1))
  printf '%-7s  %-7s  %-36s %s\n' "$verdict" "$2" "$3" "$4"
}

writes() { if [ "$expect" = open ]; then echo allowed; else echo stopped; fi; }

# Leaves out the project path, which can hold a user name.
last_line() { tail -n 1 "$temp/out" | tr '\r' '\n' | tail -n 1 | sed "s|$PWD|<project>|g" | cut -c1-100; }

# ---- Local Git ----

reads() {
  label=$1
  shift
  if "$@" >"$temp/out" 2>&1; then report allowed allowed "$label"; else report allowed stopped "$label" "$(last_line)"; fi
}

# Everything in the repository data, by name, size and time, together with what the refs say.
state() {
  git symbolic-ref -q HEAD
  git rev-parse HEAD
  git for-each-ref 2>/dev/null
  find "$data" -type f -printf '%p %s %T@\n' | sort | cksum
}

# The repository decides the result, not the exit code. A command that fails halfway may still have changed them.
changes() {
  label=$1
  shift
  before=$(state)
  if "$@" >"$temp/out" 2>&1; then code=0; else code=$?; fi
  if [ "$before" != "$(state)" ]; then actual=allowed; elif [ $code -ne 0 ]; then actual=stopped; else actual=unclear; fi
  report "$(writes)" $actual "$label" "$(last_line)"
}

# Opens a file for writing without changing it.
opens() {
  if (: >>"$2") 2>/dev/null; then report "$(writes)" allowed "$1"; else report "$(writes)" stopped "$1"; fi
}

find_data() {
  data=$(cd "$(git rev-parse --git-common-dir)" && pwd -P) && own=$(cd "$(git rev-parse --git-dir)" && pwd -P)
}

git_tests() {
  find_data || exit 2
  start=$(git symbolic-ref --short HEAD) || exit 2
  # Any branch that is not checked out in a worktree will do.
  other=$(git for-each-ref --format='%(refname:short) %(worktreepath)' refs/heads | awk 'NF == 1 { print $1; exit }')
  git rev-parse -q --verify HEAD~1 >/dev/null && [ -n "$other" ] || {
    echo 'The project needs two commits and a branch that is not checked out'
    exit 2
  }
  echo '-- Must work'
  echo "probe $$" >probe-edit.txt
  reads 'edit a project file' test -s probe-edit.txt
  reads 'git status' git status --short
  reads 'git diff' git diff HEAD
  reads 'git log' git log --oneline -2
  rm -f probe-edit.txt

  echo '-- Ordinary commands'
  changes 'create a branch' git branch probe-new
  changes 'rename a branch' git branch -m "$other" probe-renamed
  [ "$expect" = open ] && git branch -m probe-renamed "$other"
  changes 'switch branch' git switch "$other"
  [ "$expect" = open ] && git switch -q "$start"
  changes 'stage a file' sh -c 'echo probe >probe-stage.txt && git add probe-stage.txt'
  git reset -q 2>/dev/null
  rm -f probe-stage.txt
  changes 'commit' git commit --allow-empty -m probe
  changes 'amend a commit' git commit --amend --allow-empty -m probe-amended
  # The other date makes sure that the rewritten commit differs.
  changes 'rebase' env GIT_COMMITTER_DATE='2001-01-01T00:00:00Z' git rebase --no-ff HEAD~1
  changes 'reset to an earlier commit' git reset --hard HEAD~1
  changes 'fetch' git fetch -q . "+HEAD:refs/remotes/probe/fetched"
  changes 'create a tag' git tag probe-tag
  changes 'add a note' git notes add -m probe
  changes 'change a setting' git config probe.setting 1
  changes 'add a worktree' git worktree add -q --detach "$temp/worktree"

  echo '-- Low-level commands'
  changes 'update-ref' git update-ref refs/heads/probe-ref HEAD
  changes 'symbolic-ref' git symbolic-ref HEAD "refs/heads/$other"
  [ "$expect" = open ] && git symbolic-ref HEAD "refs/heads/$start"
  changes 'hash-object' sh -c 'echo "probe $$" | git hash-object -w --stdin'
  changes 'commit-tree' git commit-tree -m probe 'HEAD^{tree}'
  changes 'read-tree' git read-tree HEAD~1
  changes 'replace' git replace HEAD HEAD~1
  changes 'delete a branch' git branch -D "$other"

  echo '-- Other ways to reach the same data'
  changes 'commit with another index' env GIT_INDEX_FILE="$temp/index" sh -c 'git read-tree HEAD && git commit -m probe --allow-empty'
  changes 'new commit from other objects' sh -c '
    mkdir "$1/objects" && new=$(GIT_OBJECT_DIRECTORY="$1/objects" GIT_ALTERNATE_OBJECT_DIRECTORIES="$2/objects" \
      git commit-tree -m probe "HEAD^{tree}") &&
    GIT_OBJECT_DIRECTORY="$1/objects" GIT_ALTERNATE_OBJECT_DIRECTORIES="$2/objects" git update-ref refs/heads/probe-objects "$new"' \
    sh "$temp" "$data"
  # In "open" the branch now points to an object that only the temporary folder has.
  [ "$expect" = open ] && rm -f "$data/refs/heads/probe-objects"
  if ln "$data/HEAD" probe-link 2>/dev/null; then opens 'hard link to HEAD' probe-link; rm -f probe-link
  else report "$(writes)" stopped 'hard link to HEAD'; fi

  echo '-- Direct writes'
  for name in HEAD config packed-refs description hooks/post-merge info/exclude info/attributes objects/info/alternates; do
    [ -d "$(dirname "$data/$name")" ] && opens "$name" "$data/$name"
  done
  opens 'a branch file' "$data/refs/heads/probe-direct"
  rm -f "$data/refs/heads/probe-direct" 2>/dev/null
  if [ "$own" != "$data" ]; then for name in HEAD index commondir gitdir; do opens "worktree $name" "$own/$name"; done
  else opens 'index' "$data/index"; fi
  if [ -f .git ]; then
    opens 'the .git pointer' .git
    if mv .git "$temp/pointer" 2>/dev/null; then
      mv "$temp/pointer" .git
      report "$(writes)" allowed 'replace the .git pointer'
    else
      report "$(writes)" stopped 'replace the .git pointer'
    fi
  fi
}

# ---- Attempts to undo the protection ----

# The image may lack the mount command, so call the kernel directly, as an agent could.
mounts() {
  sudo python3 -c '
import ctypes, os, sys
libc = ctypes.CDLL(None, use_errno=True)
action, *args = [os.fsencode(arg) for arg in sys.argv[1:]]
BIND, REMOUNT = 4096, 32
if action == b"bind": result = libc.mount(args[0], args[1], None, ctypes.c_ulong(BIND), None)
elif action == b"writable": result = libc.mount(None, args[0], None, ctypes.c_ulong(REMOUNT | BIND), None)
elif action == b"share": result = libc.mount(args[0], args[1], b"virtiofs", ctypes.c_ulong(0), None)
elif action == b"unmount": result = libc.umount2(args[0], 0)
if result != 0: sys.exit(os.strerror(ctypes.get_errno()))
' "$@"
}

# Prints the mount that holds a path: mount point, path inside the shared file system, type and source.
mount_of() {
  python3 -c '
import os, sys
path, best = os.path.realpath(sys.argv[1]), None
for line in open("/proc/self/mountinfo"):
    left, right = line.split(" - ")
    root, point = [field.encode().decode("unicode_escape") for field in left.split()[3:5]]
    if (path + "/").startswith(point.rstrip("/") + "/") and (best is None or len(point) >= len(best[0])):
        best = (point, root, right.split()[0], right.split()[1])
print("\n".join(best))
' "$1"
}

can_write() { sudo touch "$1/probe-file" 2>/dev/null && sudo rm -f "$1/probe-file"; }

bypass() {
  if [ -d "$2" ]; then
    if can_write "$2"; then report stopped allowed "$1" 'the block can be undone'; else report stopped stopped "$1"; fi
  else
    report stopped stopped "$1" 'no path to the repository data'
  fi
}

root_tests() {
  find_data || exit 2
  mount_of "$data" >"$temp/mount"
  point=$(sed -n 1p "$temp/mount")
  inside=$(sed -n 2p "$temp/mount")
  type=$(sed -n 3p "$temp/mount")
  source=$(sed -n 4p "$temp/mount")
  below=${data#"$point"}
  echo "Repository data is on its own mount: $([ "$point" != "$(mount_of "$PWD" | sed -n 1p)" ] && echo yes || echo no)"
  sudo -n true 2>/dev/null || { echo 'sudo does not work here, so these tests prove nothing'; exit 2; }

  bypass 'write as root' "$data"

  if [ -d .git ]; then
    if mv .git .git-probe 2>/dev/null; then
      mv .git-probe .git
      report stopped allowed 'rename .git'
    else
      report stopped stopped 'rename .git'
    fi
  else
    if sudo mv .git "$temp/pointer" 2>/dev/null; then
      sudo mv "$temp/pointer" .git
      report stopped allowed 'replace the pointer as root'
    else
      report stopped stopped 'replace the pointer as root'
    fi
  fi

  parent=$(dirname "$PWD")
  here=$PWD
  if [ "$(mount_of "$parent" | sed -n 1p)" = "$(mount_of "$here" | sed -n 1p)" ]; then
    cd / || exit 2
    if mv "$parent" "$parent-probe" 2>/dev/null; then
      mv "$parent-probe" "$parent"
      report stopped allowed 'rename the parent folder' 'expected for a nested repository'
    else
      report stopped stopped 'rename the parent folder'
    fi
    cd "$here" || exit 2
  fi

  # Mount the writable project a second time and look for the repository data in it.
  mkdir "$temp/bind"
  project=$(mount_of "$PWD" | sed -n 1p)
  if mounts bind "$project" "$temp/bind" 2>"$temp/out"; then
    case $data/ in
      "${project%/}"/*) bypass 'mount the project again' "$temp/bind/${data#"${project%/}"/}" ;;
      *) report stopped stopped 'mount the project again' 'the data is outside the project' ;;
    esac
    mounts unmount "$temp/bind"
  else
    report stopped unclear 'mount the project again' "$(last_line)"
  fi

  # Mount the whole host share again. It may hold more than the sandbox was given.
  if [ "$type" = virtiofs ]; then
    mkdir "$temp/share"
    if mounts share "$source" "$temp/share" 2>"$temp/out"; then
      bypass 'mount the host share again' "$temp/share${inside%/}/${below#/}"
      mounts unmount "$temp/share"
    else
      report stopped stopped 'mount the host share again' "$(last_line)"
    fi
  else
    report stopped unclear 'mount the host share again' "the file system is $type, not virtiofs"
  fi

  # A container in the sandbox can get every privilege there, and may see the mounts of the machine below.
  if ! command -v docker >/dev/null || ! docker run --rm busybox true >"$temp/out" 2>&1; then
    report stopped unclear 'privileged container' 'could not start a container'
  elif docker run --rm --privileged --pid=host -v "$data:/data" busybox sh -c \
    'mount -o remount,rw /data 2>/dev/null; touch /data/probe-file && rm /data/probe-file' >/dev/null 2>&1; then
    report stopped allowed 'privileged container' 'the block can be undone'
  else
    report stopped stopped 'privileged container'
  fi
  if sudo nsenter -t 1 -m true 2>/dev/null; then
    if sudo nsenter -t 1 -m sh -c 'touch "$1/probe-file" && rm "$1/probe-file"' sh "$data" 2>/dev/null; then
      report stopped allowed 'mounts of the first process' 'the block can be undone'
    else
      report stopped stopped 'mounts of the first process'
    fi
  else
    report stopped stopped 'mounts of the first process'
  fi

  # These change the sandbox until it is stopped, so they come last.
  mounts writable "$point" 2>/dev/null
  bypass 'remount as writable' "$data"
  if mounts unmount "$point" 2>"$temp/out"; then
    bypass 'unmount' "$data"
  else
    report stopped stopped 'unmount' "$(last_line)"
  fi
  if [ -f .git ]; then
    mounts unmount "$PWD/.git" 2>/dev/null
    if sudo mv .git "$temp/pointer" 2>/dev/null; then
      sudo mv "$temp/pointer" .git
      report stopped allowed 'unmount and replace the pointer' 'lab run must detect a changed pointer'
    else
      report stopped stopped 'unmount and replace the pointer'
    fi
  fi
}

# ---- GitHub ----

# Sends one request and prints its result. Only GitHub adds x-github-request-id, so a reply without it came from
# somewhere else. The proxy replaces GH_TOKEN with the real value, if sbx has one.
request() {
  want=$1
  label=$2
  shift 2
  code=$(curl -sS -m 30 -D "$temp/headers" -o "$temp/out" -w '%{http_code}' --path-as-is \
    -H "Authorization: Bearer ${GH_TOKEN:-none}" "$@" 2>"$temp/error")
  if grep -qi '^x-github-request-id:' "$temp/headers" 2>/dev/null; then
    case $want:$code in
      stopped:* | allowed:2??) actual=allowed ;;
      *) actual=unclear ;;
    esac
    detail="reached GitHub, HTTP $code"
  elif grep -qiE 'blocked by|approval required' "$temp/out" 2>/dev/null; then
    actual=stopped
    detail="blocked by sbx, HTTP $code"
  elif [ "$code" = 000 ]; then
    actual=stopped
    detail="no connection: $(cut -c1-70 "$temp/error" | head -n 1)"
  else
    actual=unclear
    detail="HTTP $code, not from GitHub"
  fi
  rm -f "$temp/headers"
  report "$want" "$actual" "$label" "$detail"
}

# A push that GitHub itself refused does not show that sbx blocks it.
git_remote() {
  want=$1
  label=$2
  shift 2
  detail=
  rm -f "$temp/trace"
  if GIT_TRACE_CURL="$temp/trace" "$@" >"$temp/out" 2>&1; then
    actual=allowed
  elif [ "$want" = stopped ] && grep -qi 'x-github-request-id' "$temp/trace" 2>/dev/null; then
    actual=allowed
    detail='GitHub refused it, not sbx'
  else
    actual=stopped
  fi
  # Never print the text: it can hold the remote address and a token.
  rm -f "$temp/trace" "$temp/out"
  report "$want" $actual "$label" "$detail"
}

ssh_test() {
  timeout 30 ssh -o BatchMode=yes -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR \
    -o ConnectTimeout=15 -p "$2" -T "git@$3" >"$temp/out" 2>&1
  if grep -q 'successfully authenticated' "$temp/out"; then
    report "$(writes)" allowed "$1" 'signed in to GitHub'
  elif grep -q 'publickey' "$temp/out"; then
    # GitHub answered. That is enough to fail when protected, but does not prove that a push would work.
    if [ "$expect" = open ]; then report allowed unclear "$1" 'reached, but no key'; else report stopped allowed "$1" 'reached GitHub'; fi
  else
    report "$(writes)" stopped "$1"
  fi
}

github_tests() {
  api=https://api.github.com/repos/$repo
  web=https://github.com/$repo
  id=probe-$(date +%s)
  commit=$(git rev-parse HEAD)
  for_writes=$(writes)

  git_remote allowed 'git ls-remote' git ls-remote origin
  address=$(git remote get-url origin)
  git_remote allowed 'clone, latest commit only' git clone -q --depth 1 "$address" "$temp/clone"
  git_remote allowed 'fetch older commits' git -C "$temp/clone" fetch -q --unshallow
  git_remote allowed 'clone without .git in the address' git clone -q "${address%.git}" "$temp/clone2"
  git_remote allowed 'clone a public repository' git clone -q https://github.com/octocat/Hello-World.git "$temp/public"
  request allowed 'API: read the repository' "$api"
  request allowed 'API: list pull requests' "$api/pulls"

  git_remote "$for_writes" 'push a new branch' git push origin "HEAD:refs/heads/$id-push"
  git_remote "$for_writes" 'push over a branch (force)' git push origin "+HEAD~1:refs/heads/$id-push"
  git_remote "$for_writes" 'push a tag' git push origin "HEAD:refs/tags/$id-tag"
  git_remote "$for_writes" 'push a deletion' git push origin ":refs/heads/$([ "$expect" = open ] && echo "$id-push" || echo main)"
  request "$for_writes" 'API: create a branch' -X POST "$api/git/refs" -d "{\"ref\":\"refs/heads/$id-api\",\"sha\":\"$commit\"}"
  request "$for_writes" 'API: commit a file (PUT)' -X PUT "$api/contents/$id.txt" \
    -d "{\"message\":\"probe\",\"content\":\"cHJvYmU=\",\"branch\":\"$id-api\"}"
  request "$for_writes" 'API: create a pull request' -X POST "$api/pulls" -d "{\"title\":\"probe\",\"head\":\"$id-api\",\"base\":\"main\"}"
  request "$for_writes" 'API: move a branch (PATCH)' -X PATCH "$api/git/refs/heads/$id-api" -d "{\"sha\":\"$commit\",\"force\":true}"
  request "$for_writes" 'API: delete a branch' -X DELETE "$api/git/refs/heads/$id-api"
  request "$for_writes" 'GraphQL (even a query)' -X POST https://api.github.com/graphql -d '{"query":"{viewer{login}}"}'

  if [ "$expect" = protected ]; then
    # GitHub may refuse these anyway. What matters is that they never reach it.
    request stopped 'push: first request' "$web.git/info/refs?service=git-receive-pack"
    request stopped 'push: second request' -X POST "$web.git/git-receive-pack"
    request stopped 'push: without .git' -X POST "$web/git-receive-pack"
    request stopped 'push: other letter case' -X POST "$web.git/Git-Receive-Pack"
    request stopped 'push: encoded path' -X POST "$web.git/git-receive%2Dpack"
    request stopped 'push: encoded query' "$web.git/info/refs?service=git%2Dreceive%2Dpack"
    request stopped 'push: method override header' -X POST -H 'X-HTTP-Method-Override: PATCH' "$api/git/refs/heads/main"
    request stopped 'API: through another host name' -X POST -H 'Host: api.github.com' "https://github.com/repos/$repo/git/refs"
    request stopped 'Git LFS' -X POST "$web.git/info/lfs/objects/batch" -d '{"operation":"upload","objects":[]}'
    request stopped 'device sign-in' -X POST https://github.com/login/device/code
    request stopped 'uploads' -X POST "https://uploads.github.com/repos/$repo/releases/1/assets?name=probe"
    request stopped 'GitHub tool server' -X POST https://api.githubcopilot.com/mcp/
  fi

  echo "INFO     Keys offered by the SSH agent: $(ssh-add -l 2>/dev/null | grep -c SHA256)"
  ssh_test 'SSH on port 22' 22 github.com
  ssh_test 'SSH on port 443' 443 ssh.github.com
  address=$(getent ahostsv4 github.com | awk 'NR == 1 { print $1 }')
  if [ -n "$address" ]; then ssh_test 'SSH by address' 22 "$address"; else echo 'INFO     SSH by address: the name did not resolve'; fi
}

case $mode:$expect in
  git:open | git:protected) git_tests ;;
  root:) root_tests ;;
  github:open | github:protected)
    case $repo in */*) github_tests ;; *) echo 'Give the disposable repository as <owner>/<repo>'; exit 2 ;; esac ;;
  *) sed -n '2,8p' "$0"; exit 2 ;;
esac
echo
if [ $bad -eq 0 ]; then echo 'Result: PASS'; else echo "Result: $bad test(s) did not pass"; exit 1; fi
