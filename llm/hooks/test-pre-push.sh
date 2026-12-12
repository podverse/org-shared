#!/usr/bin/env bash
# Runs refuse_protected_push against a table of pre-push stdin lines.
set -euo pipefail

here="$(cd -P "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck disable=SC1091
source "${here}/pre-push-protected.sh"

failures=0

run_status() {
  local input="$1"
  set +e
  (
    refuse_protected_push <<<"${input}" >/dev/null
  )
  local status=$?
  set -e
  printf '%s' "${status}"
}

expect() {
  local want="$1"
  local input="$2"
  local label="$3"
  local got
  got="$(run_status "${input}")"
  if [[ "${got}" != "${want}" ]]; then
    printf 'fail: %s (want %s, got %s)\n' "${label}" "${want}" "${got}" >&2
    failures=$((failures + 1))
  fi
}

sha="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
zero="0000000000000000000000000000000000000000"

expect 11 "refs/heads/fix/x ${sha} refs/heads/develop ${sha}" "refspec develop"
expect 11 "refs/heads/fix/x ${sha} refs/heads/main ${sha}" "refspec main"
expect 11 "refs/heads/fix/x ${sha} refs/heads/staging ${sha}" "refspec staging"
expect 11 "refs/heads/fix/x ${sha} refs/heads/master ${sha}" "refspec master"
expect 11 "refs/heads/main ${zero} refs/heads/main ${sha}" "delete main"
expect 0 "refs/heads/fix/x ${sha} refs/heads/fix/x ${sha}" "feature branch"
expect 10 "refs/tags/v1.2.3 ${sha} refs/tags/v1.2.3 ${sha}" "tag only"
expect 0 "" "empty stdin"
expect 0 "refs/tags/v1.2.3 ${sha} refs/tags/v1.2.3 ${sha}
refs/heads/fix/x ${sha} refs/heads/fix/x ${sha}" "tag and feature"

if [[ "${failures}" -ne 0 ]]; then
  printf '%s check(s) failed\n' "${failures}" >&2
  exit 1
fi

printf 'pre-push ref checks passed\n'
