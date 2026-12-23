#!/usr/bin/env bash
# Fixture check for scripts/remove-remote-branch.sh. Uses temp repos and a fake gh.
set -euo pipefail

here="$(cd -P "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
script="${here}/../scripts/remove-remote-branch.sh"
temps=()

if [[ ! -f "$script" ]]; then
  printf '%s\n' 'scripts/remove-remote-branch.sh is missing.' >&2
  exit 1
fi

cleanup() {
  local i=0
  while [[ "$i" -lt "${#temps[@]}" ]]; do
    rm -rf "${temps[$i]}"
    i=$((i + 1))
  done
}
trap cleanup EXIT

fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

new_temp() {
  local dir
  dir="$(mktemp -d)"
  temps+=("$dir")
  printf '%s\n' "$dir"
}

git_id() {
  git -C "$1" config user.email t@example.com
  git -C "$1" config user.name t
}

make_repo() {
  local base
  base="$(new_temp)"
  REPO="$base/work"
  REMOTE="$base/remote.git"
  BIN="$base/bin"
  mkdir -p "$REPO" "$BIN"
  git init --bare -q "$REMOTE"
  git init -q -b develop "$REPO"
  git_id "$REPO"
  echo base >"$REPO/file"
  git -C "$REPO" add file
  git -C "$REPO" commit -qm init
  git -C "$REPO" remote add origin "$REMOTE"
  git -C "$REPO" push -q -u origin develop
  cat >"$BIN/gh" <<'EOF'
#!/usr/bin/env bash
if [[ "${FAKE_GH_FAIL:-0}" == "1" ]]; then
  printf 'gh failed\n' >&2
  exit 1
fi
printf '%s\n' "${FAKE_GH_PROTECTED:-}"
EOF
  chmod +x "$BIN/gh"
  cat >"$REPO/.git/hooks/pre-push" <<'EOF'
#!/usr/bin/env bash
printf 'pre-push hook should not run\n' >&2
exit 1
EOF
  chmod +x "$REPO/.git/hooks/pre-push"
}

add_remote_branch() {
  local branch="$1"
  git -C "$REPO" push --no-verify -q origin "develop:refs/heads/${branch}"
  git -C "$REPO" fetch -q origin
  git -C "$REPO" ls-remote --heads origin "refs/heads/${branch}" | grep -q . ||
    fail "fixture branch ${branch} was not created"
}

remote_exists() {
  local branch="$1"
  [[ -n "$(git -C "$REPO" ls-remote --heads origin "refs/heads/${branch}")" ]]
}

run_script() {
  local protected="$1"
  local repo="$2"
  shift 2
  (
    cd "$REPO"
    PATH="${BIN}:${PATH}" FAKE_GH_PROTECTED="$protected" "$script" \
      --repo "$repo" --remote origin "$@"
  )
}

# A documented repo whose GitHub protected branches match docs deletes a safe
# branch even when the checkout is on protected develop and a pre-push hook
# refuses every push.
deletes_when_aligned() {
  make_repo
  add_remote_branch feature/safe
  local protected=$'develop\nmain\nstaging'
  if ! out="$(run_script "$protected" podverse/podverse feature/safe 2>&1)"; then
    fail "aligned repo deletion failed: ${out}"
  fi
  printf '%s\n' "$out" | grep -q 'Deleted remote branch feature/safe' ||
    fail 'deletion was not reported'
  if remote_exists feature/safe; then
    fail 'safe remote branch still exists'
  fi
  printf '%s\n' 'ok aligned repo deletes safe branch'
}

# Missing protected branches block deletion.
blocks_partial_protection() {
  make_repo
  add_remote_branch feature/blocked
  local protected=$'develop\nmain'
  if out="$(run_script "$protected" podverse/podverse feature/blocked 2>&1)"; then
    fail 'partial protected-branch set was accepted'
  fi
  printf '%s\n' "$out" | grep -q 'do not align' ||
    fail 'alignment refusal was not reported'
  remote_exists feature/blocked || fail 'blocked remote branch was deleted'
  printf '%s\n' 'ok partial protection blocks deletion'
}

# No protected branches blocks deletion.
blocks_no_protection() {
  make_repo
  add_remote_branch feature/unprotected
  if out="$(run_script '' podverse/podverse feature/unprotected 2>&1)"; then
    fail 'empty protected-branch set was accepted'
  fi
  printf '%s\n' "$out" | grep -q 'no protected branches' ||
    fail 'missing protection refusal was not reported'
  remote_exists feature/unprotected || fail 'unprotected branch was deleted'
  printf '%s\n' 'ok no protected branches blocks deletion'
}

# A repo absent from the Protected repos table blocks deletion.
blocks_undocumented_repo() {
  make_repo
  add_remote_branch feature/undocumented
  local protected='main'
  if out="$(run_script "$protected" podverse/undocumented-repo feature/undocumented 2>&1)"; then
    fail 'undocumented repo was accepted'
  fi
  printf '%s\n' "$out" | grep -q 'no Protected repos row' ||
    fail 'undocumented repo refusal was not reported'
  remote_exists feature/undocumented || fail 'undocumented branch was deleted'
  printf '%s\n' 'ok undocumented repo blocks deletion'
}

# A gh failure blocks deletion.
blocks_gh_failure() {
  make_repo
  add_remote_branch feature/ghfail
  local protected=$'develop\nmain\nstaging'
  if out="$(
    cd "$REPO"
    PATH="${BIN}:${PATH}" FAKE_GH_FAIL=1 "$script" \
      --repo podverse/podverse --remote origin feature/ghfail 2>&1
  )"; then
    fail 'gh failure was accepted'
  fi
  printf '%s\n' "$out" | grep -q 'could not read GitHub protected branches' ||
    fail 'gh failure refusal was not reported'
  remote_exists feature/ghfail || fail 'branch was deleted after gh failure'
  printf '%s\n' 'ok gh failure blocks deletion'
}

# A keeper/protected branch is refused even when the repo check passes.
blocks_keeper_branch() {
  make_repo
  add_remote_branch main
  local protected=$'develop\nmain\nstaging'
  if out="$(run_script "$protected" podverse/podverse main 2>&1)"; then
    fail 'keeper branch deletion was accepted'
  fi
  printf '%s\n' "$out" | grep -q 'keeper branch main' ||
    fail 'keeper refusal was not reported'
  remote_exists main || fail 'keeper remote branch was deleted'
  printf '%s\n' 'ok keeper branch is kept'
}

# A retained local branch blocks deletion of the same remote branch.
blocks_local_branch() {
  make_repo
  git -C "$REPO" branch feature/local
  git -C "$REPO" push --no-verify -q origin "feature/local:refs/heads/feature/local"
  git -C "$REPO" fetch -q origin
  local protected=$'develop\nmain\nstaging'
  if out="$(run_script "$protected" podverse/podverse feature/local 2>&1)"; then
    fail 'remote branch with local branch was accepted'
  fi
  printf '%s\n' "$out" | grep -q 'local branch feature/local still exists' ||
    fail 'local branch refusal was not reported'
  remote_exists feature/local || fail 'remote branch with local branch was deleted'
  printf '%s\n' 'ok retained local branch blocks deletion'
}

# A remote tip that moved after fetch is blocked.
blocks_moved_tip() {
  make_repo
  add_remote_branch feature/moved
  local old_sha
  old_sha="$(git -C "$REPO" rev-parse refs/remotes/origin/feature/moved)"
  echo moved >"$REPO/file"
  git -C "$REPO" add file
  git -C "$REPO" commit -qm moved
  git -C "$REPO" push --no-verify -q origin "develop:refs/heads/feature/moved"
  git -C "$REPO" update-ref refs/remotes/origin/feature/moved "$old_sha"
  local protected=$'develop\nmain\nstaging'
  if out="$(run_script "$protected" podverse/podverse feature/moved 2>&1)"; then
    fail 'moved remote tip was accepted'
  fi
  printf '%s\n' "$out" | grep -q 'does not match the fetched ref' ||
    fail 'moved tip refusal was not reported'
  remote_exists feature/moved || fail 'moved remote branch was deleted'
  printf '%s\n' 'ok moved remote tip blocks deletion'
}

deletes_when_aligned
blocks_partial_protection
blocks_no_protection
blocks_undocumented_repo
blocks_gh_failure
blocks_keeper_branch
blocks_local_branch
blocks_moved_tip
printf '%s\n' 'remove-remote-branch.sh ok'
