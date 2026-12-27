#!/usr/bin/env bash
# Link the explicit-only org-shared abc* workflow skills into ~/.agents/skills.
# Run once per computer from the org-shared checkout. OpenCode loads ~/.agents/skills in
# every session, including repositories that are not org-shared consumers and future ones.
# A repository's own .agents/skills link takes precedence over a global link with the same ID.
set -euo pipefail

shopt -s nullglob

STORE="$(cd -P "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEST="${HOME:?HOME is not set}/.agents/skills"
conflict=0
count=0

mkdir -p "${DEST}"

for skill_dir in "${STORE}"/skills/abc*/; do
  if [[ ! -f "${skill_dir}/SKILL.md" ]]; then
    continue
  fi
  name="$(basename "${skill_dir}")"
  target="$(cd -P "${skill_dir}" && pwd)"
  link="${DEST}/${name}"
  if [[ -e "${link}" && ! -L "${link}" ]]; then
    printf '%s\n' "conflict: ${link}" >&2
    conflict=1
    continue
  fi
  ln -sfn "${target}" "${link}"
  count=$((count + 1))
done

printf '%s\n' "Linked ${count} org-shared ABC skills into ${DEST}"
if [[ "${conflict}" -ne 0 ]]; then
  exit 1
fi
