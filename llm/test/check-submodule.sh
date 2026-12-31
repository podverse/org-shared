#!/usr/bin/env bash
# Temp git repos only. Leaves this checkout unchanged.
set -euo pipefail

# Use each temp repo's own .git, not an inherited sandbox worktree GIT_* pointer.
unset GIT_DIR GIT_COMMON_DIR GIT_WORK_TREE

here="$(cd -P "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
script="${here}/../scripts/check-submodule.sh"
temps=()

cleanup() {
  local i=0
  while [[ "${i}" -lt "${#temps[@]}" ]]; do
    rm -rf "${temps[${i}]}"
    i=$((i + 1))
  done
}
trap cleanup EXIT

fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

new_repo() {
  local dir
  dir="$(mktemp -d)"
  temps+=("${dir}")
  git -C "${dir}" init -q
  git -C "${dir}" config user.email 'submodule-test@example.com'
  git -C "${dir}" config user.name 'submodule-test'
  printf '%s\n' "$1" > "${dir}/marker"
  git -C "${dir}" add marker
  git -C "${dir}" commit -q -m "$2"
  printf '%s\n' "${dir}"
}

if [[ ! -f "${script}" ]]; then
  fail 'check-submodule.sh is missing'
fi

plain="$(new_repo 'plain' 'plain')"
if ! (cd "${plain}" && bash "${script}"); then
  fail 'a repo with no org-shared gitlink should pass'
fi

sub="$(new_repo 'one' 'sub one')"
second="$(git -C "${sub}" rev-parse HEAD)"
printf '%s\n' 'two' > "${sub}/marker"
git -C "${sub}" add marker
git -C "${sub}" commit -q -m 'sub two'
tip="$(git -C "${sub}" rev-parse HEAD)"

main="$(mktemp -d)"
temps+=("${main}")
git -C "${main}" init -q
git -C "${main}" config user.email 'submodule-test@example.com'
git -C "${main}" config user.name 'submodule-test'
git -C "${main}" -c protocol.file.allow=always submodule add -q "${sub}" org-shared
git -C "${main}" commit -q -m 'add org-shared'
if ! (cd "${main}" && bash "${script}"); then
  fail 'a matching submodule checkout should pass'
fi

git -C "${main}/org-shared" checkout -q "${second}"
if (cd "${main}" && bash "${script}"); then
  fail 'a checkout behind the recorded commit should fail'
fi

git -C "${main}" -c protocol.file.allow=always submodule update -q --init
printf '%s\n' 'three' > "${main}/org-shared/marker"
git -C "${main}/org-shared" add marker
git -C "${main}/org-shared" commit -q -m 'ahead'
if (cd "${main}" && bash "${script}"); then
  fail 'a checkout ahead of the recorded commit should fail'
fi

if [[ "${tip}" != "$(git -C "${main}" rev-parse HEAD:org-shared)" ]]; then
  fail 'the recorded gitlink changed during the test'
fi

printf '%s\n' 'check-submodule.sh ok'
