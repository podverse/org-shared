#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

IMAGE_NAME="${INGRESS_PROXY_IMAGE:-org-sandbox-ingress-proxy:local}"
CONTAINER_NAME="${INGRESS_PROXY_NAME:-}"
INTERNAL_NETWORK="${SANDBOX_INTERNAL_NETWORK:-podverse_sandbox_internal}"
INGRESS_NETWORK="${SANDBOX_INGRESS_NETWORK:-podverse_sandbox_ingress}"
MEMORY_LIMIT="${INGRESS_PROXY_MEMORY:-64m}"
TARGET_HOST=""
TARGET_PORT=""
LISTEN_PORT=""
SESSION_ID=""
PUBLISH_HOST_PORT=true
ADD_HOST=""

usage() {
  cat <<'EOF'
Usage: ingress-proxy.sh <command> [options]

Commands:
  build                               Build the ingress proxy OCI image
  up [options]                        Ensure networks exist and start a per-session TCP ingress relay
  down --name <container>             Stop and remove an ingress proxy container
  status --name <container>           Show ingress proxy container status

Options for 'up':
  --name <container>                  Session-specific container name (required)
  --target-host <container>           Target sandbox container hostname on internal network (required)
  --target-port <port>                Target OpenCode port inside the sandbox container (required)
  --listen-port <port>                Localhost port to publish on 127.0.0.1 (default: --target-port)
  --session-id <id>                   Optional session ID label
  --internal-network <name>           Internal (--internal) Docker network name
                                      (default: podverse_sandbox_internal)
  --ingress-network <name>            Dedicated ingress Docker bridge network name
                                      (default: podverse_sandbox_ingress)
  --image <image>                     Ingress proxy image tag
                                      (default: org-sandbox-ingress-proxy:local)
EOF
}

validate_port() {
  local name="$1"
  local value="$2"
  if ! [[ "${value}" =~ ^[0-9]+$ ]] || [ "${value}" -lt 1024 ] || [ "${value}" -gt 65535 ]; then
    echo "Error: ${name} must be an integer between 1024 and 65535 (got '${value}')" >&2
    exit 1
  fi
}

validate_hostname() {
  local name="$1"
  local value="$2"
  if [ -z "${value}" ] || [ "${#value}" -gt 128 ] || ! [[ "${value}" =~ ^[A-Za-z0-9][A-Za-z0-9_.-]*$ ]]; then
    echo "Error: ${name} must be a valid container name (got '${value}')" >&2
    exit 1
  fi
}

cmd_build() {
  echo "Building ${IMAGE_NAME}..."
  docker build -t "${IMAGE_NAME}" "${SCRIPT_DIR}"
}

ensure_networks() {
  if ! docker network inspect "${INTERNAL_NETWORK}" >/dev/null 2>&1; then
    docker network create --internal "${INTERNAL_NETWORK}" >/dev/null
  fi
  if ! docker network inspect "${INGRESS_NETWORK}" >/dev/null 2>&1; then
    docker network create "${INGRESS_NETWORK}" >/dev/null
  fi
}

cmd_up() {
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --name)
        CONTAINER_NAME="$2"
        shift 2
        ;;
      --target-host)
        TARGET_HOST="$2"
        shift 2
        ;;
      --target-port)
        TARGET_PORT="$2"
        shift 2
        ;;
      --listen-port)
        LISTEN_PORT="$2"
        shift 2
        ;;
      --session-id)
        SESSION_ID="$2"
        shift 2
        ;;
      --internal-network)
        INTERNAL_NETWORK="$2"
        shift 2
        ;;
      --ingress-network)
        INGRESS_NETWORK="$2"
        shift 2
        ;;
      --image)
        IMAGE_NAME="$2"
        shift 2
        ;;
      --no-publish)
        PUBLISH_HOST_PORT=false
        shift
        ;;
      --add-host)
        ADD_HOST="$2"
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

  if [ -z "${CONTAINER_NAME}" ]; then
    echo "Error: --name is required" >&2
    exit 1
  fi
  if [ -z "${TARGET_HOST}" ]; then
    echo "Error: --target-host is required" >&2
    exit 1
  fi
  if [ -z "${TARGET_PORT}" ]; then
    echo "Error: --target-port is required" >&2
    exit 1
  fi
  if [ -z "${LISTEN_PORT}" ]; then
    LISTEN_PORT="${TARGET_PORT}"
  fi

  validate_hostname "--name" "${CONTAINER_NAME}"
  validate_hostname "--target-host" "${TARGET_HOST}"
  validate_port "--target-port" "${TARGET_PORT}"
  validate_port "--listen-port" "${LISTEN_PORT}"

  ensure_networks

  # Replace any stale ingress proxy with the exact same session-scoped name.
  docker rm -f "${CONTAINER_NAME}" >/dev/null 2>&1 || true

  local run_args=(
    run -d
    --name "${CONTAINER_NAME}"
    --network "${INGRESS_NETWORK}"
    --cap-drop=ALL
    --security-opt=no-new-privileges:true
    --read-only
    --memory="${MEMORY_LIMIT}"
    --pids-limit=64
    --label "org.podverse.sandbox.ingress=1"
    --label "org.podverse.sandbox.target=${TARGET_HOST}"
    --label "org.podverse.sandbox.port=${LISTEN_PORT}"
    -e "LISTEN_PORT=${LISTEN_PORT}"
    -e "TARGET_HOST=${TARGET_HOST}"
    -e "TARGET_PORT=${TARGET_PORT}"
  )

  if [ "${PUBLISH_HOST_PORT}" = "true" ]; then
    run_args+=(--publish "127.0.0.1:${LISTEN_PORT}:${LISTEN_PORT}")
  fi

  if [ -n "${ADD_HOST}" ]; then
    if [ "${ADD_HOST}" != "host.docker.internal:host-gateway" ]; then
      echo "Error: --add-host only supports host.docker.internal:host-gateway" >&2
      exit 1
    fi
    run_args+=(--add-host "${ADD_HOST}")
  fi

  if [ -n "${SESSION_ID}" ]; then
    run_args+=(--label "org.podverse.sandbox.session=${SESSION_ID}")
  fi

  if ! docker "${run_args[@]}" "${IMAGE_NAME}" >/dev/null; then
    docker rm -f "${CONTAINER_NAME}" >/dev/null 2>&1 || true
    exit 1
  fi

  # Attach to the --internal sandbox network so the relay can reach only the
  # target sandbox container while Docker publishes the localhost port via the
  # dedicated ingress bridge network.
  if ! docker network connect "${INTERNAL_NETWORK}" "${CONTAINER_NAME}"; then
    docker rm -f "${CONTAINER_NAME}" >/dev/null 2>&1 || true
    exit 1
  fi

  # Verify the relay stays running and (when publishing) Docker activated 127.0.0.1:<port>.
  local i
  local published=""
  for i in $(seq 1 20); do
    if ! docker inspect -f '{{.State.Running}}' "${CONTAINER_NAME}" 2>/dev/null | grep -qx true; then
      echo "Ingress proxy failed to start. Logs:" >&2
      docker logs "${CONTAINER_NAME}" >&2 || true
      docker rm -f "${CONTAINER_NAME}" >/dev/null 2>&1 || true
      exit 1
    fi
    if [ "${PUBLISH_HOST_PORT}" != "true" ]; then
      break
    fi
    published="$(docker port "${CONTAINER_NAME}" "${LISTEN_PORT}/tcp" 2>/dev/null || true)"
    if printf '%s\n' "${published}" | grep -qx "127.0.0.1:${LISTEN_PORT}"; then
      break
    fi
    sleep 0.25
  done

  if [ "${PUBLISH_HOST_PORT}" = "true" ] && ! printf '%s\n' "${published}" | grep -qx "127.0.0.1:${LISTEN_PORT}"; then
    echo "Ingress proxy '${CONTAINER_NAME}' did not activate 127.0.0.1:${LISTEN_PORT} port publishing." >&2
    docker logs "${CONTAINER_NAME}" >&2 || true
    docker rm -f "${CONTAINER_NAME}" >/dev/null 2>&1 || true
    exit 1
  fi

  if [ "${PUBLISH_HOST_PORT}" = "true" ]; then
    echo "Ingress proxy '${CONTAINER_NAME}' is forwarding 127.0.0.1:${LISTEN_PORT} -> ${TARGET_HOST}:${TARGET_PORT}"
  else
    echo "Relay '${CONTAINER_NAME}' is forwarding ${INTERNAL_NETWORK}:${LISTEN_PORT} -> ${TARGET_HOST}:${TARGET_PORT}"
  fi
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

  if [ -z "${CONTAINER_NAME}" ]; then
    echo "Error: --name is required" >&2
    exit 1
  fi

  docker rm -f "${CONTAINER_NAME}" >/dev/null 2>&1 || true
  echo "Stopped ingress proxy '${CONTAINER_NAME}'"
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

  if [ -z "${CONTAINER_NAME}" ]; then
    echo "Error: --name is required" >&2
    exit 1
  fi

  docker ps -a --filter "name=^/${CONTAINER_NAME}$" --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}\t{{.Image}}'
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
  -h|--help)
    usage
    ;;
  *)
    echo "Unknown command: ${command}" >&2
    usage >&2
    exit 1
    ;;
esac
