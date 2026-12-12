#!/usr/bin/env bash
# Link shared guidance from this store into the consumer that contains it.
#
# Run from the consumer repo root. The store is the directory that holds this script.
# The consumer must contain .cursor. The store must contain MARKER and must sit inside
# the consumer checkout, so every symlink target stays inside the workspace.
#
# Links flat rules/*.mdc except org-shared-load.mdc into .cursor/rules, each
# skills/<name> directory that contains SKILL.md into .agents/skills, and each regular
# file in prompts/ except .gitkeep into .cursor/prompts. A destination that already
# exists and is not a symlink is left unchanged and reported as a conflict.
# A symlink under .cursor/rules, .cursor/skills, .agents/skills, or .cursor/prompts whose
# target contains llm-guidance (the previous store path) or this store's path is removed
# when this run did not link it or keep it as a conflict. Other files stay in place.
# Does not edit hooks.json or .cursorignore.
# Exits 1 when a requirement is missing or any conflict was recorded. Exits 0 otherwise.
set -euo pipefail

shopt -s nullglob

STORE="$(cd -P "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONSUMER="$(pwd -P)"

if [[ ! -d "${CONSUMER}/.cursor" ]]; then
  printf '%s\n' 'Run link-into-consumer.sh from the consumer repo root.' >&2
  exit 1
fi

if [[ ! -f "${STORE}/MARKER" ]]; then
  printf '%s\n' 'The guidance marker is missing.' >&2
  exit 1
fi

case "${STORE}" in
  "${CONSUMER}"/*) ;;
  *)
    printf '%s\n' 'The guidance store must be inside this checkout.' >&2
    exit 1
    ;;
esac

store_rel="${STORE#"${CONSUMER}/"}"
conflict=0
remembered=""

mkdir -p .cursor/rules .cursor/prompts .agents/skills

remember() {
  remembered="${remembered}|${1}|"
}

link_item() {
  local dest="$1"
  local target="$2"
  if [[ -L "${dest}" ]]; then
    ln -sfn "${target}" "${dest}"
    printf '%s\n' "link: ${dest}"
  elif [[ -e "${dest}" ]]; then
    printf '%s\n' "conflict: ${dest}"
    conflict=1
  else
    ln -sfn "${target}" "${dest}"
    printf '%s\n' "link: ${dest}"
  fi
  remember "${dest}"
}

for src in "${STORE}"/rules/*.mdc; do
  base="$(basename "${src}")"
  if [[ "${base}" == "org-shared-load.mdc" ]]; then
    continue
  fi
  if [[ -d "${src}" ]]; then
    continue
  fi
  link_item ".cursor/rules/${base}" "../../${store_rel}/rules/${base}"
done

for skill_dir in "${STORE}"/skills/*/; do
  name="$(basename "${skill_dir}")"
  if [[ ! -f "${skill_dir}/SKILL.md" ]]; then
    continue
  fi
  link_item ".agents/skills/${name}" "../../${store_rel}/skills/${name}"
done

for src in "${STORE}"/prompts/*; do
  base="$(basename "${src}")"
  if [[ "${base}" == ".gitkeep" ]]; then
    continue
  fi
  if [[ -L "${src}" || ! -f "${src}" ]]; then
    continue
  fi
  link_item ".cursor/prompts/${base}" "../../${store_rel}/prompts/${base}"
done

for dir in .cursor/rules .cursor/skills .cursor/prompts .agents/skills; do
  if [[ ! -d "${dir}" ]]; then
    continue
  fi
  for entry in "${dir}"/*; do
    if [[ ! -L "${entry}" ]]; then
      continue
    fi
    target="$(readlink "${entry}")"
    case "${target}" in
      *llm-guidance*|*/"${store_rel}"/*|*/"${store_rel}") ;;
      *) continue ;;
    esac
    case "${remembered}" in
      *"|${entry}|"*) continue ;;
    esac
    rm -- "${entry}"
    printf '%s\n' "remove: ${entry}"
  done
done

if [[ "${conflict}" -ne 0 ]]; then
  exit 1
fi
