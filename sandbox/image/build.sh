#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VERSION="$(tr -d '[:space:]' < "${SCRIPT_DIR}/VERSION")"

IMAGE_REPO="${IMAGE_REPO:-ghcr.io/podverse/org-sandbox}"
LOCAL_TAG="${LOCAL_TAG:-org-sandbox:local}"
AGENT_UID="${AGENT_UID:-$(id -u)}"
AGENT_GID="${AGENT_GID:-$(id -g)}"
OPENCODE_VERSION="${OPENCODE_VERSION:-latest}"
PLAYWRIGHT_VERSION="${PLAYWRIGHT_VERSION:-1.66.1}"
INSTALL_CURSOR_CLI="${INSTALL_CURSOR_CLI:-false}"
CURSOR_CLI_INSTALL_CMD="${CURSOR_CLI_INSTALL_CMD:-}"
PLATFORM="${PLATFORM:-}"
PUSH="${PUSH:-0}"
EXTRA_TAGS="${EXTRA_TAGS:-}"

# macOS staff GID (20) collides with Debian 'dialout' (20); default to 1000 if < 100.
if [ "${AGENT_GID}" -lt 100 ]; then
  AGENT_GID=1000
fi
if [ "${AGENT_UID}" -lt 100 ]; then
  AGENT_UID=1000
fi

build_args=(
  --build-arg "SANDBOX_VERSION=${VERSION}"
  --build-arg "AGENT_UID=${AGENT_UID}"
  --build-arg "AGENT_GID=${AGENT_GID}"
  --build-arg "OPENCODE_VERSION=${OPENCODE_VERSION}"
  --build-arg "PLAYWRIGHT_VERSION=${PLAYWRIGHT_VERSION}"
  --build-arg "INSTALL_CURSOR_CLI=${INSTALL_CURSOR_CLI}"
  --build-arg "CURSOR_CLI_INSTALL_CMD=${CURSOR_CLI_INSTALL_CMD}"
)

platform_args=()
if [ -n "${PLATFORM}" ]; then
  platform_args+=(--platform "${PLATFORM}")
fi

ORG_SHARED_ROOT="$(cd -P "${SCRIPT_DIR}/../.." && pwd)"
CORE_RULES_STAGE="${SCRIPT_DIR}/core-AGENTS.md"
trap 'rm -f "${CORE_RULES_STAGE}"' EXIT
bash "${ORG_SHARED_ROOT}/llm/build-global-core-rules.sh" --out "${CORE_RULES_STAGE}"

if [ "${PUSH}" = "1" ]; then
  if [ -z "${EXTRA_TAGS}" ]; then
    echo "PUSH=1 requires EXTRA_TAGS (space-separated image tags)" >&2
    exit 2
  fi
  read -r -a tags <<< "${EXTRA_TAGS}"
  tag_args=()
  for tag in "${tags[@]}"; do
    tag_args+=(-t "${IMAGE_REPO}:${tag}")
  done
  echo "Building and pushing org-sandbox image (version=${VERSION}, uid=${AGENT_UID}, gid=${AGENT_GID}, playwright=${PLAYWRIGHT_VERSION}, tags=${EXTRA_TAGS})..."
  docker buildx build --push "${platform_args[@]}" "${build_args[@]}" "${tag_args[@]}" "${SCRIPT_DIR}"
else
  echo "Building org-sandbox image (version=${VERSION}, uid=${AGENT_UID}, gid=${AGENT_GID}, playwright=${PLAYWRIGHT_VERSION})..."
  docker build "${platform_args[@]}" "${build_args[@]}" -t "${LOCAL_TAG}" -t "${IMAGE_REPO}:${VERSION}" "${SCRIPT_DIR}"
  echo "Built: ${LOCAL_TAG} and ${IMAGE_REPO}:${VERSION}"
fi
