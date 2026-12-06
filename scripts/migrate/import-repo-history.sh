#!/usr/bin/env bash
# Merge another repo's history into org-shared under <subdir>. Does not push.
set -euo pipefail

if [ "$#" -ne 2 ]; then
  echo "Usage: ./scripts/migrate/import-repo-history.sh <source-git-url> <subdir>" >&2
  exit 1
fi

SOURCE="$1"
SUBDIR="${2%/}"

case "$SUBDIR" in
  "" | /* | . | .. | ../* | */.. | */../*)
    echo "Subdir must be a relative path inside org-shared (got: $2)." >&2
    exit 1
    ;;
esac

if ! git filter-repo --version >/dev/null 2>&1; then
  echo "git-filter-repo is not installed." >&2
  echo "It is in the org-shared flake. Run 'direnv reload' in this repo, or install it:" >&2
  echo "  nix profile install nixpkgs#git-filter-repo" >&2
  echo "  brew install git-filter-repo" >&2
  exit 1
fi

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

branch="$(git branch --show-current)"
if [ "$branch" != "main" ]; then
  echo "Import runs on main (current: $branch)." >&2
  exit 1
fi

if [ -n "$(git status --porcelain)" ]; then
  echo "Working tree is not clean." >&2
  exit 1
fi

if [ -e "$SUBDIR" ]; then
  echo "$SUBDIR already exists in org-shared." >&2
  exit 1
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

git clone --no-local "$SOURCE" "$TMP/source"
git -C "$TMP/source" filter-repo --to-subdirectory-filter "$SUBDIR"

git fetch --no-tags "$TMP/source" HEAD
git merge --allow-unrelated-histories --no-edit \
  -m "Import $(basename "${SOURCE%.git}") history into ${SUBDIR}/." FETCH_HEAD

echo "Imported ${SOURCE} into ${SUBDIR}/."
echo "Push with: git push origin main"
