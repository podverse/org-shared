#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SANDBOX_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
IMAGE_BUILD="${SANDBOX_DIR}/image/build.sh"
PROXY_CTL="${SANDBOX_DIR}/egress-proxy/egress-proxy.sh"
VALIDATE_SCRIPT="${SANDBOX_DIR}/egress-proxy/validate-domain.sh"

SANDBOX_IMAGE="${SANDBOX_IMAGE:-org-sandbox:local}"
PLAYWRIGHT_VERSION="${PLAYWRIGHT_VERSION:-1.66.1}"
PROXY_IMAGE="${EGRESS_PROXY_IMAGE:-org-sandbox-egress-proxy:local}"
FORCE_BUILD=false

while [ "$#" -gt 0 ]; do
  case "$1" in
    --build)
      FORCE_BUILD=true
      shift
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

RUN_ID="smoketest-$$"
TEST_INTERNAL_NET="org_sandbox_test_internal_${RUN_ID}"
TEST_EGRESS_NET="org_sandbox_test_egress_${RUN_ID}"
BASE_PROXY="org-sandbox-proxy-base-${RUN_ID}"
EXTRA_PROXY="org-sandbox-proxy-extra-${RUN_ID}"

cleanup() {
  docker rm -f "${BASE_PROXY}" "${EXTRA_PROXY}" >/dev/null 2>&1 || true
  docker network rm "${TEST_INTERNAL_NET}" "${TEST_EGRESS_NET}" >/dev/null 2>&1 || true
}
trap cleanup EXIT

pass() {
  echo "PASS: $1"
}

fail() {
  echo "FAIL: $1" >&2
  exit 1
}

echo "=== 1. Domain validator unit checks ==="

for good in "example.com" "feeds.example.org" "sub-1.example.co.uk" "API.Example.COM"; do
  out="$("${VALIDATE_SCRIPT}" "${good}")" || fail "Expected valid domain '${good}' to pass"
  expected="$(printf '%s' "${good}" | tr '[:upper:]' '[:lower:]')"
  [ "${out}" = "${expected}" ] || fail "Expected '${good}' -> '${expected}', got '${out}'"
done
pass "Valid FQDNs accepted and normalized to lowercase"

for bad in "" "*" "*.example.com" ".example.com" "example.com." "1.2.3.4" "127.0.0.1" "169.254.169.254" "[::1]" "2001:db8::1" "https://example.com" "example.com/feed.xml" "example.com:443" "localhost" "bad host.com"; do
  if "${VALIDATE_SCRIPT}" "${bad}" >/dev/null 2>&1; then
    fail "Expected invalid domain '${bad}' to be rejected"
  fi
done
pass "Wildcards, IP literals, schemes, paths, ports, and single-label hosts rejected"

echo "=== 2. Ensure sandbox and egress-proxy images exist ==="

if [ "${FORCE_BUILD}" = "true" ] || ! docker image inspect "${SANDBOX_IMAGE}" >/dev/null 2>&1; then
  "${IMAGE_BUILD}"
fi

if [ "${FORCE_BUILD}" = "true" ] || ! docker image inspect "${PROXY_IMAGE}" >/dev/null 2>&1; then
  "${PROXY_CTL}" build
fi
pass "OCI images available (${SANDBOX_IMAGE}, ${PROXY_IMAGE})"

echo "=== 3. Start base egress proxy on isolated --internal test network ==="

"${PROXY_CTL}" up \
  --name "${BASE_PROXY}" \
  --internal-network "${TEST_INTERNAL_NET}" \
  --egress-network "${TEST_EGRESS_NET}" \
  --image "${PROXY_IMAGE}"

PROXY_STATE="$(docker inspect -f '{{.State.Status}} {{.State.OOMKilled}} {{.State.ExitCode}}' "${BASE_PROXY}")"
[ "${PROXY_STATE}" = "running false 0" ] || fail "Base egress proxy unhealthy under 128m (${PROXY_STATE})"
docker exec "${BASE_PROXY}" sh -c '
  grep -Eq "^[[:space:]]*max_filedescriptors[[:space:]]+1024$" /tmp/squid.conf &&
  grep -Eq "^[[:space:]]*cache_mem[[:space:]]+16 MB$" /tmp/squid.conf &&
  ! grep -Eq "^[[:space:]]*dns_v4_first" /tmp/squid.conf
' || fail "Rendered Squid config missing bounded startup directives or contains obsolete dns_v4_first"
pass "Base egress proxy stayed up under 128m with bounded descriptors/cache and no obsolete dns_v4_first"

SANDBOX_UID="$(docker run --rm --entrypoint id "${SANDBOX_IMAGE}" -u)"
SANDBOX_GID="$(docker run --rm --entrypoint id "${SANDBOX_IMAGE}" -g)"

run_in_sandbox() {
  local proxy_host="$1"
  shift
  docker run --rm \
    --network "${TEST_INTERNAL_NET}" \
    --cap-drop=ALL \
    --security-opt=no-new-privileges:true \
    --read-only \
    --tmpfs /tmp:rw,nosuid,nodev,size=128m \
    --tmpfs "/run/secrets:rw,noexec,nosuid,nodev,size=16m,uid=${SANDBOX_UID},gid=${SANDBOX_GID},mode=0700" \
    --tmpfs "/home/agent/.cache:rw,nosuid,nodev,size=128m,uid=${SANDBOX_UID},gid=${SANDBOX_GID}" \
    --tmpfs "/home/agent/.config:rw,nosuid,nodev,size=32m,uid=${SANDBOX_UID},gid=${SANDBOX_GID}" \
    --tmpfs "/home/agent/.local:rw,nosuid,nodev,size=64m,uid=${SANDBOX_UID},gid=${SANDBOX_GID}" \
    --tmpfs "/home/agent/.agents:rw,nosuid,nodev,size=4m,uid=${SANDBOX_UID},gid=${SANDBOX_GID}" \
    --tmpfs "/home/agent/.npm:rw,nosuid,nodev,size=64m,uid=${SANDBOX_UID},gid=${SANDBOX_GID}" \
    -e "HTTP_PROXY=http://${proxy_host}:3128" \
    -e "HTTPS_PROXY=http://${proxy_host}:3128" \
    -e "NO_PROXY=localhost,127.0.0.1,.local" \
    -e "EXPECTED_PLAYWRIGHT_VERSION=${PLAYWRIGHT_VERSION}" \
    "${SANDBOX_IMAGE}" \
    bash -euo pipefail -c "$*"
}

echo "=== 4. Verify container hardening, non-root, isolation, and toolchain ==="

run_in_sandbox "${BASE_PROXY}" '
  uid="$(id -u)"
  [ "${uid}" -ne 0 ] || { echo "Running as root!"; exit 1; }
  [ "$(whoami)" = "agent" ] || { echo "Unexpected user: $(whoami)"; exit 1; }

  cap_eff="$(awk "/^CapEff:/ { print \$2 }" /proc/self/status)"
  [ "${cap_eff}" = "0000000000000000" ] || { echo "Non-zero CapEff: ${cap_eff}"; exit 1; }

  if touch /etc/sandbox-write-check 2>/dev/null; then
    echo "Root filesystem is writable!"
    exit 1
  fi

  touch /tmp/sandbox-tmp-ok
  touch /run/secrets/sandbox-secret-ok
  touch /home/agent/.agents/sandbox-agents-tmp-ok

  [ ! -e /var/run/docker.sock ] || { echo "Docker socket present!"; exit 1; }
  [ ! -d /Users ] || { echo "Host /Users mounted!"; exit 1; }

  node --version | grep -q "^v26\."
  git --version >/dev/null
  gh --version >/dev/null
  python3 --version >/dev/null
  rg --version >/dev/null
  jq --version >/dev/null
  opencode --version >/dev/null
  [ "$(playwright --version)" = "Version ${EXPECTED_PLAYWRIGHT_VERSION}" ] || {
    echo "Unexpected Playwright version: $(playwright --version)"
    exit 1
  }
  [ "${PLAYWRIGHT_BROWSERS_PATH:-}" = "/opt/ms-playwright" ] || {
    echo "Unexpected PLAYWRIGHT_BROWSERS_PATH: ${PLAYWRIGHT_BROWSERS_PATH:-}"
    exit 1
  }
  printf "%s\n" "<!doctype html><html><body><h1>playwright-smoke</h1></body></html>" > /tmp/playwright-smoke.html
  playwright screenshot --browser chromium --wait-for-timeout=0 file:///tmp/playwright-smoke.html /tmp/playwright-smoke.png
  [ -s /tmp/playwright-smoke.png ] || { echo "Headless Chromium screenshot failed"; exit 1; }
  [ -r /home/agent/.config/opencode/plugins/org-archive-tab-close/tui.ts ] || {
    echo "Bundled archive tab-close plugin missing!"
    exit 1
  }
'
pass "Non-root user, CapEff=0, read-only rootfs, writable tmpfs, no host/docker-sock mounts, CI toolchain present, Playwright Chromium launches headless, bundled plugin linked"

echo "=== 5. Verify base egress proxy allowlist and --internal direct-egress block ==="

# Allowed domain (github.com) succeeds via proxy.
status_allowed="$(run_in_sandbox "${BASE_PROXY}" 'curl -sS -o /dev/null -w "%{http_code}" --max-time 15 https://github.com/robots.txt')"
[ "${status_allowed}" = "200" ] || fail "Expected allowed domain github.com to return HTTP 200 via proxy, got '${status_allowed}'"
pass "Allowlisted domain (github.com) succeeded via proxy (HTTP ${status_allowed})"

# Non-allowlisted domain (example.com) is blocked by proxy (HTTP 403 / CONNECT refused).
if run_in_sandbox "${BASE_PROXY}" 'curl -fsS --max-time 10 https://example.com >/dev/null 2>&1'; then
  fail "Expected non-allowlisted domain example.com to be blocked by proxy"
fi
pass "Non-allowlisted domain (example.com) blocked by base proxy"

# Direct egress bypassing proxy fails because network is --internal.
if run_in_sandbox "${BASE_PROXY}" 'curl -fsS --noproxy "*" --max-time 5 https://github.com/robots.txt >/dev/null 2>&1'; then
  fail "Expected direct egress bypassing proxy to fail on --internal network"
fi
if run_in_sandbox "${BASE_PROXY}" 'curl -fsS --noproxy "*" --max-time 5 https://1.1.1.1 >/dev/null 2>&1'; then
  fail "Expected direct IP egress bypassing proxy to fail on --internal network"
fi
pass "Direct egress bypassing proxy failed on --internal network"

echo "=== 6. Verify --allow-domain escape hatch and wildcard rejection ==="

if "${PROXY_CTL}" up --name "${EXTRA_PROXY}" --internal-network "${TEST_INTERNAL_NET}" --egress-network "${TEST_EGRESS_NET}" --allow-domain '*' >/dev/null 2>&1; then
  fail "Expected --allow-domain '*' to be rejected"
fi
if "${PROXY_CTL}" up --name "${EXTRA_PROXY}" --internal-network "${TEST_INTERNAL_NET}" --egress-network "${TEST_EGRESS_NET}" --allow-domain '*.example.com' >/dev/null 2>&1; then
  fail "Expected --allow-domain '*.example.com' to be rejected"
fi
if "${PROXY_CTL}" up --name "${EXTRA_PROXY}" --internal-network "${TEST_INTERNAL_NET}" --egress-network "${TEST_EGRESS_NET}" --allow-domain '1.1.1.1' >/dev/null 2>&1; then
  fail "Expected --allow-domain '1.1.1.1' to be rejected"
fi
pass "--allow-domain rejected wildcards and IP literals"

"${PROXY_CTL}" up \
  --name "${EXTRA_PROXY}" \
  --internal-network "${TEST_INTERNAL_NET}" \
  --egress-network "${TEST_EGRESS_NET}" \
  --image "${PROXY_IMAGE}" \
  --allow-domain example.com

status_extra="$(run_in_sandbox "${EXTRA_PROXY}" 'curl -sS -o /dev/null -w "%{http_code}" --max-time 15 https://example.com')"
[ "${status_extra}" = "200" ] || fail "Expected --allow-domain example.com to return HTTP 200, got '${status_extra}'"
pass "--allow-domain example.com permitted https://example.com (HTTP ${status_extra})"

# Another non-allowlisted domain stays blocked even on the extra proxy.
if run_in_sandbox "${EXTRA_PROXY}" 'curl -fsS --max-time 10 https://example.org >/dev/null 2>&1'; then
  fail "Expected non-allowlisted domain example.org to remain blocked"
fi
pass "Other non-allowlisted domain (example.org) remained blocked"

# Base proxy was unaffected by the ephemeral session proxy.
if run_in_sandbox "${BASE_PROXY}" 'curl -fsS --max-time 10 https://example.com >/dev/null 2>&1'; then
  fail "Expected base proxy to still block example.com"
fi
pass "Base proxy remained unaffected by per-session --allow-domain"

echo "=== All org-sandbox Plan 01 smoke tests passed ==="
