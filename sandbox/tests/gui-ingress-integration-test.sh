#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SANDBOX_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
SANDBOX_BIN="${SANDBOX_DIR}/bin/org-sandbox"

SANDBOX_IMAGE="${ORG_SANDBOX_IMAGE:-org-sandbox:local}"
EGRESS_IMAGE="${EGRESS_PROXY_IMAGE:-org-sandbox-egress-proxy:local}"
INGRESS_IMAGE="${INGRESS_PROXY_IMAGE:-org-sandbox-ingress-proxy:local}"

pass() {
  echo "PASS: $1"
}

fail() {
  echo "FAIL: $1" >&2
  exit 1
}

if ! command -v docker >/dev/null 2>&1; then
  fail "docker is required for GUI ingress integration tests"
fi
if ! command -v node >/dev/null 2>&1; then
  fail "node is required for GUI ingress integration tests"
fi

if ! docker image inspect "${SANDBOX_IMAGE}" >/dev/null 2>&1; then
  "${SANDBOX_DIR}/image/build.sh"
fi
if ! docker image inspect "${EGRESS_IMAGE}" >/dev/null 2>&1; then
  "${SANDBOX_DIR}/egress-proxy/egress-proxy.sh" build
fi
if ! docker image inspect "${INGRESS_IMAGE}" >/dev/null 2>&1; then
  "${SANDBOX_DIR}/ingress-proxy/ingress-proxy.sh" build
fi
pass "sandbox, egress-proxy, and ingress-proxy images are available"

pick_free_port() {
  node -e '
const net = require("net");
const s = net.createServer();
s.listen(0, "127.0.0.1", () => {
  process.stdout.write(String(s.address().port));
  s.close();
});
'
}

PORT1="$(pick_free_port)"
PORT2="$(pick_free_port)"
while [ "${PORT2}" = "${PORT1}" ]; do
  PORT2="$(pick_free_port)"
done
PORT3="$(pick_free_port)"
while [ "${PORT3}" = "${PORT1}" ] || [ "${PORT3}" = "${PORT2}" ]; do
  PORT3="$(pick_free_port)"
done

TMP="$(mktemp -d)"
HOME_FAKE="${TMP}/home"
REPO1="${TMP}/repo1"
WT1="${TMP}/worktrees/org-shared_gui_test_1"
WT2="${TMP}/worktrees/org-shared_gui_test_2"
WT3="${TMP}/worktrees/org-shared_gui_test_3"
WORKTREE_STATE_DIR="${TMP}/worktree-state"
ORG_SANDBOX_STATE_DIR="${TMP}/sandbox-state"

run_launcher() {
  env -u AGENT_GITHUB_APP_PATH \
    HOME="${HOME_FAKE}" \
    WORKTREE_STATE_DIR="${WORKTREE_STATE_DIR}" \
    ORG_SANDBOX_STATE_DIR="${ORG_SANDBOX_STATE_DIR}" \
    "${SANDBOX_BIN}" "$@"
}

BROKER_PID=""

cleanup() {
  set +e
  if [ -n "${BROKER_PID}" ]; then
    kill "${BROKER_PID}" >/dev/null 2>&1 || true
  fi
  for wt in "${WT1}" "${WT2}" "${WT3}"; do
    if [ -d "${wt}" ]; then
      run_launcher down --worktree "${wt}" >/dev/null 2>&1
    fi
  done
  rm -rf "${TMP}"
}
trap cleanup EXIT

mkdir -p "${HOME_FAKE}" "${REPO1}"
git -C "${REPO1}" init -q -b main
git -C "${REPO1}" config user.name "Sandbox GUI Test"
git -C "${REPO1}" config user.email "sandbox-gui-test@example.invalid"
printf 'fixture\n' > "${REPO1}/README.md"
git -C "${REPO1}" add README.md
git -C "${REPO1}" commit -qm "fixture"
mkdir -p "${TMP}/worktrees"
git -C "${REPO1}" worktree add -q -b feat/gui-test-1 "${WT1}"
git -C "${REPO1}" worktree add -q -b feat/gui-test-2 "${WT2}"
git -C "${REPO1}" worktree add -q -b feat/gui-test-3 "${WT3}"

echo "=== 1. No ingress proxy created when --serve-port is omitted ==="
run_launcher up --repo org-shared --worktree "${WT3}" >/dev/null
STATUS_NO_SERVE="$(run_launcher status --json)"
printf '%s' "${STATUS_NO_SERVE}" | node -e '
const d = JSON.parse(require("fs").readFileSync(0, "utf8"));
const s = d.sessions.find((x) => x.worktreePath.endsWith("org-shared_gui_test_3"));
if (!s || s.ingressProxyName !== null || s.serveUrl !== null) process.exit(1);
' || fail "ingress proxy was unexpectedly created without --serve-port"
run_launcher down --worktree "${WT3}" >/dev/null
pass "no ingress proxy created when --serve-port is omitted"

echo "=== 2. Start Session 1 with --serve-port ${PORT1} and verify hardening & isolation ==="
run_launcher up --repo org-shared --worktree "${WT1}" --serve-port "${PORT1}" >/dev/null
STATUS1="$(run_launcher status --json)"
CONTAINER1="$(printf '%s' "${STATUS1}" | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8")); const s=d.sessions.find((x)=>x.worktreePath.endsWith("org-shared_gui_test_1")); process.stdout.write(s?.containerName||"")')"
INGRESS1="$(printf '%s' "${STATUS1}" | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8")); const s=d.sessions.find((x)=>x.worktreePath.endsWith("org-shared_gui_test_1")); process.stdout.write(s?.ingressProxyName||"")')"
[ -n "${CONTAINER1}" ] || fail "missing container for session 1"
[ -n "${INGRESS1}" ] || fail "missing ingress proxy for session 1"

# Agent container must remain exclusively on podverse_sandbox_internal with no published ports.
AGENT_NETS="$(docker inspect "${CONTAINER1}" --format '{{range $k,$v := .NetworkSettings.Networks}}{{$k}} {{end}}')"
[ "$(printf '%s' "${AGENT_NETS}" | xargs)" = "podverse_sandbox_internal" ] \
  || fail "agent container attached to unexpected networks: ${AGENT_NETS}"
AGENT_PORTS="$(docker port "${CONTAINER1}" || true)"
[ -z "${AGENT_PORTS}" ] || fail "agent container unexpectedly published ports: ${AGENT_PORTS}"

# Direct egress bypassing proxy must still fail on --internal network.
if run_launcher exec --worktree "${WT1}" -- curl -fsS --noproxy '*' --max-time 5 https://1.1.1.1 >/dev/null 2>&1; then
  fail "agent container unexpectedly had direct outbound egress"
fi
pass "agent container remains exclusively on --internal network with direct egress blocked"

# Ingress proxy must publish exclusively on 127.0.0.1:${PORT1}, have no mounts, non-root, cap-drop=ALL, read-only.
INGRESS_PORT_BIND="$(docker port "${INGRESS1}" "${PORT1}/tcp")"
[ "${INGRESS_PORT_BIND}" = "127.0.0.1:${PORT1}" ] \
  || fail "ingress proxy did not publish strictly on 127.0.0.1:${PORT1} (got: ${INGRESS_PORT_BIND})"

docker inspect "${INGRESS1}" | node -e '
const fs = require("fs");
const [info] = JSON.parse(fs.readFileSync(0, "utf8"));
if (!info) process.exit(1);
if (info.Mounts && info.Mounts.length > 0) process.exit(2);
if (info.HostConfig.ReadonlyRootfs !== true) process.exit(3);
if (!(info.HostConfig.CapDrop || []).includes("ALL")) process.exit(4);
if (!(info.HostConfig.SecurityOpt || []).some((s) => s.includes("no-new-privileges"))) process.exit(5);
const env = (info.Config.Env || []).join("\n");
if (/TOKEN|SECRET|PASSWORD|KEY=/i.test(env)) process.exit(6);
if (info.Config.User !== "ingress") process.exit(7);
' || fail "ingress proxy hardening/mount/secret check failed"
pass "ingress proxy hardened (non-root, cap-drop=ALL, read-only, no mounts, no secrets, 127.0.0.1 only)"

echo "=== 3. org-sandbox serve verifies host reachability and mints valid pairing link ==="
SERVE_OUT1="$(run_launcher serve --worktree "${WT1}" --port "${PORT1}")"
PAIR_URL1="$(printf '%s\n' "${SERVE_OUT1}" | grep -Eo "http://127\.0\.0\.1:${PORT1}/auth/connect/[A-Za-z0-9_-]+" | head -n 1)"
[ -n "${PAIR_URL1}" ] || fail "serve did not print a pairing URL for port ${PORT1}"

# Redeem pairing URL from the macOS host against 127.0.0.1:${PORT1}.
REDEEM_STATUS="$(curl --noproxy '*' -sS -o "${TMP}/redeem1.json" -w "%{http_code}" "${PAIR_URL1}")"
[ "${REDEEM_STATUS}" = "200" ] || fail "pairing URL failed from host with HTTP ${REDEEM_STATUS}: $(cat "${TMP}/redeem1.json")"
grep -q '"token"' "${TMP}/redeem1.json" || fail "pairing redemption did not return an auth token"

# One-time pairing link must reject reuse (proves OpenCode auth is active).
REUSE_STATUS="$(curl --noproxy '*' -sS -o /dev/null -w "%{http_code}" "${PAIR_URL1}")"
[ "${REUSE_STATUS}" = "401" ] || fail "reused pairing link did not return 401 (got ${REUSE_STATUS})"
pass "host paired with containerized OpenCode server via 127.0.0.1:${PORT1} and one-time auth enforced"

echo "=== 4. Repeated serve reuses existing opencode serve without duplicates ==="
SERVE_OUT1B="$(run_launcher serve --worktree "${WT1}" --port "${PORT1}")"
PAIR_URL1B="$(printf '%s\n' "${SERVE_OUT1B}" | grep -Eo "http://127\.0\.0\.1:${PORT1}/auth/connect/[A-Za-z0-9_-]+" | head -n 1)"
[ -n "${PAIR_URL1B}" ] || fail "second serve did not print a pairing URL"
[ "${PAIR_URL1B}" != "${PAIR_URL1}" ] || fail "second serve reused old pairing code"
SERVE_COUNT="$(docker exec "${CONTAINER1}" sh -c 'pgrep -f "[o]pencode serve" | wc -l' | tr -d '[:space:]')"
[ "${SERVE_COUNT}" = "1" ] || fail "expected 1 opencode serve process after repeated serve, found ${SERVE_COUNT}"
REDEEM_STATUS1B="$(curl --noproxy '*' -sS -o /dev/null -w "%{http_code}" "${PAIR_URL1B}")"
[ "${REDEEM_STATUS1B}" = "200" ] || fail "second pairing URL failed with HTTP ${REDEEM_STATUS1B}"
pass "repeated serve avoided duplicate processes and minted a fresh valid pairing link"

echo "=== 5. Port collision produces clear error and does not disrupt Session 1 ==="
if COLLISION_ERR="$(run_launcher up --repo org-shared --worktree "${WT2}" --serve-port "${PORT1}" 2>&1)"; then
  fail "expected port collision on ${PORT1} to fail"
fi
printf '%s' "${COLLISION_ERR}" | grep -qi "already" || fail "port collision error was unclear: ${COLLISION_ERR}"
# Session 1 must still be running and reachable.
S1_HEALTH="$(curl --noproxy '*' -sS -o /dev/null -w "%{http_code}" "http://127.0.0.1:${PORT1}/api/config")"
[ "${S1_HEALTH}" = "401" ] || fail "session 1 was disrupted by port collision (got HTTP ${S1_HEALTH})"
pass "port collision rejected clearly without disrupting running session 1"

echo "=== 6. Simultaneous second sandbox on port ${PORT2} and isolated shutdown ==="
run_launcher up --repo org-shared --worktree "${WT2}" --serve-port "${PORT2}" >/dev/null
SERVE_OUT2="$(run_launcher serve --worktree "${WT2}" --port "${PORT2}")"
PAIR_URL2="$(printf '%s\n' "${SERVE_OUT2}" | grep -Eo "http://127\.0\.0\.1:${PORT2}/auth/connect/[A-Za-z0-9_-]+" | head -n 1)"
[ -n "${PAIR_URL2}" ] || fail "session 2 serve did not print a pairing URL"
REDEEM_STATUS2="$(curl --noproxy '*' -sS -o /dev/null -w "%{http_code}" "${PAIR_URL2}")"
[ "${REDEEM_STATUS2}" = "200" ] || fail "session 2 pairing failed with HTTP ${REDEEM_STATUS2}"

# Stop session 1: its ingress proxy must be gone and port 1 unreachable, while session 2 stays up.
run_launcher down --worktree "${WT1}" >/dev/null
if docker inspect "${INGRESS1}" >/dev/null 2>&1; then
  fail "session 1 ingress proxy still exists after down"
fi
if curl --noproxy '*' -fsS --max-time 2 "http://127.0.0.1:${PORT1}/" >/dev/null 2>&1; then
  fail "port ${PORT1} is still reachable after session 1 down"
fi
S2_STILL_UP="$(curl --noproxy '*' -sS -o /dev/null -w "%{http_code}" "http://127.0.0.1:${PORT2}/api/config")"
[ "${S2_STILL_UP}" = "401" ] || fail "session 2 was affected by stopping session 1 (got HTTP ${S2_STILL_UP})"

run_launcher down --worktree "${WT2}" >/dev/null
pass "simultaneous sessions work independently and down cleans up ingress resources cleanly"

echo "=== 7. Host broker bridge from --internal overseer, summary, pair refresh, and operator down ==="
BROKER_PORT="$(pick_free_port)"
run_launcher broker --port "${BROKER_PORT}" > "${TMP}/broker.log" 2>&1 &
BROKER_PID=$!

BROKER_READY=0
for _ in $(seq 1 30); do
  if curl --noproxy '*' -fsS "http://127.0.0.1:${BROKER_PORT}/health" >/dev/null 2>&1; then
    BROKER_READY=1
    break
  fi
  sleep 0.2
done
[ "${BROKER_READY}" = "1" ] || fail "broker did not become ready: $(cat "${TMP}/broker.log")"

# Start overseer sandbox (WT1) wired to broker + worker sandbox (WT2) with serve.
run_launcher up --repo org-shared --worktree "${WT1}" --serve-port "${PORT1}" --broker-port "${BROKER_PORT}" >/dev/null
run_launcher up --repo org-shared --worktree "${WT2}" --serve-port "${PORT2}" >/dev/null
run_launcher serve --worktree "${WT2}" --port "${PORT2}" >/dev/null

OVERSEER_ID="$(run_launcher status --json | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8")); const s=d.sessions.find((x)=>x.worktreePath.endsWith("org-shared_gui_test_1")); process.stdout.write(s?.id||"")')"
WORKER_ID="$(run_launcher status --json | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8")); const s=d.sessions.find((x)=>x.worktreePath.endsWith("org-shared_gui_test_2")); process.stdout.write(s?.id||"")')"
[ -n "${OVERSEER_ID}" ] || fail "missing overseer session ID"
[ -n "${WORKER_ID}" ] || fail "missing worker session ID"

# Overseer remains strictly internal-only yet reaches broker through dedicated broker bridge.
if run_launcher exec --worktree "${WT1}" -- curl -fsS --noproxy '*' --max-time 5 https://1.1.1.1 >/dev/null 2>&1; then
  fail "overseer container unexpectedly had direct outbound egress"
fi
run_launcher exec --worktree "${WT1}" -- sh -eu -c '
  token="$(cat /run/secrets/broker-token)"
  curl -fsS --max-time 5 "${ORG_SANDBOX_BROKER_URL}/health" | grep -q "\"ok\":true"
  curl -fsS --max-time 5 -H "Authorization: Bearer ${token}" "${ORG_SANDBOX_BROKER_URL}/sandboxes"
' > "${TMP}/broker-list.json" || fail "overseer could not reach host broker through broker bridge"

node -e '
const fs = require("fs");
const d = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
if (!Array.isArray(d.sandboxes) || d.sandboxes.length < 2) process.exit(1);
if (!d.capacity || d.capacity.guiPortRange.start !== 48000) process.exit(2);
' "${TMP}/broker-list.json" || fail "broker /sandboxes payload missing sandboxes or capacity"

# Read-only summary, on-demand pair refresh, self-stop 403, and worker stop 200 all from inside overseer.
run_launcher exec --worktree "${WT1}" -- sh -eu -c '
  token="$(cat /run/secrets/broker-token)"
  curl -fsS --max-time 5 -H "Authorization: Bearer ${token}" "${ORG_SANDBOX_BROKER_URL}/sandboxes/$1/summary" | grep -q "\"reachable\":true"
  pair_json="$(curl -fsS --max-time 10 -X POST -H "Authorization: Bearer ${token}" "${ORG_SANDBOX_BROKER_URL}/sandboxes/$1/pair")"
  printf "%s\n" "${pair_json}"
  self_status="$(curl -sS -o /dev/null -w "%{http_code}" -X POST -H "Authorization: Bearer ${token}" "${ORG_SANDBOX_BROKER_URL}/sandboxes/$2/down")"
  test "${self_status}" = "403"
  down_status="$(curl -sS -o /dev/null -w "%{http_code}" -X POST -H "Authorization: Bearer ${token}" "${ORG_SANDBOX_BROKER_URL}/sandboxes/$1/down")"
  test "${down_status}" = "200"
' sh "${WORKER_ID}" "${OVERSEER_ID}" > "${TMP}/broker-pair.json" || fail "broker summary/pair/down checks failed from overseer"

grep -q "/auth/connect/" "${TMP}/broker-pair.json" || fail "broker /pair did not return a pairing URL"

# Worker container must now be gone from Docker and unreachable on PORT2.
if curl --noproxy '*' -fsS --max-time 2 "http://127.0.0.1:${PORT2}/" >/dev/null 2>&1; then
  fail "worker port ${PORT2} still reachable after broker /down"
fi

run_launcher down --worktree "${WT1}" >/dev/null
kill "${BROKER_PID}" >/dev/null 2>&1 || true
BROKER_PID=""
pass "overseer reached host broker over --internal bridge, read summary, refreshed pair link, blocked self-stop, and tore down worker"

echo "=== All org-sandbox GUI ingress & pairing integration tests passed ==="
