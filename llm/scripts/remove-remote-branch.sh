#!/usr/bin/env bash
# Delete remote branches only after the repository's protected branches match
# docs/BRANCH-PROTECTION.md.
#
# The Protected repos table in docs/BRANCH-PROTECTION.md is the required set.
# A repository outside that table, including one under Private repos on GitHub
# Free, does not qualify. GitHub's actual protected branch set must be
# non-empty and exactly equal the required set. When the check fails, no
# branch in that repository is deleted.
#
# The script uses `git push --no-verify` because the local pre-push hook
# refuses any push while the primary checkout is on a protected branch. Remote
# rulesets remain the server-side backstop, and this script already refuses a
# protected branch.
#
# Usage:
#   remove-remote-branch.sh --repo <owner>/<repo> --remote <remote> <branch>...
#
# Exit status is 1 when the protected-branch check fails, the remote tip moved
# after fetch, a branch is protected or still has a local branch or worktree,
# or any deletion fails.

set -euo pipefail

repo=""
remote=""
branches=()

usage() {
  cat <<'EOF'
Usage: remove-remote-branch.sh --repo <owner>/<repo> --remote <remote> <branch>...

Delete remote branches from a repository whose GitHub protected branches are
non-empty and exactly match the Protected repos table in
docs/BRANCH-PROTECTION.md.

Options:
  --repo <owner>/<repo>  Repository row to verify in docs/BRANCH-PROTECTION.md
  --remote <remote>      Git remote to delete from
  -h, --help             Show this help
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --repo)
      [[ $# -ge 2 ]] || {
        usage >&2
        exit 2
      }
      repo="$2"
      shift 2
      ;;
    --repo=*)
      repo="${1#--repo=}"
      shift
      ;;
    --remote)
      [[ $# -ge 2 ]] || {
        usage >&2
        exit 2
      }
      remote="$2"
      shift 2
      ;;
    --remote=*)
      remote="${1#--remote=}"
      shift
      ;;
    -h | --help)
      usage
      exit 0
      ;;
    --)
      shift
      while [[ $# -gt 0 ]]; do
        branches+=("$1")
        shift
      done
      ;;
    -*)
      printf 'Unknown option: %s\n' "$1" >&2
      usage >&2
      exit 2
      ;;
    *)
      branches+=("$1")
      shift
      ;;
  esac
done

if ! git rev-parse --git-dir >/dev/null 2>&1; then
  printf 'Not inside a git checkout.\n' >&2
  exit 1
fi

if [[ -z "$repo" || "${repo%%/*}" == "$repo" || -z "${repo#*/}" || "${repo#*/}" == */* ]]; then
  printf 'Pass --repo <owner>/<repo>.\n' >&2
  usage >&2
  exit 2
fi

if [[ -z "$remote" ]]; then
  printf 'Pass --remote <remote>.\n' >&2
  usage >&2
  exit 2
fi

if [[ "${#branches[@]}" -eq 0 ]]; then
  printf 'Pass at least one branch to delete.\n' >&2
  usage >&2
  exit 2
fi

if ! git remote get-url "$remote" >/dev/null 2>&1; then
  printf 'Remote %s does not exist.\n' "$remote" >&2
  exit 1
fi

script_dir="$(cd -P "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
docs="${script_dir}/../../docs/BRANCH-PROTECTION.md"
if [[ ! -f "$docs" ]]; then
  printf 'Protected branch documentation is missing: %s\n' "$docs" >&2
  exit 1
fi

protected_row="$(awk -v repo="$repo" '
  /^## / {
    in_protected = ($0 ~ /^## Protected repos[[:space:]]*$/)
  }
  in_protected && /^\|/ {
    count = split($0, cells, "|")
    if (count >= 4) {
      cell = cells[2]
      gsub(/^[[:space:]]+|[[:space:]]+$/, "", cell)
      if (cell == "`" repo "`") {
        print $0
        exit
      }
    }
  }
' "$docs")"

if [[ -z "$protected_row" ]]; then
  printf 'Refusing remote branch deletion for %s: no Protected repos row in %s.\n' \
    "$repo" "$docs" >&2
  exit 1
fi

# Backticks are literal Markdown code delimiters here.
# shellcheck disable=SC2016
documented="$(printf '%s\n' "$protected_row" | awk -F'|' '{print $3}' | {
  grep -o '`[^`]*`' || true
} | tr -d '`' | sed '/^[[:space:]]*$/d' | sort -u)"

if [[ -z "$documented" ]]; then
  printf 'Refusing remote branch deletion for %s: the docs row has no protected branches.\n' \
    "$repo" >&2
  exit 1
fi

err_file="$(mktemp)"
trap 'rm -f "$err_file"' EXIT

if ! actual_raw="$(gh api "repos/${repo}/branches?per_page=100" --paginate \
  --jq '.[] | select(.protected) | .name' 2>"$err_file")"; then
  printf 'Refusing remote branch deletion for %s: could not read GitHub protected branches: %s\n' \
    "$repo" "$(cat "$err_file")" >&2
  exit 1
fi

actual="$(printf '%s\n' "$actual_raw" | sed '/^[[:space:]]*$/d' | sort -u)"

if [[ -z "$actual" ]]; then
  printf 'Refusing remote branch deletion for %s: GitHub reports no protected branches.\n' \
    "$repo" >&2
  exit 1
fi

if [[ "$actual" != "$documented" ]]; then
  listed_actual="$(printf '%s' "$actual" | tr '\n' ' ' | sed 's/[[:space:]]*$//')"
  listed_documented="$(printf '%s' "$documented" | tr '\n' ' ' | sed 's/[[:space:]]*$//')"
  printf 'Refusing remote branch deletion for %s: GitHub protected branches (%s) do not align with docs/BRANCH-PROTECTION.md (%s).\n' \
    "$repo" "$listed_actual" "$listed_documented" >&2
  exit 1
fi

failed=0
for branch in "${branches[@]}"; do
  [[ -n "$branch" ]] || continue
  case "$branch" in
    main | master | develop | staging | production | trunk | gh-pages)
      printf 'Refusing to delete keeper branch %s on %s.\n' "$branch" "$remote" >&2
      failed=1
      continue
      ;;
  esac
  if printf '%s\n' "$actual" | grep -Fxq -- "$branch"; then
    printf 'Refusing to delete protected branch %s on %s.\n' "$branch" "$remote" >&2
    failed=1
    continue
  fi
  if git worktree list --porcelain | grep -Fxq "branch refs/heads/$branch"; then
    printf 'Refusing to delete remote branch %s: a worktree has it checked out.\n' "$branch" >&2
    failed=1
    continue
  fi
  if git show-ref --verify --quiet "refs/heads/$branch"; then
    printf 'Refusing to delete remote branch %s: local branch %s still exists.\n' \
      "$branch" "$branch" >&2
    failed=1
    continue
  fi

  remote_line="$(git ls-remote --heads "$remote" "refs/heads/$branch")"
  if [[ -z "$remote_line" ]]; then
    printf 'Remote branch %s is not on %s.\n' "$branch" "$remote" >&2
    failed=1
    continue
  fi
  IFS=$'\t' read -r remote_sha remote_ref <<< "$remote_line"
  if [[ "$remote_ref" != "refs/heads/$branch" ]]; then
    printf 'Remote branch %s is not on %s.\n' "$branch" "$remote" >&2
    failed=1
    continue
  fi
  tracked_sha="$(git rev-parse --verify --quiet "refs/remotes/${remote}/${branch}" || true)"
  if [[ -z "$tracked_sha" || "$tracked_sha" != "$remote_sha" ]]; then
    printf 'Refusing to delete remote branch %s: remote tip %s does not match the fetched ref; fetch %s first.\n' \
      "$branch" "$remote_sha" "$remote" >&2
    failed=1
    continue
  fi

  if ! git push --no-verify "$remote" --delete "$branch"; then
    printf 'Failed to delete remote branch %s on %s.\n' "$branch" "$remote" >&2
    failed=1
    continue
  fi
  printf 'Deleted remote branch %s on %s\n' "$branch" "$remote"
done

exit "$failed"
