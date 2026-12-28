#!/usr/bin/env bash
set -euo pipefail

BASE_ALLOWLIST="/etc/egress-proxy/allowlist.base.txt"
EXTRA_FILE="/run/egress-proxy/extra-domains.txt"
RENDERED_ALLOWLIST="/tmp/allowlist.rendered.txt"
SQUID_CONF="/tmp/squid.conf"

: > "${RENDERED_ALLOWLIST}"

# Load version-controlled base allowlist (strip comments and blank lines).
while IFS= read -r line || [ -n "${line}" ]; do
  cleaned="$(printf '%s' "${line}" | sed 's/#.*//' | tr -d '[:space:]')"
  if [ -n "${cleaned}" ]; then
    /usr/local/bin/validate-domain.sh "${cleaned}" >> "${RENDERED_ALLOWLIST}"
  fi
done < "${BASE_ALLOWLIST}"

# Load optional per-session extra domains from env var (comma or whitespace separated).
if [ -n "${EXTRA_ALLOWED_DOMAINS:-}" ]; then
  normalized_extra="$(printf '%s' "${EXTRA_ALLOWED_DOMAINS}" | tr ',;' '  ')"
  for domain in ${normalized_extra}; do
    /usr/local/bin/validate-domain.sh "${domain}" >> "${RENDERED_ALLOWLIST}"
  done
fi

# Load optional per-session extra domains from read-only runtime file if mounted.
if [ -f "${EXTRA_FILE}" ]; then
  while IFS= read -r line || [ -n "${line}" ]; do
    cleaned="$(printf '%s' "${line}" | sed 's/#.*//' | tr -d '[:space:]')"
    if [ -n "${cleaned}" ]; then
      /usr/local/bin/validate-domain.sh "${cleaned}" >> "${RENDERED_ALLOWLIST}"
    fi
  done < "${EXTRA_FILE}"
fi

# Deduplicate rendered allowlist.
sort -u "${RENDERED_ALLOWLIST}" -o "${RENDERED_ALLOWLIST}"

cp /etc/egress-proxy/squid.conf.template "${SQUID_CONF}"

# Validate Squid syntax before starting.
squid -k parse -f "${SQUID_CONF}"

exec squid -N -f "${SQUID_CONF}"
