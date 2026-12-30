#!/usr/bin/env bash
# Remove linked git worktrees, including checkouts that have submodules.
#
# `git worktree remove` stops when a worktree has a submodule git dir.
# `git worktree remove --force` is the removal that proceeds, and that same
# flag also deletes uncommitted files. A locked worktree needs a second
# `--force`. This script checks the worktree first, then passes those flags.
#
# The primary checkout is never removed. Its submodule checkouts stay.
# A submodule commit that exists only in the worktree being removed is kept
# unless `--force` is set.
#
# Usage:
#   remove-worktree.sh [--force] [--delete-branch] <worktree-path>...
#
# --force
#   Delete uncommitted and untracked files in the worktree and its submodules,
#   remove a locked worktree, and remove a detached HEAD that is on no branch.
# --delete-branch
#   After a successful remove, delete the local branch with `git branch -d`.
#   A branch that is not in the current tip is left in place.
# --keep-sandbox-volumes
#   Keep the container-owned Linux node_modules Docker volumes for the
#   removed worktree. By default they are removed (rebuild with org-sandbox deps).
#   Exit status is 1 when any removal fails or any requested branch stays.

set -euo pipefail

force=0
delete_branch=0
keep_sandbox_volumes=0
paths=()

usage() {
  cat <<'EOF'
Usage: remove-worktree.sh [--force] [--delete-branch] <worktree-path>...

Remove linked worktrees. A worktree with a submodule checked out is removed
after this script checks the tree. The primary checkout is left in place.

--force
    Delete uncommitted and untracked files in that worktree and its
    submodules, and remove a locked worktree.
--delete-branch
    Delete the local branch that was checked out, with git branch -d.
    A branch that is not merged into the current tip is left in place.
--keep-sandbox-volumes
    Keep the container-owned Linux node_modules Docker volumes for the removed
    worktree (default: remove them; rebuild with org-sandbox deps).
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --force)
      force=1
      shift
      ;;
    --delete-branch)
      delete_branch=1
      shift
      ;;
    --keep-sandbox-volumes)
      keep_sandbox_volumes=1
      shift
      ;;
    -h | --help)
      usage
      exit 0
      ;;
    --)
      shift
      while [[ $# -gt 0 ]]; do
        paths+=("$1")
        shift
      done
      ;;
    -*)
      printf 'Unknown option: %s\n' "$1" >&2
      usage >&2
      exit 2
      ;;
    *)
      paths+=("$1")
      shift
      ;;
  esac
done

if [[ "${#paths[@]}" -eq 0 ]]; then
  usage >&2
  exit 2
fi

canon_dir() {
  (cd "$1" && pwd -P)
}

OWNER_KIND=""
OWNER_MAIN=""
OWNER_COMMON=""

# Resolve the repository that owns this linked worktree: a primary checkout or
# a submodule git dir.
resolve_owner() {
  local wt="$1"
  local common candidate git_dir
  common="$(git -C "$wt" rev-parse --path-format=absolute --git-common-dir)"
  OWNER_COMMON="$common"
  if [[ -d "$(dirname "$common")" ]]; then
    candidate="$(canon_dir "$(dirname "$common")")"
    git_dir="$(git -C "$candidate" rev-parse --path-format=absolute --git-dir 2>/dev/null || true)"
    if [[ "$git_dir" == "$common" ]]; then
      OWNER_KIND=primary
      OWNER_MAIN="$candidate"
      return 0
    fi
  fi
  if git --git-dir="$common" --work-tree="$common" rev-parse --git-dir >/dev/null 2>&1; then
    OWNER_KIND=submodule
    OWNER_MAIN=""
    return 0
  fi
  printf 'Cannot find the primary checkout or submodule git dir for %s\n' "$wt" >&2
  return 1
}

owner_git() {
  if [[ "$OWNER_KIND" == submodule ]]; then
    git --git-dir="$OWNER_COMMON" --work-tree="$OWNER_COMMON" "$@"
  else
    git -C "$OWNER_MAIN" "$@"
  fi
}

# Sets WT_LOCKED (0/1), WT_BRANCH (empty when detached), and returns 0 when
# the path is a registered worktree.
read_worktree_record() {
  local want="$1"
  local line path="" this_locked=0 this_branch="" matched=0
  WT_LOCKED=0
  WT_BRANCH=""

  flush_record() {
    local canon=""
    if [[ "$matched" -eq 1 || -z "$path" || ! -d "$path" ]]; then
      return 0
    fi
    canon="$(canon_dir "$path")"
    if [[ "$canon" == "$want" ]]; then
      matched=1
      WT_LOCKED="$this_locked"
      WT_BRANCH="$this_branch"
    fi
    return 0
  }

  while IFS= read -r line; do
    case "$line" in
      worktree\ *)
        flush_record
        path="${line#worktree }"
        this_locked=0
        this_branch=""
        ;;
      locked*)
        this_locked=1
        ;;
      branch\ *)
        this_branch="${line#branch }"
        this_branch="${this_branch#refs/heads/}"
        ;;
      detached)
        this_branch=""
        ;;
    esac
  done < <(git -C "$want" worktree list --porcelain)
  flush_record
  [[ "$matched" -eq 1 ]]
}

# Submodule commits that live only in this worktree's module git dir are lost
# when the worktree is removed. A commit reachable from the primary checkout's
# submodule refs survives.
submodule_commits_surviving() {
  local wt="$1"
  local main="$2"
  local sm_path head common primary_sm surviving
  common="$(git -C "$wt" rev-parse --path-format=absolute --git-common-dir)"
  if [[ ! -f "$wt/.gitmodules" ]]; then
    return 0
  fi
  # $sm_path is expanded by git submodule foreach, not by this shell.
  # shellcheck disable=SC2016
  while IFS= read -r sm_path; do
    [[ -n "$sm_path" ]] || continue
    if [[ ! -e "$wt/$sm_path/.git" ]]; then
      continue
    fi
    head="$(git -C "$wt/$sm_path" rev-parse HEAD)"
    surviving=0
    if [[ -n "$main" ]]; then
      primary_sm="$main/$sm_path"
      if [[ -e "$primary_sm/.git" ]]; then
        if git -C "$primary_sm" cat-file -e "${head}^{commit}" 2>/dev/null; then
          if git -C "$primary_sm" for-each-ref --contains "$head" --format='%(refname)' | grep -q .; then
            surviving=1
          elif [[ "$(git -C "$primary_sm" rev-parse HEAD)" == "$head" ]]; then
            surviving=1
          fi
        fi
      fi
    fi
    if [[ "$surviving" -eq 0 && -d "$common/modules/$sm_path" ]]; then
      if git --git-dir="$common/modules/$sm_path" cat-file -e "${head}^{commit}" 2>/dev/null; then
        if git --git-dir="$common/modules/$sm_path" for-each-ref --contains "$head" --format='%(refname)' | grep -q .; then
          surviving=1
        fi
      fi
    fi
    if [[ "$surviving" -eq 0 ]]; then
      printf 'Submodule %s is at %s, which is not on a branch in the primary checkout.\n' "$sm_path" "$head" >&2
      return 1
    fi
  done < <(git -C "$wt" submodule foreach --recursive --quiet 'printf "%s\n" "$sm_path"')
  return 0
}

dirt_of() {
  local wt="$1"
  local super inner sm_path st
  super="$(git -C "$wt" status --porcelain --untracked-files=all --ignore-submodules=none || true)"
  inner=""
  if [[ -f "$wt/.gitmodules" ]]; then
    # shellcheck disable=SC2016
    while IFS= read -r sm_path; do
      [[ -n "$sm_path" && -e "$wt/$sm_path/.git" ]] || continue
      st="$(git -C "$wt/$sm_path" status --porcelain --untracked-files=all --ignore-submodules=none || true)"
      if [[ -n "$st" ]]; then
        inner="${inner}${sm_path}"$'\n'"${st}"$'\n'
      fi
    done < <(git -C "$wt" submodule foreach --recursive --quiet 'printf "%s\n" "$sm_path"')
  fi
  printf '%s' "$super"
  if [[ -n "$super" && -n "$inner" ]]; then
    printf '\n'
  fi
  printf '%s' "$inner"
}

cleanup_worktree_volumes() {
  local wt="$1" sandbox_cli script_dir volumes volume
  if [[ "${keep_sandbox_volumes}" -eq 1 ]]; then
    printf 'Keeping container node_modules volumes for %s\n' "$wt"
    return 0
  fi
  script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
  sandbox_cli="$script_dir/../../sandbox/bin/org-sandbox.mjs"
  if [[ -f "$sandbox_cli" ]] && command -v node >/dev/null 2>&1; then
    if ! node "$sandbox_cli" __cleanup-worktree --worktree "$wt"; then
      printf 'Warning: container node_modules volume cleanup failed for %s (stop its org-sandbox container with org-sandbox down first, or keep volumes with --keep-sandbox-volumes)\n' "$wt" >&2
    fi
    return 0
  fi
  if command -v docker >/dev/null 2>&1; then
    volumes="$(docker volume ls -q \
      --filter "label=org.podverse.sandbox.node_modules=1" \
      --filter "label=org.podverse.sandbox.worktree=${wt}" 2>/dev/null || true)"
    for volume in ${volumes}; do
      docker volume rm "$volume" >/dev/null 2>&1 || \
        printf 'Warning: could not remove container node_modules volume %s\n' "$volume" >&2
    done
  fi
  return 0
}

remove_one() {
  local raw="$1"
  local wt main head refs dirt blocked wt_git_dir
  if [[ ! -d "$raw" ]]; then
    printf 'Not a directory: %s\n' "$raw" >&2
    return 1
  fi
  wt="$(canon_dir "$raw")"
  if ! git -C "$wt" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    printf 'Not a git checkout: %s\n' "$wt" >&2
    return 1
  fi
  local top
  top="$(canon_dir "$(git -C "$wt" rev-parse --show-toplevel)")"
  if [[ "$top" != "$wt" ]]; then
    printf 'Pass the worktree root (%s), not %s\n' "$top" "$wt" >&2
    return 1
  fi
  if ! resolve_owner "$wt"; then
    return 1
  fi
  main="$OWNER_MAIN"
  if [[ "$OWNER_KIND" == primary && "$wt" == "$main" ]]; then
    printf 'Refusing to remove the primary checkout %s\n' "$main" >&2
    return 1
  fi
  if [[ "$OWNER_KIND" == submodule ]]; then
    wt_git_dir="$(git -C "$wt" rev-parse --path-format=absolute --git-dir)"
    if [[ "$wt_git_dir" == "$OWNER_COMMON" ]]; then
      printf 'Refusing to remove the primary submodule checkout %s\n' "$wt" >&2
      return 1
    fi
  fi
  if ! read_worktree_record "$wt"; then
    printf 'Not a registered worktree: %s\n' "$wt" >&2
    return 1
  fi

  if [[ "$WT_LOCKED" -eq 1 && "$force" -eq 0 ]]; then
    printf 'Worktree is locked: %s\n' "$wt" >&2
    printf 'Pass --force to remove a locked worktree.\n' >&2
    return 1
  fi

  blocked=0
  if [[ -z "$WT_BRANCH" ]]; then
    head="$(git -C "$wt" rev-parse HEAD)"
    refs="$(owner_git for-each-ref --contains "$head" --format='%(refname)')"
    if [[ -z "$refs" ]]; then
      printf 'Detached HEAD %s on %s is not on any branch.\n' "$head" "$wt" >&2
      blocked=1
    fi
  fi

  if ! submodule_commits_surviving "$wt" "$main"; then
    blocked=1
  fi

  dirt="$(dirt_of "$wt")"
  if [[ -n "$dirt" ]]; then
    if [[ "$force" -eq 0 ]]; then
      printf 'Uncommitted files in %s:\n%s\n' "$wt" "$dirt" >&2
    else
      printf 'Discarding uncommitted files in %s:\n%s\n' "$wt" "$dirt" >&2
    fi
    blocked=1
  fi

  if [[ "$blocked" -eq 1 && "$force" -eq 0 ]]; then
    printf 'Pass --force to remove %s anyway.\n' "$wt" >&2
    return 1
  fi
  if [[ "$blocked" -eq 1 ]]; then
    printf 'Continuing with --force for %s.\n' "$wt" >&2
  fi

  # Best-effort per-worktree slot cleanup (drop slot DBs, flush Valkey DB, release slot)
  local script_dir slot_cli cleanup_hook
  script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
  slot_cli="$script_dir/../../worktree-env/bin/worktree-slot.mjs"
  cleanup_hook=""
  if [[ -x "$wt/scripts/local-env/cleanup-slot.sh" ]]; then
    cleanup_hook="$wt/scripts/local-env/cleanup-slot.sh"
  elif [[ -n "$main" && -x "$main/scripts/local-env/cleanup-slot.sh" ]]; then
    cleanup_hook="$main/scripts/local-env/cleanup-slot.sh"
  fi
  if [[ -n "$cleanup_hook" ]]; then
    "$cleanup_hook" "$wt" || printf 'Warning: slot cleanup hook failed for %s (continuing removal)\n' "$wt" >&2
  fi
  if [[ -f "$slot_cli" ]] && command -v node >/dev/null 2>&1; then
    node "$slot_cli" release --path "$wt" >/dev/null 2>&1 || true
  fi

  local -a remove_args
  remove_args=(--force)
  if [[ "$WT_LOCKED" -eq 1 ]]; then
    remove_args+=(--force)
  fi
  if ! owner_git worktree remove "${remove_args[@]}" "$wt"; then
    printf 'git worktree remove failed for %s\n' "$wt" >&2
    return 1
  fi
  owner_git worktree prune
  printf 'Removed %s\n' "$wt"
  cleanup_worktree_volumes "$wt"

  if [[ "$delete_branch" -eq 1 ]]; then
    if [[ -z "$WT_BRANCH" ]]; then
      printf 'No local branch to delete for %s\n' "$wt" >&2
      return 0
    fi
    if owner_git -c advice.forceDeleteBranch=false branch -d "$WT_BRANCH" >/dev/null; then
      printf 'Deleted local branch %s\n' "$WT_BRANCH"
    else
      printf 'Left local branch %s. It is not merged into the current tip, or it is still checked out.\n' "$WT_BRANCH" >&2
      return 1
    fi
  fi
  return 0
}

failed=0
i=0
while [[ "$i" -lt "${#paths[@]}" ]]; do
  if ! remove_one "${paths[$i]}"; then
    failed=1
  fi
  i=$((i + 1))
done

exit "$failed"
