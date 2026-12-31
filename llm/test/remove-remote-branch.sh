#!/usr/bin/env bash
# Fixture check for scripts/remove-remote-branch.sh. Uses temp repos and a fake gh.
set -euo pipefail

# Use each temp repo's own .git, not an inherited sandbox worktree GIT_* pointer.
unset GIT_DIR GIT_COMMON_DIR GIT_WORK_TREE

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
  local repo_slug="${1:-podverse/podverse}"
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
  git -C "$REPO" remote add origin "git@github.com:${repo_slug}.git"
  git -C "$REPO" config "url.${REMOTE}.insteadOf" "git@github.com:${repo_slug}.git"
  git -C "$REPO" push -q -u origin develop
  cat >"$BIN/gh" <<'EOF'
#!/usr/bin/env bash
args="$*"
if [[ "${FAKE_GH_FAIL:-0}" == "1" ]]; then
  printf 'gh failed\n' >&2
  exit 1
fi
case "$args" in
  *"rules/branches"*)
    if [[ "${FAKE_GH_RULES_FAIL:-0}" == "1" ]]; then
      printf 'rules failed\n' >&2
      exit 1
    fi
    if [[ "${FAKE_GH_RULES:-default}" == "default" ]]; then
      printf 'deletion\nnon_fast_forward\npull_request\n'
    else
      printf '%s\n' "${FAKE_GH_RULES:-}"
    fi
    ;;
  *"branches?per_page=100"*)
    printf '%s\n' "${FAKE_GH_PROTECTED:-}"
    ;;
  *"pr list"*)
    printf '%s\n' "${FAKE_GH_PRS:-}"
    ;;
  *)
    printf 'unexpected gh call: %s\n' "$args" >&2
    exit 1
    ;;
esac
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
  git -C "$REPO" ls-remote --heads "$REMOTE" "refs/heads/${branch}" | grep -q . ||
    fail "fixture branch ${branch} was not created"
}

add_unmerged_remote_branch() {
  local branch="$1"
  local sha
  sha="$(git -C "$REPO" commit-tree "$(git -C "$REPO" rev-parse 'develop^{tree}')" \
    -p "$(git -C "$REPO" rev-parse develop)" -m "branch commit")"
  git -C "$REPO" push --no-verify -q origin "${sha}:refs/heads/${branch}"
  git -C "$REPO" fetch -q origin
  printf '%s\n' "$sha"
}

remote_exists() {
  local branch="$1"
  [[ -n "$(git -C "$REPO" ls-remote --heads "$REMOTE" "refs/heads/${branch}")" ]]
}

run_script() {
  local protected="$1"
  local repo="$2"
  shift 2
  (
    cd "$REPO"
    PATH="${BIN}:${PATH}" \
      FAKE_GH_PROTECTED="$protected" \
      FAKE_GH_PRS="${FAKE_GH_PRS:-}" \
      FAKE_GH_RULES="${FAKE_GH_RULES:-}" \
      FAKE_GH_RULES_FAIL="${FAKE_GH_RULES_FAIL:-0}" \
      FAKE_GH_FAIL="${FAKE_GH_FAIL:-0}" \
      "$script" --repo "$repo" --remote origin "$@"
  )
}

reset_fake_gh() {
  FAKE_GH_PRS=""
  FAKE_GH_RULES=""
  FAKE_GH_RULES_FAIL=0
  FAKE_GH_FAIL=0
}

# A documented repo whose GitHub protected branches match docs deletes a safe
# branch even when the checkout is on protected develop and a pre-push hook
# refuses every push.
deletes_when_aligned() {
  make_repo
  add_remote_branch feature/safe
  reset_fake_gh
  local protected=$'develop\nmain\nstaging'
  if ! out="$(run_script "$protected" podverse/podverse feature/safe 2>&1)"; then
    fail "aligned repo deletion failed: ${out}"
  fi
  printf '%s\n' "$out" | grep -q 'Deleted remote branch feature/safe' ||
    fail 'deletion was not reported'
  remote_exists feature/safe && fail 'safe remote branch still exists'
  printf '%s\n' 'ok aligned repo deletes safe branch'
}

# Missing protected branches block deletion.
blocks_partial_protection() {
  make_repo
  add_remote_branch feature/blocked
  reset_fake_gh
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
  reset_fake_gh
  if out="$(run_script '' podverse/podverse feature/unprotected 2>&1)"; then
    fail 'empty protected-branch set was accepted'
  fi
  printf '%s\n' "$out" | grep -q 'no protected branches' ||
    fail 'missing protection refusal was not reported'
  remote_exists feature/unprotected || fail 'unprotected branch was deleted'
  printf '%s\n' 'ok no protected branches blocks deletion'
}

# A documented branch missing a required ruleset rule blocks deletion.
blocks_missing_rule() {
  make_repo
  add_remote_branch feature/missing-rule
  reset_fake_gh
  FAKE_GH_RULES=$'deletion\nnon_fast_forward'
  local protected=$'develop\nmain\nstaging'
  if out="$(run_script "$protected" podverse/podverse feature/missing-rule 2>&1)"; then
    fail 'missing pull_request rule was accepted'
  fi
  printf '%s\n' "$out" | grep -q 'missing the pull_request rule' ||
    fail 'missing rule refusal was not reported'
  remote_exists feature/missing-rule || fail 'branch was deleted without rules'
  printf '%s\n' 'ok missing protected-branch rule blocks deletion'
  reset_fake_gh
}

# A repo absent from the Protected repos table blocks deletion.
blocks_undocumented_repo() {
  make_repo podverse/undocumented-repo
  add_remote_branch feature/undocumented
  reset_fake_gh
  if out="$(run_script 'main' podverse/undocumented-repo feature/undocumented 2>&1)"; then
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
  reset_fake_gh
  FAKE_GH_FAIL=1
  local protected=$'develop\nmain\nstaging'
  if out="$(run_script "$protected" podverse/podverse feature/ghfail 2>&1)"; then
    fail 'gh failure was accepted'
  fi
  printf '%s\n' "$out" | grep -q 'could not read GitHub protected branches' ||
    fail 'gh failure refusal was not reported'
  remote_exists feature/ghfail || fail 'branch was deleted after gh failure'
  printf '%s\n' 'ok gh failure blocks deletion'
  reset_fake_gh
}

# A remote URL for another repo blocks deletion.
blocks_wrong_remote_url() {
  make_repo
  add_remote_branch feature/wrong-url
  reset_fake_gh
  git -C "$REPO" config remote.origin.url git@github.com:podverse/other-repo.git
  local protected=$'develop\nmain\nstaging'
  if out="$(run_script "$protected" podverse/podverse feature/wrong-url 2>&1)"; then
    fail 'wrong remote URL was accepted'
  fi
  printf '%s\n' "$out" | grep -q 'does not point to podverse/podverse' ||
    fail 'wrong remote URL refusal was not reported'
  remote_exists feature/wrong-url || fail 'branch was deleted from wrong remote'
  printf '%s\n' 'ok wrong remote URL blocks deletion'
}

# A keeper/protected branch is refused even when the repo check passes.
blocks_keeper_branch() {
  make_repo
  add_remote_branch main
  reset_fake_gh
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
  reset_fake_gh
  local protected=$'develop\nmain\nstaging'
  if out="$(run_script "$protected" podverse/podverse feature/local 2>&1)"; then
    fail 'remote branch with local branch was accepted'
  fi
  printf '%s\n' "$out" | grep -q 'local branch feature/local still exists' ||
    fail 'local branch refusal was not reported'
  remote_exists feature/local || fail 'remote branch with local branch was deleted'
  printf '%s\n' 'ok retained local branch blocks deletion'
}

# An unmerged branch with no pull request stays.
blocks_unmerged_branch() {
  make_repo
  add_unmerged_remote_branch feature/unmerged >/dev/null
  reset_fake_gh
  local protected=$'develop\nmain\nstaging'
  if out="$(run_script "$protected" podverse/podverse feature/unmerged 2>&1)"; then
    fail 'unmerged branch was accepted'
  fi
  printf '%s\n' "$out" | grep -q 'is not on origin/develop' ||
    fail 'unmerged branch refusal was not reported'
  remote_exists feature/unmerged || fail 'unmerged remote branch was deleted'
  printf '%s\n' 'ok unmerged branch blocks deletion'
}

# An open pull request blocks deletion even when the tip is on the trunk.
blocks_open_pr() {
  make_repo
  add_remote_branch feature/open
  reset_fake_gh
  local sha
  sha="$(git -C "$REPO" rev-parse refs/remotes/origin/feature/open)"
  FAKE_GH_PRS=$'OPEN\t'"$sha"$'\t3\thttps://github.com/podverse/podverse/pull/3\tdevelop'
  local protected=$'develop\nmain\nstaging'
  if out="$(run_script "$protected" podverse/podverse feature/open 2>&1)"; then
    fail 'open pull request branch was accepted'
  fi
  printf '%s\n' "$out" | grep -q 'open pull request #3' ||
    fail 'open pull request refusal was not reported'
  remote_exists feature/open || fail 'branch with open PR was deleted'
  printf '%s\n' 'ok open pull request blocks deletion'
  reset_fake_gh
}

# A merged pull request into a different base does not count.
blocks_wrong_base_merged_pr() {
  make_repo
  local sha
  sha="$(add_unmerged_remote_branch feature/wrong-base)"
  reset_fake_gh
  FAKE_GH_PRS=$'MERGED\t'"$sha"$'\t4\thttps://github.com/podverse/podverse/pull/4\tstaging'
  local protected=$'develop\nmain\nstaging'
  if out="$(run_script "$protected" podverse/podverse feature/wrong-base 2>&1)"; then
    fail 'merged PR into another base was accepted'
  fi
  printf '%s\n' "$out" | grep -q 'is not on origin/develop' ||
    fail 'wrong base refusal was not reported'
  remote_exists feature/wrong-base || fail 'branch with wrong-base PR was deleted'
  printf '%s\n' 'ok wrong-base merged PR blocks deletion'
  reset_fake_gh
}

# A merged pull request whose head matches the remote tip deletes the branch.
deletes_merged_squash_branch() {
  make_repo
  local sha
  sha="$(add_unmerged_remote_branch feature/squashed)"
  reset_fake_gh
  FAKE_GH_PRS=$'MERGED\t'"$sha"$'\t5\thttps://github.com/podverse/podverse/pull/5\tdevelop'
  local protected=$'develop\nmain\nstaging'
  if ! out="$(run_script "$protected" podverse/podverse feature/squashed 2>&1)"; then
    fail "merged PR branch deletion failed: ${out}"
  fi
  printf '%s\n' "$out" | grep -q 'Deleted remote branch feature/squashed' ||
    fail 'merged PR deletion was not reported'
  remote_exists feature/squashed && fail 'merged PR remote branch still exists'
  printf '%s\n' 'ok merged squash branch is deleted'
  reset_fake_gh
}

deletes_when_aligned
blocks_partial_protection
blocks_no_protection
blocks_missing_rule
blocks_undocumented_repo
blocks_gh_failure
blocks_wrong_remote_url
blocks_keeper_branch
blocks_local_branch
blocks_unmerged_branch
blocks_open_pr
blocks_wrong_base_merged_pr
deletes_merged_squash_branch
printf '%s\n' 'remove-remote-branch.sh ok'
