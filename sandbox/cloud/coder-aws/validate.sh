#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if command -v tofu >/dev/null 2>&1; then
  TOOL=tofu
elif command -v terraform >/dev/null 2>&1; then
  TOOL=terraform
else
  echo "validate.sh requires OpenTofu (tofu) or Terraform (terraform) on PATH" >&2
  exit 1
fi

for dir in "${SCRIPT_DIR}" "${SCRIPT_DIR}/bootstrap"; do
  echo "==> ${dir}"
  (
    cd "${dir}"
    "${TOOL}" fmt -check -recursive
    "${TOOL}" init -backend=false -input=false
    "${TOOL}" validate
  )
done
