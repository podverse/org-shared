#!/usr/bin/env bash
set -euo pipefail

# Ensure standard writable user directories exist when running with --read-only
# and tmpfs mounts over /tmp, /home/agent/.cache, .config, .local, .npm.
mkdir -p \
  /tmp \
  "${XDG_CACHE_HOME:-/home/agent/.cache}" \
  "${XDG_CONFIG_HOME:-/home/agent/.config}/opencode" \
  "${XDG_DATA_HOME:-/home/agent/.local/share}/opencode" \
  "${npm_config_cache:-/home/agent/.npm}" \
  2>/dev/null || true

exec "$@"
