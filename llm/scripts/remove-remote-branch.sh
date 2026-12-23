#!/usr/bin/env bash
# Delete remote branches only after the repository's protected branches match
# docs/BRANCH-PROTECTION.md and each branch is safe to remove.
#
# The Protected repos table in docs/BRANCH-PROTECTION.md is the required set.
# A repository outside that table, including one under Private repos on GitHub
# Free, does not qualify. GitHub's actual protected branch set must be
# non-empty and exactly equal the required set, and each documented branch must
# carry the deletion, non_fast_forward, and pull_request rules. When the check
# fails, no branch in that repository is deleted.
#
# The script verifies the remote URL belongs to --repo, fetches origin and
# upstream (when present), resolves the trunk itself, and removes a branch only
# when its fetched tip is an ancestor of the trunk or matches a merged pull
# request into the trunk. It also refuses keepers, protected branches, branches
# checked out in a worktree, branches with a retained local branch, and remote
# tips that moved after fetch. Deletion uses --force-with-lease on the fetched
# tip so a concurrent remote update cannot be deleted.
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
# any branch is not on the trunk, or any deletion fails.

set -euo pipefail

repo=""
remote=""
branches=()

usage() {
  cat <<'EOF'
Usage: remove-remote-branch.sh --repo <owner>/<repo> --remote <remote> <branch>...

Delete remote branches from a repository whose GitHub protected branches are
non-empty, carry deletion, non_fast_forward, and pull_request rules, and
exactly match the Protected repos table in docs/BRANCH-PROTECTION.md.

Each branch must already be on the trunk (after fetch) or match a merged pull
request into the trunk, with no open pull request.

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

refuse() {
  printf 'Refusing remote branch deletion: %s\n' "$1" >&2
  exit 1
}

lower() {
  printf '%s' "$1" | tr '[:upper:]' '[:lower:]'
}

remote_url_repo() {
  local url="$1" path
  case "$url" in
    git@github.com:*) path="${url#git@github.com:}" ;;
    ssh://git@github.com/*) path="${url#ssh://git@github.com/}" ;;
    https://github.com/*) path="${url#https://github.com/}" ;;
    *) return 1 ;;
  esac
  path="${path%.git}"
  if [[ "$path" == */* && "${path%%/*}" != "" && "${path#*/}" != "" && "${path#*/}" != */* ]]; then
    printf '%s\n' "$path"
    return 0
  fi
  return 1
}

same_repo() {
  [[ "$(lower "$1")" == "$(lower "$2")" ]]
}

check_remote_url() {
  local raw_url="$1" url_repo
  url_repo="$(remote_url_repo "$raw_url" || true)"
  if [[ -z "$url_repo" ]] || ! same_repo "$url_repo" "$repo"; then
    refuse "remote ${remote} URL ${raw_url} does not point to ${repo}."
  fi
}

raw_url="$(git config --get "remote.${remote}.url" 2>/dev/null || true)"
if [[ -z "$raw_url" ]]; then
  refuse "remote ${remote} has no configured URL."
fi
check_remote_url "$raw_url"

push_urls="$(git config --get-all "remote.${remote}.pushurl" 2>/dev/null || true)"
if [[ -n "$push_urls" ]]; then
  while IFS= read -r push_url; do
    [[ -n "$push_url" ]] || continue
    check_remote_url "$push_url"
  done <<< "$push_urls"
fi

script_dir="$(cd -P "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
docs="${script_dir}/../../docs/BRANCH-PROTECTION.md"
if [[ ! -f "$docs" ]]; then
  refuse "protected branch documentation is missing: ${docs}"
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
  refuse "${repo} has no Protected repos row in ${docs}."
fi

# Backticks are literal Markdown code delimiters here.
# shellcheck disable=SC2016
documented="$(printf '%s\n' "$protected_row" | awk -F'|' '{print $3}' | {
  grep -o '`[^`]*`' || true
} | tr -d '`' | sed '/^[[:space:]]*$/d' | sort -u)"

if [[ -z "$documented" ]]; then
  refuse "the docs row for ${repo} has no protected branches."
fi

err_file="$(mktemp)"
trap 'rm -f "$err_file"' EXIT

if ! actual_raw="$(gh api "repos/${repo}/branches?per_page=100" --paginate \
  --jq '.[] | select(.protected) | .name' 2>"$err_file")"; then
  refuse "could not read GitHub protected branches for ${repo}: $(cat "$err_file")"
fi

actual="$(printf '%s\n' "$actual_raw" | sed '/^[[:space:]]*$/d' | sort -u)"

if [[ -z "$actual" ]]; then
  refuse "${repo} has no protected branches on GitHub."
fi

if [[ "$actual" != "$documented" ]]; then
  listed_actual="$(printf '%s' "$actual" | tr '\n' ' ' | sed 's/[[:space:]]*$//')"
  listed_documented="$(printf '%s' "$documented" | tr '\n' ' ' | sed 's/[[:space:]]*$//')"
  refuse "GitHub protected branches for ${repo} (${listed_actual}) do not align with docs/BRANCH-PROTECTION.md (${listed_documented})."
fi

while IFS= read -r protected_branch; do
  [[ -n "$protected_branch" ]] || continue
  encoded_branch="${protected_branch//\//%2F}"
  if ! rule_types="$(gh api "repos/${repo}/rules/branches/${encoded_branch}" \
    --jq '.[] | .type' 2>"$err_file")"; then
    refuse "could not read rules for protected branch ${protected_branch} in ${repo}: $(cat "$err_file")"
  fi
  for required_rule in deletion non_fast_forward pull_request; do
    if ! printf '%s\n' "$rule_types" | grep -Fxq "$required_rule"; then
      refuse "protected branch ${protected_branch} in ${repo} is missing the ${required_rule} rule."
    fi
  done
done <<< "$documented"

if ! git fetch origin >/dev/null 2>"$err_file"; then
  refuse "git fetch origin failed: $(cat "$err_file")"
fi

if git remote get-url upstream >/dev/null 2>&1; then
  if ! git fetch upstream >/dev/null 2>"$err_file"; then
    refuse "git fetch upstream failed: $(cat "$err_file")"
  fi
  trunk_remote=upstream
else
  trunk_remote=origin
fi

trunk_raw_url="$(git config --get "remote.${trunk_remote}.url" 2>/dev/null || true)"
trunk_repo="$(remote_url_repo "$trunk_raw_url" || true)"
if [[ -z "$trunk_repo" ]]; then
  refuse "trunk remote ${trunk_remote} has no usable GitHub URL."
fi

if git show-ref --verify --quiet "refs/remotes/${trunk_remote}/develop"; then
  trunk_branch=develop
elif git show-ref --verify --quiet "refs/remotes/${trunk_remote}/main"; then
  trunk_branch=main
else
  refuse "${trunk_remote} has neither develop nor main as the trunk branch."
fi
trunk_ref="refs/remotes/${trunk_remote}/${trunk_branch}"

collect_prs() {
  local pr_repo="$1" branch="$2" out
  if ! out="$(gh pr list --repo "$pr_repo" --head "$branch" --state all --limit 100 \
    --json state,headRefOid,number,url,baseRefName \
    --jq '.[] | [.state, .headRefOid, (.number|tostring), .url, .baseRefName] | @tsv' \
    2>"$err_file")"; then
    return 1
  fi
  if [[ -n "$out" ]]; then
    printf '%s\n' "$out" | awk -v r="$pr_repo" 'BEGIN{OFS="\t"}{print r,$0}'
  fi
}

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

  if ! trunk_prs="$(collect_prs "$trunk_repo" "$branch")"; then
    printf 'Refusing to delete remote branch %s: gh pr list failed for %s: %s\n' \
      "$branch" "$trunk_repo" "$(cat "$err_file")" >&2
    failed=1
    continue
  fi
  pr_data="$trunk_prs"
  if ! same_repo "$repo" "$trunk_repo"; then
    if ! target_prs="$(collect_prs "$repo" "$branch")"; then
      printf 'Refusing to delete remote branch %s: gh pr list failed for %s: %s\n' \
        "$branch" "$repo" "$(cat "$err_file")" >&2
      failed=1
      continue
    fi
    if [[ -n "$target_prs" ]]; then
      if [[ -n "$pr_data" ]]; then
        pr_data+=$'\n'"$target_prs"
      else
        pr_data="$target_prs"
      fi
    fi
  fi

  open_prs=""
  merged_ok=0
  while IFS=$'\t' read -r pr_source state head_sha number url base; do
    [[ -n "${state:-}" ]] || continue
    if [[ "$state" == "OPEN" ]]; then
      open_prs+="${open_prs:+; }#${number} ${url}"
      continue
    fi
    [[ "$state" == "MERGED" ]] || continue
    if ! same_repo "$pr_source" "$trunk_repo"; then
      continue
    fi
    if [[ "$base" != "$trunk_branch" ]]; then
      continue
    fi
    if [[ "$remote_sha" == "$head_sha" ]]; then
      merged_ok=1
    elif git merge-base --is-ancestor "$remote_sha" "$head_sha" 2>/dev/null; then
      merged_ok=1
    fi
  done <<< "$pr_data"

  if [[ -n "$open_prs" ]]; then
    printf 'Refusing to delete remote branch %s: open pull request %s.\n' \
      "$branch" "$open_prs" >&2
    failed=1
    continue
  fi

  if ! git merge-base --is-ancestor "$remote_sha" "$trunk_ref" 2>/dev/null &&
    [[ "$merged_ok" -ne 1 ]]; then
    printf 'Refusing to delete remote branch %s: tip %s is not on %s/%s and has no merged pull request into it.\n' \
      "$branch" "$remote_sha" "$trunk_remote" "$trunk_branch" >&2
    failed=1
    continue
  fi

  if ! git push --no-verify \
    --force-with-lease="refs/heads/${branch}:${remote_sha}" \
    "$remote" --delete "$branch"; then
    printf 'Failed to delete remote branch %s on %s.\n' "$branch" "$remote" >&2
    failed=1
    continue
  fi
  printf 'Deleted remote branch %s on %s\n' "$branch" "$remote"
done

exit "$failed"
