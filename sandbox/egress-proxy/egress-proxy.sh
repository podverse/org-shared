#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VALIDATE_SCRIPT="${SCRIPT_DIR}/validate-domain.sh"

IMAGE_NAME="${EGRESS_PROXY_IMAGE:-org-sandbox-egress-proxy:local}"
IMAGE_REPO="${EGRESS_PROXY_IMAGE_REPO:-ghcr.io/podverse/org-sandbox-egress-proxy}"
PLATFORM="${PLATFORM:-}"
PUSH="${PUSH:-0}"
EXTRA_TAGS="${EXTRA_TAGS:-}"
CONTAINER_NAME="${EGRESS_PROXY_NAME:-org-sandbox-egress-proxy}"
INTERNAL_NETWORK="${SANDBOX_INTERNAL_NETWORK:-podverse_sandbox_internal}"
EGRESS_NETWORK="${SANDBOX_EGRESS_NETWORK:-podverse_sandbox_egress}"
MEMORY_LIMIT="${EGRESS_PROXY_MEMORY:-128m}"

usage() {
  cat <<'EOF'
Usage: egress-proxy.sh <command> [options]

Commands:
  build                               Build the egress proxy OCI image
  up [options]                        Ensure networks exist and start the egress proxy
  down [--name <container>]           Stop and remove the egress proxy container
  status [--name <container>]         Show proxy container status
  validate-domain <host>              Validate a domain for --allow-domain

Options for 'up':
  --name <container>                  Container name (default: org-sandbox-egress-proxy)
  --allow-domain <host>               Temporarily allow one explicit FQDN for this run
                                      (repeatable; never persisted; rejects wildcards/IPs)
  --internal-network <name>           Internal (--internal) Docker network name
                                      (default: podverse_sandbox_internal)
  --egress-network <name>             Outbound Docker bridge network name
                                      (default: podverse_sandbox_egress)
  --image <image>                     Proxy image tag (default: org-sandbox-egress-proxy:local)
EOF
}

cmd_build() {
  if [ "${PUSH}" = "1" ]; then
    if [ -z "${EXTRA_TAGS}" ]; then
      echo "PUSH=1 requires EXTRA_TAGS (space-separated image tags)" >&2
      exit 2
    fi
    read -r -a tags <<< "${EXTRA_TAGS}"
    local tag_args=()
    for tag in "${tags[@]}"; do
      tag_args+=(-t "${IMAGE_REPO}:${tag}")
    done
    local platform_args=()
    if [ -n "${PLATFORM}" ]; then
      platform_args+=(--platform "${PLATFORM}")
    fi
    echo "Building and pushing egress proxy image (tags=${EXTRA_TAGS})..."
    docker buildx build --push "${platform_args[@]}" "${tag_args[@]}" "${SCRIPT_DIR}"
  else
    echo "Building ${IMAGE_NAME}..."
    docker build -t "${IMAGE_NAME}" "${SCRIPT_DIR}"
  fi
}

ensure_networks() {
  if ! docker network inspect "${INTERNAL_NETWORK}" >/dev/null 2>&1; then
    docker network create --internal "${INTERNAL_NETWORK}" >/dev/null
  fi
  if ! docker network inspect "${EGRESS_NETWORK}" >/dev/null 2>&1; then
    docker network create "${EGRESS_NETWORK}" >/dev/null
  fi
}

cmd_up() {
  local extra_domains=()
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --name)
        CONTAINER_NAME="$2"
        shift 2
        ;;
      --allow-domain)
        if [ "$#" -lt 2 ]; then
          echo "Error: --allow-domain requires a hostname" >&2
          exit 1
        fi
        local validated
        validated="$("${VALIDATE_SCRIPT}" "$2")"
        extra_domains+=("${validated}")
        shift 2
        ;;
      --internal-network)
        INTERNAL_NETWORK="$2"
        shift 2
        ;;
      --egress-network)
        EGRESS_NETWORK="$2"
        shift 2
        ;;
      --image)
        IMAGE_NAME="$2"
        shift 2
        ;;
      -h|--help)
        usage
        exit 0
        ;;
      *)
        echo "Unknown option: $1" >&2
        usage >&2
        exit 1
        ;;
    esac
  done

  ensure_networks

  # Replace any existing container with the same name so ephemeral --allow-domain
  # never carries over from an earlier run.
  docker rm -f "${CONTAINER_NAME}" >/dev/null 2>&1 || true

  local extra_csv=""
  if [ "${#extra_domains[@]}" -gt 0 ]; then
    local IFS=,
    extra_csv="${extra_domains[*]}"
  fi

  local run_args=(
    run -d
    --name "${CONTAINER_NAME}"
    --network "${EGRESS_NETWORK}"
    --cap-drop=ALL
    --security-opt=no-new-privileges:true
    --read-only
    --tmpfs /tmp:rw,noexec,nosuid,nodev,size=16m
    --memory="${MEMORY_LIMIT}"
    --pids-limit=64
  )

  if [ -n "${extra_csv}" ]; then
    run_args+=(-e "EXTRA_ALLOWED_DOMAINS=${extra_csv}")
  fi

  docker "${run_args[@]}" "${IMAGE_NAME}" >/dev/null

  # Dual-home the proxy onto the --internal sandbox network so agent containers
  # can reach it on :3128 without having any direct route to the internet.
  docker network connect "${INTERNAL_NETWORK}" "${CONTAINER_NAME}"

  # Wait until Squid is listening on 3128 (up to 10s).
  local i
  for i in $(seq 1 40); do
    if ! docker inspect -f '{{.State.Running}}' "${CONTAINER_NAME}" 2>/dev/null | grep -qx true; then
      echo "Egress proxy failed to start. Logs:" >&2
      docker logs "${CONTAINER_NAME}" >&2 || true
      exit 1
    fi
    if docker exec "${CONTAINER_NAME}" sh -c 'test -s /tmp/squid.pid' >/dev/null 2>&1; then
      break
    fi
    sleep 0.25
  done

  echo "Egress proxy '${CONTAINER_NAME}' is running on ${INTERNAL_NETWORK}:3128"
}

cmd_down() {
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --name)
        CONTAINER_NAME="$2"
        shift 2
        ;;
      *)
        echo "Unknown option: $1" >&2
        exit 1
        ;;
    esac
  done

  docker rm -f "${CONTAINER_NAME}" >/dev/null 2>&1 || true
  echo "Stopped egress proxy '${CONTAINER_NAME}'"
}

cmd_status() {
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --name)
        CONTAINER_NAME="$2"
        shift 2
        ;;
      *)
        echo "Unknown option: $1" >&2
        exit 1
        ;;
    esac
  done

  docker ps -a --filter "name=^/${CONTAINER_NAME}$" --format 'table {{.Names}}\t{{.Status}}\t{{.Image}}'
}

if [ "$#" -lt 1 ]; then
  usage >&2
  exit 1
fi

command="$1"
shift

case "${command}" in
  build)
    cmd_build "$@"
    ;;
  up)
    cmd_up "$@"
    ;;
  down)
    cmd_down "$@"
    ;;
  status)
    cmd_status "$@"
    ;;
  validate-domain)
    exec "${VALIDATE_SCRIPT}" "$@"
    ;;
  -h|--help)
    usage
    ;;
  *)
    echo "Unknown command: ${command}" >&2
    usage >&2
    exit 1
    ;;
esac
