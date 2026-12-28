#!/usr/bin/env bash
set -euo pipefail

BUNDLED_PLUGINS="${ORG_SANDBOX_BUNDLED_PLUGINS:-/usr/local/share/org-sandbox/opencode/plugins}"
PLUGIN_CONFIG_DIR="${XDG_CONFIG_HOME:-/home/agent/.config}/opencode/plugins"

# Ensure standard writable user directories exist when running with --read-only
# and tmpfs mounts over /tmp, /home/agent/.cache, .config, .local, .npm.
mkdir -p \
  /tmp \
  "${XDG_CACHE_HOME:-/home/agent/.cache}" \
  "${XDG_CONFIG_HOME:-/home/agent/.config}/opencode" \
  "${XDG_DATA_HOME:-/home/agent/.local/share}/opencode" \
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

exec "$@"
