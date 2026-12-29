#!/usr/bin/env bash
# Assemble the org-operator core rules from llm/rules/ into a single OpenCode global AGENTS.md.
# Used both by sandbox/image/build.sh (baked into org-sandbox containers) and optionally on the
# host (default output: ~/.config/opencode/AGENTS.md) so non-consumer repos inherit core org
# operator rules without requiring an org-shared git submodule.
set -euo pipefail

SCRIPT_DIR="$(cd -P "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RULES_DIR="${SCRIPT_DIR}/rules"
OUT="${HOME:-/tmp}/.config/opencode/AGENTS.md"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --out)
      OUT="$2"
      shift 2
      ;;
    -h | --help)
      echo "Usage: $0 [--out <path>]"
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 2
      ;;
  esac
done

CORE_RULES=(
  "agent-github-identity.mdc"
  "fish-operator-commands.mdc"
  "public-repo-no-secrets.mdc"
  "operator-only-git-operations.mdc"
  "branch-naming.mdc"
)

mkdir -p "$(dirname "${OUT}")"
tmp="$(mktemp "${OUT}.XXXXXX")"
trap 'rm -f "${tmp}"' EXIT

{
  printf '%s\n\n' "# Org-wide operator core rules (generated from org-shared/llm/rules)"
  for rule in "${CORE_RULES[@]}"; do
    src="${RULES_DIR}/${rule}"
    if [[ ! -f "${src}" ]]; then
      echo "Missing core rule: ${src}" >&2
      exit 1
    fi
    # Strip leading YAML frontmatter block if present.
    awk '
      NR == 1 && $0 == "---" { in_fm = 1; next }
      in_fm && $0 == "---" { in_fm = 0; next }
      !in_fm { print }
    ' "${src}"
    printf '\n'
  done
} > "${tmp}"

mv "${tmp}" "${OUT}"
chmod 0644 "${OUT}"
printf '%s\n' "Wrote ${#CORE_RULES[@]} core rules to ${OUT}"
