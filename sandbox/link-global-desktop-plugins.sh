#!/usr/bin/env bash
# Link the org-shared OpenCode Desktop GUI plugins into ~/.config/opencode/plugins.
# Run once per computer from the org-shared checkout. OpenCode Desktop loads immediate plugin
# package directories from the global plugins directory in every session.
set -euo pipefail

shopt -s nullglob

STORE="$(cd -P "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PLUGIN_STORE="${STORE}/desktop-plugins"
CONFIG_HOME="${XDG_CONFIG_HOME:-${HOME:?HOME is not set}/.config}"
DEST="${CONFIG_HOME}/opencode/plugins"
conflict=0
count=0
linked=""

mkdir -p "${DEST}"

for plugin_dir in "${PLUGIN_STORE}"/*/; do
  if [[ ! -f "${plugin_dir}/plugin.toml" ]]; then
    continue
  fi
  name="$(basename "${plugin_dir}")"
  target="$(cd -P "${plugin_dir}" && pwd)"
  link="${DEST}/${name}"
  if [[ -e "${link}" && ! -L "${link}" ]]; then
    printf '%s\n' "conflict: ${link}" >&2
    conflict=1
    continue
  fi
  ln -sfn "${target}" "${link}"
  linked="${linked}|${name}|"
  count=$((count + 1))
done

for entry in "${DEST}"/*; do
  [[ -L "${entry}" ]] || continue
  name="$(basename "${entry}")"
  case "${linked}" in
    *"|${name}|"*) continue ;;
  esac
  target="$(readlink "${entry}")"
  target_dir="$(cd -P "$(dirname "${target}")" 2>/dev/null && pwd || true)"
  if [[ -n "${target_dir}" ]]; then
    target="${target_dir}/$(basename "${target}")"
  fi
  case "${target}" in
    "${PLUGIN_STORE}"/*)
      rm -- "${entry}"
      printf '%s\n' "remove: ${entry}"
      ;;
  esac
done

printf '%s\n' "Linked ${count} org-shared OpenCode desktop plugins into ${DEST}"
if [[ "${conflict}" -ne 0 ]]; then
  exit 1
fi
