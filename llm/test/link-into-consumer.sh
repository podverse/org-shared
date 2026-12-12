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

# store_rel is the store path inside the consumer: org-shared/llm, or llm when the
# consumer is org-shared itself.
make_consumer() {
  local base
  local store_rel="$1"
  base="$(mktemp -d)"
  temps+=("${base}")
  CONSUMER="${base}/consumer"
  STORE_REL="${store_rel}"
  STORE="${CONSUMER}/${store_rel}"
  mkdir -p "${STORE}/rules" "${STORE}/skills" "${STORE}/prompts"
  mkdir -p "${CONSUMER}/.cursor/rules" "${CONSUMER}/.cursor/skills" "${CONSUMER}/.cursor/prompts"
  cp "${source_script}" "${STORE}/link-into-consumer.sh"
  chmod +x "${STORE}/link-into-consumer.sh"
}

run_link() {
  set +e
  run_out="$(cd "${CONSUMER}" && "./${STORE_REL}/link-into-consumer.sh" 2>&1)"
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

seed_samples() {
  printf '%s\n' 'org-shared' > "${STORE}/MARKER"
  printf '%s\n' 'alpha body' > "${STORE}/rules/alpha.mdc"
  mkdir -p "${STORE}/skills/beta"
  printf '%s\n' 'beta body' > "${STORE}/skills/beta/SKILL.md"
  printf '%s\n' 'gamma body' > "${STORE}/prompts/gamma.md"
}

expect_samples() {
  local prefix="../../${STORE_REL}"
  expect_link '.cursor/rules/alpha.mdc' "${prefix}/rules/alpha.mdc"
  expect_link '.agents/skills/beta' "${prefix}/skills/beta"
  expect_link '.cursor/prompts/gamma.md' "${prefix}/prompts/gamma.md"
}

# 1. Store at org-shared/llm inside a consumer. Marker plus one rule, one skill, one prompt.
make_consumer 'org-shared/llm'
seed_samples
run_link
if [[ "${run_status}" -ne 0 ]]; then
  fail "case 1 expected exit 0, got ${run_status}: ${run_out}"
fi
expect_samples

# 2. Consumer is org-shared, so the store is llm/.
make_consumer 'llm'
seed_samples
run_link
if [[ "${run_status}" -ne 0 ]]; then
  fail "case 2 expected exit 0, got ${run_status}: ${run_out}"
fi
expect_samples

# 3. A normal file at the destination is a conflict and stays in place.
make_consumer 'llm'
printf '%s\n' 'org-shared' > "${STORE}/MARKER"
printf '%s\n' 'from store' > "${STORE}/rules/alpha.mdc"
printf '%s\n' 'known text' > "${CONSUMER}/.cursor/rules/alpha.mdc"
run_link
if [[ "${run_status}" -ne 1 ]]; then
  fail "case 3 expected exit 1, got ${run_status}: ${run_out}"
fi
if ! printf '%s\n' "${run_out}" | grep -F -x 'conflict: .cursor/rules/alpha.mdc' >/dev/null; then
  fail "case 3 missing conflict line: ${run_out}"
fi
got="$(cat "${CONSUMER}/.cursor/rules/alpha.mdc")"
if [[ "${got}" != 'known text' ]]; then
  fail "case 3 changed the existing file: ${got}"
fi
if [[ -L "${CONSUMER}/.cursor/rules/alpha.mdc" ]]; then
  fail 'case 3 replaced the existing file with a symlink'
fi

# 4. A stale llm-guidance symlink, and a stale link at the store path, are removed.
#    A symlink that does not point at either stays.
for store_rel in 'org-shared/llm' 'llm'; do
  make_consumer "${store_rel}"
  printf '%s\n' 'org-shared' > "${STORE}/MARKER"
  ln -s '../../llm-guidance/rules/old.mdc' "${CONSUMER}/.cursor/rules/old.mdc"
  ln -s "../../${store_rel}/rules/gone.mdc" "${CONSUMER}/.cursor/rules/gone.mdc"
  ln -s '../../repo-only/keep.mdc' "${CONSUMER}/.cursor/rules/keep.mdc"
  run_link
  if [[ "${run_status}" -ne 0 ]]; then
    fail "case 4 ${store_rel} expected exit 0, got ${run_status}: ${run_out}"
  fi
  if [[ -L "${CONSUMER}/.cursor/rules/old.mdc" || -e "${CONSUMER}/.cursor/rules/old.mdc" ]]; then
    fail "case 4 ${store_rel} left the llm-guidance symlink in place"
  fi
  if [[ -L "${CONSUMER}/.cursor/rules/gone.mdc" || -e "${CONSUMER}/.cursor/rules/gone.mdc" ]]; then
    fail "case 4 ${store_rel} left the stale store symlink in place"
  fi
  if [[ ! -L "${CONSUMER}/.cursor/rules/keep.mdc" ]]; then
    fail "case 4 ${store_rel} removed a symlink outside the store"
  fi
done

# 5. No marker means no symlink.
make_consumer 'org-shared/llm'
printf '%s\n' 'alpha body' > "${STORE}/rules/alpha.mdc"
run_link
if [[ "${run_status}" -ne 1 ]]; then
  fail "case 5 expected exit 1, got ${run_status}: ${run_out}"
fi
if [[ -L "${CONSUMER}/.cursor/rules/alpha.mdc" || -e "${CONSUMER}/.cursor/rules/alpha.mdc" ]]; then
  fail 'case 5 created a symlink without a marker'
fi

# 6. A skill links under .agents/skills. A stale .cursor/skills store link is removed.
make_consumer 'llm'
seed_samples
mkdir -p "${CONSUMER}/.cursor/skills"
ln -s '../../llm/skills/beta' "${CONSUMER}/.cursor/skills/beta"
run_link
if [[ "${run_status}" -ne 0 ]]; then
  fail "case 6 expected exit 0, got ${run_status}: ${run_out}"
fi
expect_link '.agents/skills/beta' '../../llm/skills/beta'
if [[ -L "${CONSUMER}/.cursor/skills/beta" || -e "${CONSUMER}/.cursor/skills/beta" ]]; then
  fail 'case 6 left the .cursor/skills store link in place'
fi
