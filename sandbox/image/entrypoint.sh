#!/usr/bin/env bash
set -euo pipefail

BUNDLED_PLUGINS="${ORG_SANDBOX_BUNDLED_PLUGINS:-/usr/local/share/org-sandbox/opencode/plugins}"
CORE_RULES_FILE="${ORG_SANDBOX_CORE_RULES:-/usr/local/share/org-sandbox/opencode/AGENTS.md}"
PLUGIN_CONFIG_DIR="${XDG_CONFIG_HOME:-/home/agent/.config}/opencode/plugins"
ABC_SKILLS_SOURCE="${ORG_SANDBOX_ORG_SHARED_SKILLS:-/run/org-shared/llm/skills}"
ABC_SKILLS_DEST="${HOME:-/home/agent}/.agents/skills"
WORKSPACE_DIR="${ORG_SANDBOX_WORKTREE:-/workspace}"

# Ensure standard writable user directories exist when running with --read-only
# and tmpfs mounts over /tmp, /home/agent/.cache, .config, .local, .agents, .npm.
mkdir -p \
  /tmp \
  "${XDG_CACHE_HOME:-/home/agent/.cache}" \
  "${XDG_CONFIG_HOME:-/home/agent/.config}/opencode" \
  "${XDG_DATA_HOME:-/home/agent/.local/share}/opencode" \
  "${HOME:-/home/agent}/.agents/skills" \
  "${npm_config_cache:-/home/agent/.npm}" \
  "${PLUGIN_CONFIG_DIR}" \
  2>/dev/null || true

# ~/.config is a writable tmpfs over the image, so link baked-in TUI plugins into
# the OpenCode config discovery directory at container start.
if [[ -d "${BUNDLED_PLUGINS}" ]]; then
  for plugin in "${BUNDLED_PLUGINS}"/*; do
    [[ -d "${plugin}" ]] || continue
    link="${PLUGIN_CONFIG_DIR}/$(basename "${plugin}")"
    if [[ ! -e "${link}" && ! -L "${link}" ]]; then
      ln -s "${plugin}" "${link}" 2>/dev/null || cp -R "${plugin}" "${link}"
    fi
  done
fi

# Link baked-in org-operator core rules into OpenCode's global instructions path
# so non-consumer repositories inherit core rules without needing an org-shared submodule.
CORE_RULES_LINK="${XDG_CONFIG_HOME:-/home/agent/.config}/opencode/AGENTS.md"
if [[ -f "${CORE_RULES_FILE}" && ! -e "${CORE_RULES_LINK}" && ! -L "${CORE_RULES_LINK}" ]]; then
  ln -s "${CORE_RULES_FILE}" "${CORE_RULES_LINK}" 2>/dev/null || cp "${CORE_RULES_FILE}" "${CORE_RULES_LINK}"
fi

# Link explicit-only org-shared abc* workflow skills from the read-only
# llm/skills mount into ~/.agents/skills for non-consumer repositories. The
# mount is optional: missing or unreadable mounts leave container start intact.
link_global_abc_skills() {
  local source="${ABC_SKILLS_SOURCE}"
  local source_canon
  local dest="${ABC_SKILLS_DEST}"
  local skill_dir name target link
  local linked="|"

  if [[ ! -d "${source}" || ! -r "${source}" ]]; then
    return 0
  fi
  if ! source_canon="$(cd -P "${source}" 2>/dev/null && pwd)"; then
    return 0
  fi
  if ! mkdir -p "${dest}" 2>/dev/null; then
    return 0
  fi

  shopt -s nullglob
  for skill_dir in "${source_canon}"/abc*/; do
    [[ -f "${skill_dir}/SKILL.md" ]] || continue
    name="$(basename "${skill_dir}")"
    # A repository's own .agents/skills/<name> (consumer submodule link or
    # repo-local skill) wins over the global link with the same ID.
    if [[ -e "${WORKSPACE_DIR}/.agents/skills/${name}" || -L "${WORKSPACE_DIR}/.agents/skills/${name}" ]]; then
      continue
    fi
    target="$(cd -P "${skill_dir}" 2>/dev/null && pwd)" || continue
    link="${dest}/${name}"
    if [[ -e "${link}" && ! -L "${link}" ]]; then
      printf '%s\n' "org-sandbox: keeping non-symlink skill path: ${link}" >&2
      continue
    fi
    if ln -sfn "${target}" "${link}" 2>/dev/null; then
      linked="${linked}${name}|"
    fi
  done

  # Remove stale global links into the same org-shared skills mount.
  for link in "${dest}"/abc*; do
    [[ -L "${link}" ]] || continue
    name="$(basename "${link}")"
    case "${linked}" in
      *"|${name}|"*) continue ;;
    esac
    target="$(readlink "${link}")"
    case "${target}" in
      "${source_canon}"/*) rm -f -- "${link}" ;;
    esac
  done
  shopt -u nullglob
}

link_global_abc_skills

exec "$@"
