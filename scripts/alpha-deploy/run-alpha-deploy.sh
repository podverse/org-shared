#!/usr/bin/env bash
# Operator-only host wrapper for the deterministic alpha deploy engine.
# Agents are hard-denied from running this script by the Cursor hook and OpenCode permissions.
# Runbook: docs/ALPHA-DEPLOY.md
set -euo pipefail

# Never let git/gh child processes wait for an interactive credential prompt.
export GIT_TERMINAL_PROMPT=0
export GH_PROMPT_DISABLED=1

if [[ "${BASH_SOURCE[0]}" == "${0}" ]]; then
  SCRIPT_PATH="${BASH_SOURCE[0]}"
else
  SCRIPT_PATH="${BASH_SOURCE[0]}"
fi
SCRIPT_DIR="${SCRIPT_PATH%/*}"
if [[ "${SCRIPT_DIR}" == "${SCRIPT_PATH}" ]]; then
  SCRIPT_DIR="."
fi
SCRIPT_DIR="$(cd -P "${SCRIPT_DIR}" && pwd)"
ORG_SHARED_ROOT="$(cd -P "${SCRIPT_DIR}/../.." && pwd)"

CONTAINER_MARKERS=(/.dockerenv /run/.containerenv /.containerenv)
REPOS_ROOT="${REPOS_ROOT:-}"

REQUIRED_COMMANDS=(python3 git jq kubectl bao openssl curl node npm)
OP_BAO_PATH="secret/infra/github/alpha-deploy"
OP_BAO_KEYS=(app_id github_app_pem)
REPOSITORY_SPECS=(
  "podverse=podverse/podverse"
  "metaboost=podverse/metaboost"
  "k.podcastdj.com=podverse/k.podcastdj.com"
  "metaboost.cc=podverse/metaboost.cc"
)
ALPHA_NAMESPACES=(podverse-alpha metaboost-alpha)

usage() {
  printf '%s\n' \
    'Usage:' \
    '  scripts/alpha-deploy/run-alpha-deploy.sh preflight [--product podverse|metaboost]... [--json]' \
    '  scripts/alpha-deploy/run-alpha-deploy.sh prepare-notes --product podverse|metaboost' \
    '  scripts/alpha-deploy/run-alpha-deploy.sh stitch-notes --product podverse|metaboost [--worktree PATH] [--dry-run]' \
    '  scripts/alpha-deploy/run-alpha-deploy.sh ship [--product ...] [--notes-worktree product=path]... [--dry-run]' \
    '  scripts/alpha-deploy/run-alpha-deploy.sh --help' \
    '' \
    'Operator-only host wrapper. It refuses to run inside org-sandbox/containers, checks host' \
    'prerequisites, then hands off to scripts/alpha-deploy/cli.py with arguments preserved.' \
    'See docs/ALPHA-DEPLOY.md. Never prints secret values.'
}

is_inside_container() {
  if [[ -n "${ORG_SANDBOX_CONTAINER:-}" ]]; then
    return 0
  fi
  if [[ -n "${container:-}" || -n "${KUBERNETES_SERVICE_HOST:-}" ]]; then
    return 0
  fi
  local marker
  for marker in "${CONTAINER_MARKERS[@]}"; do
    if [[ -e "${marker}" ]]; then
      return 0
    fi
  done
  if [[ -r /proc/1/cgroup ]]; then
    local line
    while IFS= read -r line; do
      case "${line}" in
        *docker*|*containerd*|*kubepods*|*lxc*|*podman*) return 0 ;;
      esac
    done < /proc/1/cgroup
  fi
  return 1
}

compute_repos_root() {
  local common primary
  if command -v git >/dev/null 2>&1; then
    common="$(git -C "${ORG_SHARED_ROOT}" rev-parse --path-format=absolute --git-common-dir 2>/dev/null || true)"
    if [[ -n "${common}" && "${common##*/}" == ".git" ]]; then
      primary="${common%/.git}"
      printf '%s\n' "${primary%/*}"
      return 0
    fi
  fi
  primary="${ORG_SHARED_ROOT%/*}"
  printf '%s\n' "${primary:-/}"
}

check_host() {
  if is_inside_container; then
    printf '%s\n' \
      'alpha-deploy: refusing to run inside org-sandbox/container (detected ORG_SANDBOX_CONTAINER or a container marker).' \
      'This operator-only script runs only on the host workstation. See docs/ALPHA-DEPLOY.md.' >&2
    return 1
  fi
  return 0
}

check_tools() {
  local missing=()
  local cmd
  for cmd in "${REQUIRED_COMMANDS[@]}"; do
    if ! command -v "${cmd}" >/dev/null 2>&1; then
      missing+=("${cmd}")
    fi
  done
  if ((${#missing[@]} > 0)); then
    printf 'alpha-deploy: missing required host tooling on PATH: %s\n' "${missing[*]}" >&2
    printf 'Enter the Nix dev shell or direnv from %s (for example: eval "$(direnv export bash)") so python3, git, jq, kubectl, bao, openssl, curl, node, and npm are available, then rerun.\n' "${ORG_SHARED_ROOT}" >&2
    return 1
  fi
  return 0
}

bao_login_hint() {
  printf '%s\n' \
    'Log in on the host with a per-person admin/break-glass identity carrying the openbao-operator policy, or a token with the scoped alpha-deploy policy; see docs/ALPHA-DEPLOY.md.' \
    'Never print or paste secret values.' >&2
}

check_openbao() {
  local failed=0 token_json token_state secret_json secret_state
  if ! token_json="$(bao token lookup -format=json 2>/dev/null)"; then
    printf '%s\n' 'alpha-deploy: OpenBao token lookup failed; no valid OpenBao session.' >&2
    bao_login_hint
    return 1
  fi
  token_state="$(printf '%s' "${token_json}" | python3 -c '
import json, sys
try:
    payload = json.load(sys.stdin)
except Exception:
    print("invalid")
    raise SystemExit(0)
data = payload.get("data", payload) if isinstance(payload, dict) else {}
policies = data.get("policies") if isinstance(data, dict) else None
if isinstance(policies, str):
    policies = [policies]
if not isinstance(policies, list):
    policies = []
required = {"openbao-operator", "alpha-deploy"}
print("ok" if required.intersection(str(p) for p in policies) else "missing-policy")
' 2>/dev/null || printf 'invalid')"
  unset token_json
  if [[ "${token_state}" != "ok" ]]; then
    printf '%s\n' \
      'alpha-deploy: OpenBao token is invalid or lacks a required policy.' \
      'Required token policy: openbao-operator (per-person admin/break-glass) or alpha-deploy (scoped automation).' >&2
    bao_login_hint
    return 1
  fi

  if ! secret_json="$(bao kv get -format=json "${OP_BAO_PATH}" 2>/dev/null)"; then
    printf 'alpha-deploy: cannot read OpenBao %s.\n' "${OP_BAO_PATH}" >&2
    bao_login_hint
    return 1
  fi
  secret_state="$(printf '%s' "${secret_json}" | python3 -c '
import json, sys
try:
    payload = json.load(sys.stdin)
except Exception:
    print("invalid-json")
    raise SystemExit(0)
outer = payload.get("data") if isinstance(payload, dict) else None
data = outer.get("data") if isinstance(outer, dict) else None
if not isinstance(data, dict):
    print("missing-data")
    raise SystemExit(0)
required = ("app_id", "github_app_pem")
missing = [key for key in required if not isinstance(data.get(key), str) or not data.get(key, "").strip()]
print("missing:" + ",".join(missing) if missing else "ok")
' 2>/dev/null || printf 'invalid-json')"
  unset secret_json
  if [[ "${secret_state}" != "ok" ]]; then
    printf 'alpha-deploy: OpenBao %s is missing required key names (%s): %s.\n' \
      "${OP_BAO_PATH}" "${OP_BAO_KEYS[*]}" "${secret_state}" >&2
    bao_login_hint
    failed=1
  fi
  return "${failed}"
}

origin_matches() {
  local origin="$1"
  local expected="$2"
  origin="${origin%/}"
  origin="${origin%.git}"
  case "${origin}" in
    "https://github.com/${expected}"|"http://github.com/${expected}"|"git@github.com:${expected}"|"ssh://git@github.com/${expected}")
      return 0
      ;;
  esac
  return 1
}

check_checkouts() {
  local failed=0 spec name expected path origin
  for spec in "${REPOSITORY_SPECS[@]}"; do
    name="${spec%%=*}"
    expected="${spec#*=}"
    path="${REPOS_ROOT}/${name}"
    if [[ ! -d "${path}" ]]; then
      printf 'alpha-deploy: missing sibling checkout %s (expected %s).\n' "${path}" "${expected}" >&2
      failed=1
      continue
    fi
    if ! git -C "${path}" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
      printf 'alpha-deploy: sibling checkout is not a git repository: %s.\n' "${path}" >&2
      failed=1
      continue
    fi
    if ! origin="$(git -C "${path}" remote get-url origin 2>/dev/null)"; then
      printf 'alpha-deploy: sibling checkout %s has no origin remote (expected %s).\n' "${path}" "${expected}" >&2
      failed=1
      continue
    fi
    if ! origin_matches "${origin}" "${expected}"; then
      printf 'alpha-deploy: sibling checkout %s origin is %s (expected %s).\n' "${path}" "${origin}" "${expected}" >&2
      failed=1
    fi
  done
  return "${failed}"
}

check_kubectl() {
  local failed=0 context server namespace visible
  context="$(kubectl config current-context 2>/dev/null || true)"
  if [[ -z "${context}" ]]; then
    printf '%s\n' 'alpha-deploy: kubectl config current-context is empty.' >&2
    failed=1
  fi
  server="$(kubectl config view --minify -o 'jsonpath={.clusters[0].cluster.server}' 2>/dev/null || true)"
  if [[ -z "${server}" ]]; then
    printf '%s\n' 'alpha-deploy: kubectl cluster server is empty.' >&2
    failed=1
  fi
  for namespace in "${ALPHA_NAMESPACES[@]}"; do
    visible="$(kubectl get namespace "${namespace}" --output=name 2>/dev/null || true)"
    if [[ -z "${visible}" ]]; then
      printf 'alpha-deploy: namespace %s is missing or not visible in the current kubectl context.\n' "${namespace}" >&2
      failed=1
    fi
  done
  if ((failed == 0)); then
    printf 'alpha-deploy: kubectl context %s and namespaces %s are ready (context not switched).\n' "${context}" "${ALPHA_NAMESPACES[*]}"
  fi
  return "${failed}"
}

main() {
  local command="${1:-}"
  if [[ "${command}" == "--help" || "${command}" == "-h" ]]; then
    usage
    return 0
  fi
  check_host || return 1
  case "${command}" in
    preflight|prepare-notes|stitch-notes|ship)
      ;;
    *)
      printf '%s\n' "alpha-deploy: expected subcommand preflight, prepare-notes, stitch-notes, or ship (or --help); got: ${command:-<none>}" >&2
      usage >&2
      return 2
      ;;
  esac
  check_tools || return 1
  if [[ -z "${REPOS_ROOT}" ]]; then
    REPOS_ROOT="$(compute_repos_root)"
  fi
  local failed=0
  check_openbao || failed=1
  check_checkouts || failed=1
  check_kubectl || failed=1
  if ((failed != 0)); then
    printf '%s\n' 'alpha-deploy: prerequisite checks failed; no deploy actions were taken.' >&2
    return 1
  fi
  exec python3 "${SCRIPT_DIR}/cli.py" "$@"
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  main "$@"
fi
