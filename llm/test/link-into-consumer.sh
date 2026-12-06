#!/usr/bin/env bash
# Fixture check for link-into-consumer.sh. Uses a temp consumer and a temp store only.
set -euo pipefail

here="$(cd -P "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source_script="${here}/../link-into-consumer.sh"
temps=()

if [[ ! -f "${source_script}" ]]; then
  printf '%s\n' 'link-into-consumer.sh is missing next to test/.' >&2
  exit 1
fi

cleanup() {
  local i=0
  while [[ "${i}" -lt "${#temps[@]}" ]]; do
    rm -rf "${temps[${i}]}"
    i=$((i + 1))
  done
}
trap cleanup EXIT

fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

make_consumer() {
  local base
  base="$(mktemp -d)"
  temps+=("${base}")
  CONSUMER="${base}/consumer"
  STORE="${CONSUMER}/llm-guidance"
  mkdir -p "${STORE}/rules" "${STORE}/skills" "${STORE}/prompts"
  mkdir -p "${CONSUMER}/.cursor/rules" "${CONSUMER}/.cursor/skills" "${CONSUMER}/.cursor/prompts"
  cp "${source_script}" "${STORE}/link-into-consumer.sh"
  chmod +x "${STORE}/link-into-consumer.sh"
}

run_link() {
  set +e
  run_out="$(cd "${CONSUMER}" && ./llm-guidance/link-into-consumer.sh 2>&1)"
  run_status=$?
  set -e
}

expect_link() {
  local dest="$1"
  local want="$2"
  local got
  if [[ ! -L "${CONSUMER}/${dest}" ]]; then
    fail "missing symlink ${dest}"
  fi
  got="$(readlink "${CONSUMER}/${dest}")"
  if [[ "${got}" != "${want}" ]]; then
    fail "readlink ${dest}: got ${got} want ${want}"
  fi
  if [[ ! -e "${CONSUMER}/${dest}" ]]; then
    fail "target missing for ${dest}"
  fi
}

# 1. Marker plus one rule, one skill, and one prompt.
make_consumer
printf '%s\n' 'llm-guidance' > "${STORE}/MARKER"
printf '%s\n' 'alpha body' > "${STORE}/rules/alpha.mdc"
mkdir -p "${STORE}/skills/beta"
printf '%s\n' 'beta body' > "${STORE}/skills/beta/SKILL.md"
printf '%s\n' 'gamma body' > "${STORE}/prompts/gamma.md"
run_link
if [[ "${run_status}" -ne 0 ]]; then
  fail "case 1 expected exit 0, got ${run_status}: ${run_out}"
fi
expect_link '.cursor/rules/alpha.mdc' '../../llm-guidance/rules/alpha.mdc'
expect_link '.cursor/skills/beta' '../../llm-guidance/skills/beta'
expect_link '.cursor/prompts/gamma.md' '../../llm-guidance/prompts/gamma.md'

# 2. A normal file at the destination is a conflict and stays in place.
make_consumer
printf '%s\n' 'llm-guidance' > "${STORE}/MARKER"
printf '%s\n' 'from store' > "${STORE}/rules/alpha.mdc"
printf '%s\n' 'known text' > "${CONSUMER}/.cursor/rules/alpha.mdc"
run_link
if [[ "${run_status}" -ne 1 ]]; then
  fail "case 2 expected exit 1, got ${run_status}: ${run_out}"
fi
if ! printf '%s\n' "${run_out}" | grep -F -x 'conflict: .cursor/rules/alpha.mdc' >/dev/null; then
  fail "case 2 missing conflict line: ${run_out}"
fi
got="$(cat "${CONSUMER}/.cursor/rules/alpha.mdc")"
if [[ "${got}" != 'known text' ]]; then
  fail "case 2 changed the existing file: ${got}"
fi
if [[ -L "${CONSUMER}/.cursor/rules/alpha.mdc" ]]; then
  fail 'case 2 replaced the existing file with a symlink'
fi

# 3. A stale llm-guidance symlink is removed when the store has no matching file.
make_consumer
printf '%s\n' 'llm-guidance' > "${STORE}/MARKER"
ln -s '../../llm-guidance/rules/old.mdc' "${CONSUMER}/.cursor/rules/old.mdc"
run_link
if [[ "${run_status}" -ne 0 ]]; then
  fail "case 3 expected exit 0, got ${run_status}: ${run_out}"
fi
if [[ -L "${CONSUMER}/.cursor/rules/old.mdc" || -e "${CONSUMER}/.cursor/rules/old.mdc" ]]; then
  fail 'case 3 left the stale symlink in place'
fi

# 4. No marker means no symlink.
make_consumer
printf '%s\n' 'alpha body' > "${STORE}/rules/alpha.mdc"
run_link
if [[ "${run_status}" -ne 1 ]]; then
  fail "case 4 expected exit 1, got ${run_status}: ${run_out}"
fi
if [[ -L "${CONSUMER}/.cursor/rules/alpha.mdc" || -e "${CONSUMER}/.cursor/rules/alpha.mdc" ]]; then
  fail 'case 4 created a symlink without a marker'
fi
