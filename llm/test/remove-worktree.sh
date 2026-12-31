#!/usr/bin/env bash
# Fixture check for scripts/remove-worktree.sh. Uses temp repos only.
set -euo pipefail

# Use each temp repo's own .git, not an inherited sandbox worktree GIT_* pointer.
unset GIT_DIR GIT_COMMON_DIR GIT_WORK_TREE

here="$(cd -P "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
script="${here}/../scripts/remove-worktree.sh"
temps=()

if [[ ! -f "$script" ]]; then
  printf '%s\n' 'scripts/remove-worktree.sh is missing.' >&2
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

# Builds $BASE with a primary checkout at $BASE/main, a submodule, and prints nothing.
# Caller uses the globals MAIN and SUB.
make_repo() {
  local base
  base="$(new_temp)"
  BASE="$base"
  MAIN="$base/main"
  SUB="$base/sub"
  mkdir -p "$SUB" "$MAIN"
  git -C "$SUB" init -q
  git_id "$SUB"
  echo sub >"$SUB/file"
  git -C "$SUB" add file
  git -C "$SUB" commit -qm init
  git -C "$MAIN" init -q
  git_id "$MAIN"
  git -C "$MAIN" config protocol.file.allow always
  echo main >"$MAIN/file"
  git -C "$MAIN" add file
  git -C "$MAIN" commit -qm init
  git -C "$MAIN" -c protocol.file.allow=always submodule add "$SUB" vendor >/dev/null
  git -C "$MAIN" commit -qm addsub
}

add_linked() {
  local branch="$1"
  local dest="$2"
  git -C "$MAIN" worktree add -b "$branch" "$dest" HEAD
  git -C "$dest" -c protocol.file.allow=always submodule update --init
}

assert_primary_intact() {
  [[ -f "$MAIN/vendor/file" ]] || fail 'primary submodule checkout is missing'
  git -C "$MAIN" submodule status >/dev/null || fail 'primary submodule status failed'
  [[ -z "$(git -C "$MAIN" status --porcelain)" ]] || fail 'primary checkout is dirty'
}

# Plain git refuses. The script removes a clean linked worktree and its branch
# when that branch is contained in the primary tip. The primary submodule stays.
clean_merged() {
  make_repo
  local wt="$BASE/wt"
  add_linked feature/merged "$wt"
  if git -C "$MAIN" worktree remove "$wt" 2>/dev/null; then
    fail 'git worktree remove succeeded without --force; this git no longer needs the script'
  fi
  [[ -d "$wt" ]] || fail 'probe removal deleted the worktree'
  "$script" --delete-branch "$wt"
  [[ ! -d "$wt" ]] || fail 'clean worktree still exists'
  if git -C "$MAIN" show-ref --verify --quiet refs/heads/feature/merged; then
    fail 'merged branch was kept'
  fi
  assert_primary_intact
  printf '%s\n' 'ok clean merged worktree'
}

# Uncommitted files and a submodule commit that is only in the worktree stay
# until --force. --force removes the worktree. An unmerged branch stays.
dirty_and_unmerged() {
  make_repo
  local wt="$BASE/wt"
  add_linked feature/open "$wt"
  echo only-here >>"$wt/vendor/file"
  git -C "$wt/vendor" add file
  git -C "$wt/vendor" commit -qm 'worktree-only submodule commit'
  echo branch-only >>"$wt/file"
  git -C "$wt" add file
  git -C "$wt" commit -qm 'unmerged branch commit'
  echo untracked >"$wt/notes.txt"
  if "$script" "$wt" 2>"$BASE/err"; then
    fail 'dirty worktree was removed'
  fi
  [[ -d "$wt" ]] || fail 'dirty worktree directory is gone'
  grep -q 'notes.txt' "$BASE/err" || fail 'untracked file was not reported'
  grep -q 'not on a branch' "$BASE/err" || fail 'unique submodule commit was not reported'
  [[ -f "$MAIN/vendor/file" && "$(cat "$MAIN/vendor/file")" == "sub" ]] || fail 'primary submodule file changed'
  if "$script" --force --delete-branch "$wt"; then
    fail 'unmerged branch delete was reported as success'
  fi
  [[ ! -d "$wt" ]] || fail 'forced removal left the directory'
  git -C "$MAIN" show-ref --verify --quiet refs/heads/feature/open || fail 'unmerged branch was deleted'
  assert_primary_intact
  printf '%s\n' 'ok dirty worktree and unmerged branch'
}

refuses_primary_and_locked() {
  make_repo
  local wt="$BASE/wt"
  add_linked feature/locked "$wt"
  if "$script" "$MAIN" 2>"$BASE/err"; then
    fail 'primary checkout was removed'
  fi
  grep -q 'primary checkout' "$BASE/err" || fail 'primary refusal was not reported'
  [[ -d "$MAIN/.git" ]] || fail 'primary git dir is missing'
  git -C "$MAIN" worktree lock "$wt"
  if "$script" "$wt" 2>"$BASE/err"; then
    fail 'locked worktree was removed'
  fi
  grep -q 'locked' "$BASE/err" || fail 'lock was not reported'
  [[ -d "$wt" ]] || fail 'locked worktree directory is gone'
  "$script" --force --delete-branch "$wt"
  [[ ! -d "$wt" ]] || fail 'forced removal left the locked worktree'
  assert_primary_intact
  printf '%s\n' 'ok primary and locked worktree'
}

clean_submodule_owner() {
  make_repo
  local wt="$BASE/sub_wt"
  local wt2="$BASE/sub_wt2"
  git -C "$MAIN/vendor" worktree add -q -b feature/sub "$wt" HEAD
  if "$script" "$MAIN/vendor" 2>"$BASE/err"; then
    fail 'primary submodule checkout was removed'
  fi
  grep -q 'primary submodule checkout' "$BASE/err" || fail 'primary submodule refusal was not reported'
  "$script" --delete-branch "$wt"
  [[ ! -d "$wt" ]] || fail 'submodule-owned worktree still exists'
  if git --git-dir="$MAIN/.git/modules/vendor" --work-tree="$MAIN/.git/modules/vendor" show-ref --verify --quiet refs/heads/feature/sub; then
    fail 'submodule-owned merged branch was kept'
  fi
  assert_primary_intact

  git -C "$MAIN/vendor" worktree add -q -b feature/sub2 "$wt2" HEAD
  rm -rf "$MAIN/vendor"
  "$script" --delete-branch "$wt2"
  [[ ! -d "$wt2" ]] || fail 'submodule-owned worktree without primary checkout still exists'
  if git --git-dir="$MAIN/.git/modules/vendor" --work-tree="$MAIN/.git/modules/vendor" show-ref --verify --quiet refs/heads/feature/sub2; then
    fail 'submodule-owned branch without primary checkout was kept'
  fi
  printf '%s\n' 'ok clean submodule-owned worktree'
}

clean_merged
dirty_and_unmerged
refuses_primary_and_locked
clean_submodule_owner
printf '%s\n' 'remove-worktree.sh ok'
