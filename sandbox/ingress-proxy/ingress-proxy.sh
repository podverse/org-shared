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
FORWARDS=()
MULTI_FORWARD_SCRIPT=$(cat <<'MULTI_EOF'
pids=""
trap 'kill $pids 2>/dev/null || true' TERM INT EXIT
for spec in $INGRESS_FORWARDS; do
  listen="${spec%%:*}"
  target="${spec#*:}"
  socat "TCP-LISTEN:${listen},bind=0.0.0.0,reuseaddr,fork" "TCP:${INGRESS_TARGET_HOST}:${target},keepalive" &
  pids="$pids $!"
done
wait
MULTI_EOF
)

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
  --forward <listen>:<target>         Repeatable multi-port forward (same target host); publishes
                                      each listen port on 127.0.0.1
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
      --forward)
        FORWARDS+=("$2")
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
  validate_hostname "--name" "${CONTAINER_NAME}"
  validate_hostname "--target-host" "${TARGET_HOST}"

  local multi=0
  local expected_ports=()
  local forward_env=""
  if [ "${#FORWARDS[@]}" -gt 0 ]; then
    multi=1
    local spec listen target
    for spec in "${FORWARDS[@]}"; do
      if [[ "${spec}" != *:* ]]; then
        echo "Error: --forward must be <listen>:<target> (got '${spec}')" >&2
        exit 1
      fi
      listen="${spec%%:*}"
      target="${spec#*:}"
      validate_port "--forward listen" "${listen}"
      validate_port "--forward target" "${target}"
      expected_ports+=("${listen}")
      forward_env="${forward_env} ${listen}:${target}"
    done
    forward_env="${forward_env# }"
  else
    if [ -z "${TARGET_PORT}" ]; then
      echo "Error: --target-port is required" >&2
      exit 1
    fi
    if [ -z "${LISTEN_PORT}" ]; then
      LISTEN_PORT="${TARGET_PORT}"
    fi
    validate_port "--target-port" "${TARGET_PORT}"
    validate_port "--listen-port" "${LISTEN_PORT}"
    expected_ports+=("${LISTEN_PORT}")
  fi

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
  )
  if [ "${multi}" = "1" ]; then
    run_args+=(--memory=128m --pids-limit=256 --entrypoint /bin/sh)
  else
    run_args+=(--pids-limit=64)
  fi
  run_args+=(
    --label "org.podverse.sandbox.ingress=1"
    --label "org.podverse.sandbox.target=${TARGET_HOST}"
  )
  local port
  for port in "${expected_ports[@]}"; do
    run_args+=(--label "org.podverse.sandbox.port=${port}")
  done

  if [ "${multi}" = "1" ]; then
    run_args+=(
      -e "INGRESS_TARGET_HOST=${TARGET_HOST}"
      -e "INGRESS_FORWARDS=${forward_env}"
    )
  else
    run_args+=(
      -e "LISTEN_PORT=${LISTEN_PORT}"
      -e "TARGET_HOST=${TARGET_HOST}"
      -e "TARGET_PORT=${TARGET_PORT}"
    )
  fi

  if [ "${PUBLISH_HOST_PORT}" = "true" ]; then
    for port in "${expected_ports[@]}"; do
      run_args+=(--publish "127.0.0.1:${port}:${port}")
    done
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

  local image_args=()
  if [ "${multi}" = "1" ]; then
    image_args=("${IMAGE_NAME}" -c "${MULTI_FORWARD_SCRIPT}")
  else
    image_args=("${IMAGE_NAME}")
  fi

  if ! docker "${run_args[@]}" "${image_args[@]}" >/dev/null; then
    docker rm -f "${CONTAINER_NAME}" >/dev/null 2>&1 || true
    exit 1
  fi

  # Attach to the --internal sandbox network so the relay can reach only the
  # target sandbox container while Docker publishes the localhost ports via the
  # dedicated ingress bridge network.
  if ! docker network connect "${INTERNAL_NETWORK}" "${CONTAINER_NAME}"; then
    docker rm -f "${CONTAINER_NAME}" >/dev/null 2>&1 || true
    exit 1
  fi

  # Verify the relay stays running and (when publishing) Docker activated every 127.0.0.1:<port>.
  local i
  local all_published=0
  local published=""
  for i in $(seq 1 20); do
    if ! docker inspect -f '{{.State.Running}}' "${CONTAINER_NAME}" 2>/dev/null | grep -qx true; then
      echo "Ingress proxy failed to start. Logs:" >&2
      docker logs "${CONTAINER_NAME}" >&2 || true
      docker rm -f "${CONTAINER_NAME}" >/dev/null 2>&1 || true
      exit 1
    fi
    if [ "${PUBLISH_HOST_PORT}" != "true" ]; then
      all_published=1
      break
    fi
    all_published=1
    for port in "${expected_ports[@]}"; do
      published="$(docker port "${CONTAINER_NAME}" "${port}/tcp" 2>/dev/null || true)"
      if ! printf '%s\n' "${published}" | grep -qx "127.0.0.1:${port}"; then
        all_published=0
        break
      fi
    done
    if [ "${all_published}" = "1" ]; then
      break
    fi
    sleep 0.25
  done

  if [ "${PUBLISH_HOST_PORT}" = "true" ] && [ "${all_published}" != "1" ]; then
    echo "Ingress proxy '${CONTAINER_NAME}' did not activate all requested 127.0.0.1 port mappings." >&2
    docker logs "${CONTAINER_NAME}" >&2 || true
    docker rm -f "${CONTAINER_NAME}" >/dev/null 2>&1 || true
    exit 1
  fi

  if [ "${multi}" = "1" ]; then
    echo "Ingress proxy '${CONTAINER_NAME}' is forwarding ${#expected_ports[@]} localhost ports -> ${TARGET_HOST}"
  elif [ "${PUBLISH_HOST_PORT}" = "true" ]; then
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
