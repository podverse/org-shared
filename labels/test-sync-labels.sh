#!/usr/bin/env bash
# Regression tests for labels/sync-labels.sh auth paths and archived-repo skipping. Uses temporary stubs only.
set -euo pipefail

here="$(cd -P "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source_dir="$(cd -P "${here}/.." && pwd)"
temps=()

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

make_fixture() {
  local include_helper="${1:-1}"
  local temp
  temp="$(new_temp)"
  mkdir -p "$temp/repo/labels" "$temp/repo/llm/scripts" "$temp/bin"
  cp "${source_dir}/labels/sync-labels.sh" "$temp/repo/labels/sync-labels.sh"
  chmod +x "$temp/repo/labels/sync-labels.sh"
  cat >"$temp/repo/labels/labels.json" <<'JSON'
{"profiles":{"core":[{"name":"bug","color":"990000","description":"Something is broken"},{"name":"task","color":"7f8c8d","description":"Task"}]}}
JSON
  cat >"$temp/repo/labels/repos.json" <<'JSON'
[
  {"repo":"owner/one","profiles":["core"]},
  {"repo":"owner/two","profiles":["core"]}
]
JSON
  cat >"$temp/bin/gh" <<'SH'
#!/usr/bin/env bash
set -euo pipefail
printf '%s|token=%s\n' "$*" "${GH_TOKEN:+yes}" >>"$FAKE_GH_LOG"
if [[ "${1:-}" == "auth" && "${2:-}" == "status" ]]; then
  if [[ "${FAKE_DIRECT_AUTH:-0}" == "1" || "${GH_TOKEN:-}" == "ghs_helper_test_token" ]]; then
    exit 0
  fi
  exit 1
fi
if [[ "${1:-}" == "api" && "${2:-}" == repos/* ]]; then
  repo="${2#repos/}"
  if [[ -n "${FAKE_API_FAIL_REPO:-}" && "$repo" == "$FAKE_API_FAIL_REPO" ]]; then
    echo "HTTP 500: repo lookup failed" >&2
    exit 1
  fi
  if [[ -n "${FAKE_ARCHIVED_REPO:-}" && "$repo" == "$FAKE_ARCHIVED_REPO" ]]; then
    printf 'true\n'
  else
    printf 'false\n'
  fi
  exit 0
fi
if [[ "${1:-}" == "label" && "${2:-}" == "list" ]]; then
  printf '[]\n'
  exit 0
fi
if [[ "${1:-}" == "label" && "${2:-}" == "create" ]]; then
  exit 0
fi
exit 1
SH
  chmod +x "$temp/bin/gh"
  if [[ "$include_helper" == "1" ]]; then
    cat >"$temp/repo/llm/scripts/github-app-command.py" <<'PY'
#!/usr/bin/env python3
import json
import os
import subprocess
import sys

log_path = os.environ["FAKE_HELPER_LOG"]
with open(log_path, "a", encoding="utf-8") as handle:
    handle.write(json.dumps({
        "argv": sys.argv[1:],
        "sentinel": os.environ.get("ORG_SHARED_LABELS_HELPER_ACTIVE", ""),
        "has_gh_token": "GH_TOKEN" in os.environ,
    }) + "\n")

if os.environ.get("FAKE_HELPER_FAIL_RC"):
    sys.stderr.write(
        "github-app-command: OpenBao credential is unavailable; log in with your workstation user\n"
    )
    sys.exit(int(os.environ["FAKE_HELPER_FAIL_RC"]))

separator = sys.argv.index("--")
command = sys.argv[separator + 1:]
env = dict(os.environ)
env["GH_TOKEN"] = "ghs_helper_test_token"
sys.exit(subprocess.call(command, env=env))
PY
  fi
  printf '%s\n' "$temp"
}

run_script() {
  local temp="$1"
  shift
  local env_args=()
  while [[ $# -gt 0 && "$1" == *=* ]]; do
    env_args+=("$1")
    shift
  done
  env -u GH_TOKEN -u GITHUB_TOKEN -u ORG_SHARED_LABELS_HELPER_ACTIVE \
    PATH="${temp}/bin:${PATH}" \
    FAKE_GH_LOG="${temp}/gh.log" \
    FAKE_HELPER_LOG="${temp}/helper.log" \
    "${env_args[@]}" \
    "$temp/repo/labels/sync-labels.sh" --repo owner/one "$@" >"${temp}/stdout" 2>"${temp}/stderr"
}

helper_calls() {
  local log="$1"
  [[ -f "$log" ]] || { printf '0\n'; return; }
  wc -l <"$log" | tr -d ' '
}

assert_actionable_failure() {
  local stderr_file="$1"
  grep -q "org-sandbox" "$stderr_file" || fail "missing org-sandbox guidance"
  grep -q "AGENT_GITHUB_APP_PATH" "$stderr_file" || fail "missing AGENT_GITHUB_APP_PATH guidance"
  grep -q "workstation-<handle>" "$stderr_file" || fail "missing workstation OpenBao user guidance"
  grep -q "gh auth login" "$stderr_file" || fail "missing explicit gh auth login prohibition"
  if grep -qE "Run: gh auth login|run: gh auth login" "$stderr_file"; then
    fail "still recommends gh auth login"
  fi
}

# Direct gh auth succeeds: no helper is called.
temp="$(make_fixture)"
run_script "$temp" FAKE_DIRECT_AUTH=1
[[ "$(helper_calls "${temp}/helper.log")" == "0" ]] || fail "direct auth called the helper"
grep -q "Dry run" "${temp}/stdout" || fail "direct auth did not print dry-run output"
grep -q "label list --repo owner/one" "${temp}/gh.log" || fail "direct auth did not list labels with gh"
printf '%s\n' "ok direct gh auth"

# Fallback selects only --repo, passes --apply, sets sentinel, and hides the token.
temp="$(make_fixture)"
run_script "$temp" --apply
[[ "$(helper_calls "${temp}/helper.log")" == "1" ]] || fail "fallback did not call helper once for --repo"
grep -q '"--apply"' "${temp}/helper.log" || fail "--apply not forwarded to child"
grep -q '"--repo", "owner/one"' "${temp}/helper.log" || fail "--repo not forwarded to child"
grep -q '"sentinel": "1"' "${temp}/helper.log" || fail "helper sentinel was not set"
grep -q 'auth status|token=yes' "${temp}/gh.log" || fail "helper did not provide GH_TOKEN to gh"
grep -q "Created:" "${temp}/stdout" || fail "--apply output was not preserved"
grep -q "label create bug --repo owner/one" "${temp}/gh.log" || fail "--apply did not create labels through gh"
if grep -q "owner/two" "${temp}/gh.log"; then
  fail "--repo applied to an unselected repo"
fi
if grep -R "ghs_helper_test_token" "${temp}/stdout" "${temp}/stderr" "${temp}/gh.log" >/dev/null; then
  fail "token was printed"
fi
printf '%s\n' "ok helper fallback with --apply and --repo"

# Fallback without --repo runs each selected repo through the helper separately.
temp="$(make_fixture)"
set +e
env -u GH_TOKEN -u GITHUB_TOKEN -u ORG_SHARED_LABELS_HELPER_ACTIVE \
  PATH="${temp}/bin:${PATH}" \
  FAKE_GH_LOG="${temp}/gh.log" \
  FAKE_HELPER_LOG="${temp}/helper.log" \
  "$temp/repo/labels/sync-labels.sh" >"${temp}/stdout" 2>"${temp}/stderr"
rc=$?
set -e
[[ "$rc" -eq 0 ]] || fail "multi-repo fallback failed with exit ${rc}"
[[ "$(helper_calls "${temp}/helper.log")" == "2" ]] || fail "fallback did not call helper per repo"
grep -q '"--repo", "owner/one"' "${temp}/helper.log" || fail "first repo missing from helper calls"
grep -q '"--repo", "owner/two"' "${temp}/helper.log" || fail "second repo missing from helper calls"
grep -q "api repos/owner/one --jq .archived" "${temp}/gh.log" || fail "helper path did not check repo archive state"
printf '%s\n' "ok helper fallback per repo"

# Helper errors keep their exit code and print actionable guidance.
temp="$(make_fixture)"
set +e
run_script "$temp" FAKE_HELPER_FAIL_RC=2
rc=$?
set -e
[[ "$rc" -eq 2 ]] || fail "helper exit code was not preserved (got ${rc})"
assert_actionable_failure "${temp}/stderr"
printf '%s\n' "ok helper failure exit code and guidance"

# Missing helper fails with actionable guidance, not gh auth login.
temp="$(make_fixture 0)"
set +e
run_script "$temp"
rc=$?
set -e
[[ "$rc" -eq 1 ]] || fail "missing helper should exit 1 (got ${rc})"
assert_actionable_failure "${temp}/stderr"
printf '%s\n' "ok missing helper guidance"

# Sentinel prevents recursive helper invocation when auth still fails.
temp="$(make_fixture)"
set +e
run_script "$temp" ORG_SHARED_LABELS_HELPER_ACTIVE=1
rc=$?
set -e
[[ "$rc" -eq 1 ]] || fail "sentinel recursion guard should exit 1 (got ${rc})"
[[ "$(helper_calls "${temp}/helper.log")" == "0" ]] || fail "sentinel guard still called helper"
grep -q "did not provide working gh authentication" "${temp}/stderr" || fail "sentinel guard message missing"
assert_actionable_failure "${temp}/stderr"
printf '%s\n' "ok helper recursion guard"

# Archived repos are skipped and the remaining repos are still synced.
temp="$(make_fixture)"
set +e
env -u GH_TOKEN -u GITHUB_TOKEN -u ORG_SHARED_LABELS_HELPER_ACTIVE \
  PATH="${temp}/bin:${PATH}" \
  FAKE_GH_LOG="${temp}/gh.log" \
  FAKE_HELPER_LOG="${temp}/helper.log" \
  FAKE_DIRECT_AUTH=1 \
  FAKE_ARCHIVED_REPO=owner/one \
  "$temp/repo/labels/sync-labels.sh" >"${temp}/stdout" 2>"${temp}/stderr"
rc=$?
set -e
[[ "$rc" -eq 0 ]] || fail "archived skip should succeed (got ${rc})"
grep -q "Skipping owner/one: repository is archived" "${temp}/stderr" || fail "archived skip warning missing"
grep -q "label list --repo owner/two" "${temp}/gh.log" || fail "active repo was not synced after archived skip"
if grep -q "label list --repo owner/one" "${temp}/gh.log"; then
  fail "archived repo labels were listed"
fi
printf '%s\n' "ok archived repo skipped"

# A non-archived repo lookup failure still fails clearly.
temp="$(make_fixture)"
set +e
run_script "$temp" FAKE_DIRECT_AUTH=1 FAKE_API_FAIL_REPO=owner/one
rc=$?
set -e
[[ "$rc" -eq 1 ]] || fail "api failure should exit 1 (got ${rc})"
grep -q "Failed to check whether owner/one is archived" "${temp}/stderr" || fail "api failure message missing"
grep -q "HTTP 500: repo lookup failed" "${temp}/stderr" || fail "api failure detail missing"
printf '%s\n' "ok archived lookup failure"

printf '%s\n' "All sync-labels auth tests passed."
