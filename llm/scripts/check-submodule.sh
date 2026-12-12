#!/usr/bin/env bash
# Fail when this repo records an org-shared commit and the checkout disagrees.
# A repo that does not record org-shared exits 0.
set -euo pipefail

root="$(git rev-parse --show-toplevel 2>/dev/null || true)"
if [[ -z "${root}" ]]; then
  printf '%s\n' 'check-submodule: not inside a git checkout.' >&2
  exit 1
fi
cd "${root}"

if ! git rev-parse --verify --quiet HEAD:org-shared >/dev/null; then
  exit 0
fi

recorded="$(git rev-parse HEAD:org-shared)"

if ! git -C org-shared rev-parse --verify --quiet HEAD >/dev/null; then
  printf '%s\n' 'org-shared is not checked out. From the repo root: git submodule update --init --recursive' >&2
  exit 1
fi

checkout="$(git -C org-shared rev-parse HEAD)"
if [[ "${recorded}" == "${checkout}" ]]; then
  exit 0
fi

if git -C org-shared merge-base --is-ancestor "${checkout}" "${recorded}"; then
  printf '%s\n' 'org-shared is behind the commit this repo records. From the repo root: git submodule update --init --recursive' >&2
  exit 1
fi

if git -C org-shared merge-base --is-ancestor "${recorded}" "${checkout}"; then
  printf '%s\n' 'org-shared is ahead of the commit this repo records. Leave the checkout. Update the pointer when that is the task.' >&2
  exit 1
fi

printf '%s\n' 'org-shared and the commit this repo records have diverged.' >&2
exit 1
