#!/bin/sh
set -eu

validate_port() {
  name="$1"
  value="$2"
  case "${value}" in
    ''|*[!0-9]*)
      echo "Error: ${name} must be an integer between 1024 and 65535" >&2
      exit 1
      ;;
  esac
  if [ "${value}" -lt 1024 ] || [ "${value}" -gt 65535 ]; then
    echo "Error: ${name} must be between 1024 and 65535 (got ${value})" >&2
    exit 1
  fi
}

validate_host() {
  value="$1"
  if [ -z "${value}" ] || [ "${#value}" -gt 128 ]; then
    echo "Error: TARGET_HOST must be a non-empty container hostname (<= 128 chars)" >&2
    exit 1
  fi
  if ! printf '%s' "${value}" | grep -Eq '^[A-Za-z0-9][A-Za-z0-9_.-]*$'; then
    echo "Error: TARGET_HOST contains invalid characters: ${value}" >&2
    exit 1
  fi
}

LISTEN_PORT="${LISTEN_PORT:-}"
TARGET_HOST="${TARGET_HOST:-}"
TARGET_PORT="${TARGET_PORT:-${LISTEN_PORT}}"

validate_port "LISTEN_PORT" "${LISTEN_PORT}"
validate_port "TARGET_PORT" "${TARGET_PORT}"
validate_host "${TARGET_HOST}"

exec socat \
  "TCP-LISTEN:${LISTEN_PORT},bind=0.0.0.0,reuseaddr,fork" \
  "TCP:${TARGET_HOST}:${TARGET_PORT},keepalive"
