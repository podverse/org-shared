#!/usr/bin/env bash
# Fixture check for link-global-abc-skills.sh. Uses a temp HOME and temp store only.
set -euo pipefail

here="$(cd -P "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source_script="${here}/../link-global-abc-skills.sh"

if [[ ! -f "${source_script}" ]]; then
  printf '%s\n' 'link-global-abc-skills.sh is missing next to test/.' >&2
  exit 1
fi

fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

base="$(mktemp -d)"
trap 'rm -rf "${base}"' EXIT

store="${base}/store"
fake_home="${base}/home"
mkdir -p "${store}/skills/abcarchive" "${store}/skills/other" "${fake_home}"
cp "${source_script}" "${store}/link-global-abc-skills.sh"
chmod +x "${store}/link-global-abc-skills.sh"
printf '%s\n' '---' > "${store}/skills/abcarchive/SKILL.md"
printf '%s\n' '---' > "${store}/skills/other/SKILL.md"

HOME="${fake_home}" "${store}/link-global-abc-skills.sh" >/dev/null

link="${fake_home}/.agents/skills/abcarchive"
[[ -L "${link}" ]] || fail 'missing abcarchive symlink'
want="$(cd -P "${store}/skills/abcarchive" && pwd)"
[[ "$(readlink "${link}")" == "${want}" ]] || fail 'abcarchive symlink target mismatch'
[[ ! -e "${fake_home}/.agents/skills/other" ]] || fail 'non-abc skill was linked'

stale="${fake_home}/.agents/skills/abcdeployrun"
ln -s "${store}/skills/abcdeployrun" "${stale}"
HOME="${fake_home}" "${store}/link-global-abc-skills.sh" >/dev/null
[[ ! -L "${stale}" ]] || fail 'stale org-shared skill link was not removed'
[[ -L "${link}" ]] || fail 'valid link was removed with stale links'

rm "${link}"
mkdir "${link}"
set +e
HOME="${fake_home}" "${store}/link-global-abc-skills.sh" >/dev/null 2>&1
status=$?
set -e
[[ "${status}" -ne 0 ]] || fail 'conflicting directory did not fail the script'

printf '%s\n' 'link-global-abc-skills ok'
