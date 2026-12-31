#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SANDBOX_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
ORG_SHARED_ROOT="$(cd "${SANDBOX_DIR}/.." && pwd)"
SANDBOX_BIN="${SANDBOX_DIR}/bin/org-sandbox"

SANDBOX_IMAGE="${ORG_SANDBOX_IMAGE:-org-sandbox:local}"
PROXY_IMAGE="${EGRESS_PROXY_IMAGE:-org-sandbox-egress-proxy:local}"
LIVE_VERIFY="${ORG_SANDBOX_LIVE_VERIFY:-0}"
ORIGINAL_HOME="${HOME:-}"
ORIGINAL_AGENT_APP_PATH="${AGENT_GITHUB_APP_PATH:-}"

pass() {
  echo "PASS: $1"
}

fail() {
  echo "FAIL: $1" >&2
  exit 1
}

if ! command -v docker >/dev/null 2>&1; then
  fail "docker is required for sandbox integration tests"
fi
if ! command -v node >/dev/null 2>&1; then
  fail "node is required for sandbox integration tests"
fi

if ! docker image inspect "${SANDBOX_IMAGE}" >/dev/null 2>&1; then
  echo "Sandbox image ${SANDBOX_IMAGE} missing; building with ./sandbox/image/build.sh..."
  "${SANDBOX_DIR}/image/build.sh"
fi
if ! docker image inspect "${PROXY_IMAGE}" >/dev/null 2>&1; then
  echo "Egress proxy image ${PROXY_IMAGE} missing; building with ./sandbox/egress-proxy/egress-proxy.sh build..."
  "${SANDBOX_DIR}/egress-proxy/egress-proxy.sh" build
fi
pass "sandbox and egress proxy images are available"

TMP="$(mktemp -d)"
HOME_FAKE="${TMP}/home"
BASE_REPO="${TMP}/podverse"
WT="${TMP}/worktrees/podverse_feat_integration"
WORKTREE_STATE_DIR="${TMP}/worktree-state"
ORG_SANDBOX_STATE_DIR="${TMP}/sandbox-state"
CONTAINER=""
PROXY=""

run_launcher_no_token() {
  env -u AGENT_GITHUB_APP_PATH \
    HOME="${HOME_FAKE}" \
    WORKTREE_STATE_DIR="${WORKTREE_STATE_DIR}" \
    ORG_SANDBOX_STATE_DIR="${ORG_SANDBOX_STATE_DIR}" \
    SANDBOX_MIN_FREE_RAM_GB=0 \
    SANDBOX_CLOUD_BURST=0 \
    "${SANDBOX_BIN}" "$@"
}

run_launcher_live() {
  env \
    HOME="${ORIGINAL_HOME}" \
    WORKTREE_STATE_DIR="${WORKTREE_STATE_DIR}" \
    ORG_SANDBOX_STATE_DIR="${ORG_SANDBOX_STATE_DIR}" \
    AGENT_GITHUB_APP_PATH="${ORIGINAL_AGENT_APP_PATH}" \
    SANDBOX_MIN_FREE_RAM_GB=0 \
    SANDBOX_CLOUD_BURST=0 \
    "${SANDBOX_BIN}" "$@"
}

cleanup() {
  set +e
  if [ -n "${WT:-}" ] && [ -d "${WT}" ]; then
    run_launcher_no_token down --worktree "${WT}" >/dev/null 2>&1
    if [ -n "${ORIGINAL_AGENT_APP_PATH}" ]; then
      run_launcher_live down --worktree "${WT}" >/dev/null 2>&1
    fi
  fi
  rm -rf "${TMP}"
}
trap cleanup EXIT

mkdir -p "${HOME_FAKE}/.config/podverse/local-env-overrides" "${HOME_FAKE}/.config/podverse/secrets"
cat > "${HOME_FAKE}/.config/podverse/local-env-overrides/api.env" <<'EOF'
DB_HOST=localhost
DB_PORT=5432
KEYVALDB_HOST=localhost
KEYVALDB_PORT=6379
MESSAGE_QUEUE_HOST=localhost
MESSAGE_QUEUE_PORT=5684
DIRECTORY_FILTER_URL=http://127.0.0.1:7700
API_PUBLIC_BASE_URL=http://localhost:3000
EOF
cat > "${HOME_FAKE}/.config/podverse/local-env-overrides/podcast-index.env" <<'EOF'
PODCAST_INDEX_AUTH_KEY=
PODCAST_INDEX_SECRET_KEY=
EOF
printf 'DO_NOT_MOUNT\n' > "${HOME_FAKE}/.config/podverse/v4-database-url"
printf 'DO_NOT_MOUNT\n' > "${HOME_FAKE}/.config/podverse/secrets/app.pem"

mkdir -p "${BASE_REPO}"
git -C "${BASE_REPO}" init -q -b main
git -C "${BASE_REPO}" config user.name "Sandbox Test"
git -C "${BASE_REPO}" config user.email "sandbox-test@example.invalid"
printf 'dev/env-overrides/local/*.env\n' > "${BASE_REPO}/.gitignore"
printf 'fixture\n' > "${BASE_REPO}/README.md"
git -C "${BASE_REPO}" add .gitignore README.md
git -C "${BASE_REPO}" commit -qm "fixture"
mkdir -p "${TMP}/worktrees"
git -C "${BASE_REPO}" worktree add -q -b feat/integration-test "${WT}"

# Exercise replacement of an escaping symlink from the normal host setup.
mkdir -p "${WT}/dev/env-overrides/local"
ln -s "${HOME_FAKE}/.config/podverse/local-env-overrides/api.env" \
  "${WT}/dev/env-overrides/local/api.env"

echo "=== 1. Start org-sandbox for a linked worktree ==="
if run_launcher_no_token up --repo podverse --worktree "${WT}" --allow-domain '*' >/dev/null 2>&1; then
  fail "--allow-domain wildcard should be rejected before starting the container"
fi
pass "--allow-domain rejected wildcard before starting"
run_launcher_no_token up --repo podverse --worktree "${WT}"

STATUS_JSON="$(run_launcher_no_token status --json)"
CONTAINER="$(printf '%s' "${STATUS_JSON}" | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8")); process.stdout.write(String(d.sessions[0]?.containerName || ""))')"
PROXY="$(printf '%s' "${STATUS_JSON}" | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8")); process.stdout.write(String(d.sessions[0]?.proxyName || ""))')"
[ -n "${CONTAINER}" ] || fail "status --json did not report a container"
[ -n "${PROXY}" ] || fail "status --json did not report a proxy"

printf '%s' "${STATUS_JSON}" | node -e '
const d = JSON.parse(require("fs").readFileSync(0, "utf8"));
const s = d.sessions[0];
if (!s || s.slot !== 1 || s.mode !== "local" || s.status !== "running") process.exit(1);
' || fail "status did not report slot 1, local mode, and running container"
pass "launcher acquired worktree slot 1 and reported local running status"

echo "=== 2. Materialized .env files are real files with rewritten hosts ==="
[ -f "${WT}/dev/env-overrides/local/api.env" ] || fail "api.env was not materialized"
[ ! -L "${WT}/dev/env-overrides/local/api.env" ] || fail "api.env is still a symlink"
grep -qx 'DB_HOST=podverse_local_db' "${WT}/dev/env-overrides/local/api.env" || fail "DB_HOST not rewritten"
grep -qx 'KEYVALDB_HOST=podverse_local_keyvaldb' "${WT}/dev/env-overrides/local/api.env" || fail "KEYVALDB_HOST not rewritten"
grep -qx 'MESSAGE_QUEUE_PORT=5672' "${WT}/dev/env-overrides/local/api.env" || fail "MQ port not rewritten to internal 5672"
grep -qx 'DIRECTORY_FILTER_URL=http://podverse_local_directory_filter:7700' "${WT}/dev/env-overrides/local/api.env" || fail "directory filter URL not rewritten"
grep -qx 'API_PUBLIC_BASE_URL=http://localhost:3000' "${WT}/dev/env-overrides/local/api.env" || fail "app localhost URL was unexpectedly rewritten"
pass "host overrides materialized as real files with container-side service hosts"

echo "=== 3. Container mounts only worktree + narrow git metadata and cannot see host config ==="
MOUNT_JSON="$(docker inspect "${CONTAINER}" --format '{{json .Mounts}}')"

printf '%s' "${MOUNT_JSON}" | node -e '
const fs = require("fs");
const mounts = JSON.parse(fs.readFileSync(0, "utf8"));
const binds = mounts.filter((m) => m.Type === "bind");
if (binds.length !== 6) {
  console.error("expected 6 linked-worktree bind mounts, found " + binds.length);
  process.exit(1);
}
' || fail "container mounts do not match the expected 5 linked-worktree bind mounts"

printf '%s' "${MOUNT_JSON}" | HOME_FAKE="${HOME_FAKE}" node -e '
const fs = require("fs");
const mounts = JSON.parse(fs.readFileSync(0, "utf8"));
const home = process.env.HOME_FAKE;
const sources = mounts.filter((m) => m.Type === "bind").map((m) => m.Source);
const bad = sources.some((s) =>
  s === home ||
  s.startsWith(home + "/.config") ||
  s.includes("/.ssh") ||
  s.includes("/.aws") ||
  s.includes("/var/run/docker.sock") ||
  s.endsWith("/.gitconfig")
);
if (bad) process.exit(1);
' || fail "container mounts include a sensitive host path"

printf '%s' "${MOUNT_JSON}" | node -e '
const fs = require("fs");
const mounts = JSON.parse(fs.readFileSync(0, "utf8"));
const readonly = mounts
  .filter((m) => m.Type === "bind" && m.RW === false)
  .map((m) => m.Destination);
for (const target of ["/run/git/common/config", "/workspace/.git", "/run/org-shared/llm/skills"]) {
  if (!readonly.includes(target)) {
    console.error("expected read-only mount at " + target);
    process.exit(1);
  }
}
' || fail "container git config and .git gitfile mounts are not read-only"

docker inspect "${CONTAINER}" --format '{{json .Config.Env}}' | node -e '
const fs = require("fs");
const env = JSON.parse(fs.readFileSync(0, "utf8"));
const joined = env.join("\n");
if (/(^|\n)(GH_TOKEN|GITHUB_TOKEN|BAO_TOKEN|VAULT_TOKEN|PODCAST_INDEX_AUTH_KEY|PODCAST_INDEX_SECRET_KEY)=/.test(joined)) {
  process.exit(1);
}
' || fail "container env unexpectedly contains host or injected secrets"

run_launcher_no_token exec --worktree "${WT}" -- sh -eu -c '
  test "$(id -u)" != "0"
  test ! -e /var/run/docker.sock
  test ! -e "$HOME/.gitconfig"
  test ! -e "$HOME/.config/gh"
  test ! -e "$HOME/.config/podverse"
  test ! -d /Users
  test "$PLAYWRIGHT_BROWSERS_PATH" = "/opt/ms-playwright"
  test -d "$PLAYWRIGHT_BROWSERS_PATH"
  playwright --version >/dev/null
  test -f "$HOME/.agents/skills/abcarchive/SKILL.md"
  test ! -e "$HOME/.agents/skills/branch-naming"
  test -w "$HOME/.agents"
' || fail "container hardening, Playwright runtime, global abc skills, or host isolation check failed"
run_launcher_no_token exec --worktree "${WT}" -- sh -eu -c 'test ! -e "$1"' sh \
  "${HOME_FAKE}/.config/podverse/v4-database-url" || fail "host v4-database-url path is visible"
run_launcher_no_token exec --worktree "${WT}" -- sh -eu -c 'test ! -e "$1"' sh \
  "${HOME_FAKE}/.config/podverse/secrets/app.pem" || fail "host private key path is visible"
pass "single-worktree mount, narrow git metadata, and no host config access"

echo "=== 4. Git identity env, linked-worktree git metadata, and slot env work in container ==="
run_launcher_no_token exec --worktree "${WT}" -- sh -eu -c '
  test "$GIT_AUTHOR_NAME" = "Sandbox Test"
  test "$GIT_AUTHOR_EMAIL" = "sandbox-test@example.invalid"
  test "$GIT_COMMITTER_NAME" = "Sandbox Test"
  test "$GIT_COMMITTER_EMAIL" = "sandbox-test@example.invalid"
  test "$WORKTREE_SLOT" = "1"
  test "$WORKTREE_DB_SUFFIX" = "_s1"
  test -f /run/secrets/worktree-env/slots/podverse.json
  grep -q "/workspace" /run/secrets/worktree-env/slots/podverse.json
  cd /workspace
  git rev-parse --is-inside-work-tree >/dev/null
  git status --short >/dev/null
  printf "%s" "$HTTP_PROXY"
' > "${TMP}/proxy.out" || fail "container git identity/slot/git checks failed"
grep -q "${PROXY}:3128" "${TMP}/proxy.out" || fail "HTTP_PROXY does not point at the session proxy"
run_launcher_no_token exec --worktree "${WT}" -- sh -eu -c '
  cd /workspace
  printf "container commit\n" > .sandbox-commit-check
  git add .sandbox-commit-check
  git commit -qm "sandbox commit check"
  git log -1 --format="%an <%ae>" | grep -qx "Sandbox Test <sandbox-test@example.invalid>"
' || fail "linked-worktree git commit inside container failed"
git -C "${WT}" log -1 --format=%s | grep -qx 'sandbox commit check' \
  || fail "container git commit was not visible on the host worktree"
run_launcher_no_token exec --worktree "${WT}" -- sh -eu -c '
  cd /workspace
  git config --local core.hooksPath .sandbox-hooks-check
  test "$(git config --local --get core.hooksPath)" = ".sandbox-hooks-check"
  git config --local --unset core.hooksPath
' || fail "container local git config writes failed"
if grep -q 'hooksPath' "${BASE_REPO}/.git/config"; then
  fail "container local git config wrote to the host shared git config"
fi
pass "git identity env, linked-worktree commit/config, slot env, and session proxy are active"

echo "=== 4b. refresh-env rematerializes changed host overrides ==="
printf '\nREFRESH_CHECK=updated\n' >> "${HOME_FAKE}/.config/podverse/local-env-overrides/api.env"
run_launcher_no_token refresh-env --worktree "${WT}" >/dev/null
grep -qx 'REFRESH_CHECK=updated' "${WT}/dev/env-overrides/local/api.env" || fail "refresh-env did not rematerialize changed host override"
run_launcher_no_token exec --worktree "${WT}" -- sh -eu -c \
  'grep -qx REFRESH_CHECK=updated /workspace/dev/env-overrides/local/api.env' \
  || fail "refreshed .env is not visible inside the running container"
pass "refresh-env rematerialized host override into the running sandbox worktree"

echo "=== 5. Shared local backing services are reachable on the slot network ==="
if docker network inspect podverse_local_network >/dev/null 2>&1 \
  && docker inspect podverse_local_db >/dev/null 2>&1 \
  && docker inspect podverse_local_keyvaldb >/dev/null 2>&1; then
  run_launcher_no_token exec --worktree "${WT}" -- pg_isready -h podverse_local_db -p 5432 >/dev/null \
    || fail "Postgres is not reachable from the sandbox container"
  run_launcher_no_token exec --worktree "${WT}" -- node -e '
const net = require("net");
const targets = [
  ["podverse_local_keyvaldb", 6379],
  ["podverse_local_db", 5432],
];
function probe(host, port) {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host, port });
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error(host + ":" + port + " timed out"));
    }, 3000);
    socket.on("connect", () => {
      clearTimeout(timer);
      socket.end();
      resolve();
    });
    socket.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}
(async () => {
  for (const [host, port] of targets) await probe(host, port);
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
' || fail "Valkey/Postgres TCP check failed from container"
  pass "Postgres and Valkey reachable over podverse_local_network"
else
  echo "SKIP: shared local Podverse Postgres/Valkey containers or network are not running"
fi

echo "=== 6. GitHub App token injection (live gate) ==="
if [ "${LIVE_VERIFY}" = "1" ]; then
  [ -n "${ORIGINAL_AGENT_APP_PATH}" ] || fail "ORG_SANDBOX_LIVE_VERIFY=1 requires AGENT_GITHUB_APP_PATH"
  run_launcher_no_token down --worktree "${WT}" >/dev/null
  run_launcher_live up --repo podverse --worktree "${WT}" >/dev/null
  STATUS_JSON="$(run_launcher_live status --json)"
  printf '%s' "${STATUS_JSON}" | node -e '
const d = JSON.parse(require("fs").readFileSync(0, "utf8"));
const s = d.sessions[0];
if (!s || s.githubTokenInjected !== true) process.exit(1);
' || fail "live run did not report an injected GitHub App token"
  run_launcher_live exec --worktree "${WT}" -- sh -eu -c '
    test ! -e "$HOME/.config/gh"
    status="$(gh auth status 2>&1)"
    printf "%s\n" "$status" | grep -Eq "Logged in to github\\.com account podverse-agent-[A-Za-z0-9._-]+\\[bot\\] \\(GH_TOKEN\\)"
    token="$(gh auth token)"
    case "$token" in
      ghs_*) ;;
      *) exit 1 ;;
    esac
    git_token="$(printf "protocol=https\\nhost=github.com\\n\\n" | git credential fill | sed -n "s/^password=//p")"
    test "$git_token" = "$token"
  ' || fail "container gh auth is not using only the injected podverse-agent App token"
  pass "gh auth uses the injected 1-hour podverse-agent installation token"
else
  echo "SKIP: live OpenBao/GitHub App token check (live gate). After an administrator applies the canonical dev-sandbox policy from k.podcastdj.com with its configure.sh, completes podverse-agent setup, and you log in with the daily workstation user (bao login -no-print -method=userpass username=workstation-<handle>), run with ORG_SANDBOX_LIVE_VERIFY=1."
fi

echo "=== 7. Down removes container and per-session proxy ==="
run_launcher_no_token down --worktree "${WT}" >/dev/null
if docker inspect "${CONTAINER}" >/dev/null 2>&1; then
  fail "container still exists after down"
fi
if docker inspect "${PROXY}" >/dev/null 2>&1; then
  fail "session egress proxy still exists after down"
fi
pass "down removed the container and ephemeral proxy"

echo "=== All org-sandbox Plan 02 integration tests passed ==="
