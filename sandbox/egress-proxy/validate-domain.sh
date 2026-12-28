#!/usr/bin/env bash
set -euo pipefail

# Strict domain validator for --allow-domain.
# Accepts a single explicit FQDN (e.g. feeds.example.org), outputs lowercase.
# Rejects wildcards (*), leading/trailing dots (.example.com), IPv4/IPv6 literals,
# schemes, paths, ports, whitespace, and single-label hostnames (e.g. localhost).

if [ "$#" -ne 1 ]; then
  echo "Usage: validate-domain.sh <hostname>" >&2
  exit 1
fi

raw="$1"
host="$(printf '%s' "${raw}" | tr '[:upper:]' '[:lower:]')"

if [ -z "${host}" ]; then
  echo "Invalid domain: empty string" >&2
  exit 1
fi

if [ "${#host}" -gt 253 ]; then
  echo "Invalid domain '${raw}': exceeds 253 characters" >&2
  exit 1
fi

# Reject whitespace, wildcards, schemes, paths, ports, IPv6 brackets, or leading/trailing dots.
if [[ "${host}" == *"*"* ]] || [[ "${host}" == *"/"* ]] || [[ "${host}" == *":"* ]] \
  || [[ "${host}" == *"["* ]] || [[ "${host}" == *"]"* ]] || [[ "${host}" == *"@"* ]] \
  || [[ "${host}" == *"?"* ]] || [[ "${host}" == *"#"* ]] \
  || [[ "${host}" =~ [[:space:]] ]]; then
  echo "Invalid domain '${raw}': wildcards, schemes, ports, paths, and IPv6 literals are not allowed" >&2
  exit 1
fi

if [[ "${host}" == .* ]] || [[ "${host}" == *. ]] || [[ "${host}" == *..* ]]; then
  echo "Invalid domain '${raw}': leading, trailing, or consecutive dots are not allowed" >&2
  exit 1
fi

if [[ "${host}" != *.* ]]; then
  echo "Invalid domain '${raw}': must be a fully qualified domain name (contain at least one dot)" >&2
  exit 1
fi

IFS='.' read -r -a labels <<< "${host}"
label_count="${#labels[@]}"

if [ "${label_count}" -lt 2 ]; then
  echo "Invalid domain '${raw}': must have at least two labels" >&2
  exit 1
fi

for label in "${labels[@]}"; do
  if [ -z "${label}" ] || [ "${#label}" -gt 63 ]; then
    echo "Invalid domain '${raw}': label '${label}' has invalid length" >&2
    exit 1
  fi
  if ! [[ "${label}" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?$ ]]; then
    echo "Invalid domain '${raw}': label '${label}' contains invalid characters" >&2
    exit 1
  fi
done

# TLD must be alphabetic (>= 2 chars) or punycode (xn--...), which also rejects all IPv4 literals.
tld="${labels[$((label_count - 1))]}"
if ! [[ "${tld}" =~ ^[a-z]{2,}$ ]] && ! [[ "${tld}" =~ ^xn--[a-z0-9-]{2,}$ ]]; then
  echo "Invalid domain '${raw}': IP literals and numeric TLDs are not allowed" >&2
  exit 1
fi

printf '%s\n' "${host}"
