#!/usr/bin/env bash
# Tag a release of @podverse/org-tokens. Does not push.
set -euo pipefail

if [ "$#" -ne 1 ]; then
  echo "Usage: ./scripts/publish/release.sh <version>" >&2
  exit 1
fi

VERSION="$1"
if ! printf '%s' "$VERSION" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+$'; then
  echo "Version must be X.Y.Z (got: $VERSION)." >&2
  exit 1
fi

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

branch="$(git branch --show-current)"
if [ "$branch" != "main" ]; then
  echo "Release runs on main (current: $branch)." >&2
  exit 1
fi

if [ -n "$(git status --porcelain)" ]; then
  echo "Working tree is not clean." >&2
  exit 1
fi

tag="org-tokens-v${VERSION}"
if git rev-parse -q --verify "refs/tags/${tag}" >/dev/null; then
  echo "Tag ${tag} already exists." >&2
  exit 1
fi

current="$(node -p "require('./packages/tokens/package.json').version")"
if [ "$current" != "$VERSION" ]; then
  npm version "$VERSION" -w @podverse/org-tokens --no-git-tag-version
  git add packages/tokens/package.json package-lock.json
  git commit -m "Release @podverse/org-tokens ${VERSION}."
fi

git tag "$tag"
echo "Tagged ${tag}."
echo "Push with: git push origin main && git push origin ${tag}"
