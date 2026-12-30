---
name: standalone-package-release
description: Read when releasing partytime or another standalone package repo.
---

# Standalone package releases

A standalone package repo publishes one npm package and has a `develop` branch.
Partytime is that repo. org-shared is not: it publishes from `main` only
(**org-packages-release**).

## Channels

A merge into `develop` publishes `X.Y.Z-staging.N` on the npm dist-tag `staging`
when `src/`, `package.json`, or the lockfile changed since the newest tag. N is
one higher than the highest existing `vX.Y.Z-staging.*` tag for that X.Y.Z, or 0.

A merge of `develop` into `main` publishes `X.Y.Z` on the dist-tag `latest` when
those paths changed since the newest stable `vX.Y.Z` tag.

CI chooses the version, writes it into `package.json` for the publish only, tags
the commit, and creates the GitHub release. CI does not commit the version bump.
The reviewed commit keeps the `version` the pull request set.

## Version

The floor is the highest of `package.json`, the newest stable tag, and the npm
`latest` version.

Leave `version` unchanged for a patch. The published version is the next patch
of the floor.

Set `version` in the pull request for a minor or a major, and only to a version
above that floor. That version is what publishes, as `X.Y.Z-staging.0` from
`develop` and then `X.Y.Z` from `main`.

## Stable release

From a clean `develop` that matches `origin/develop`, the operator runs
`./scripts/publish/open-release-pr.sh`. It opens the pull request into `main`
and does not merge. The operator merges that pull request with a merge commit;
agents do not merge it.

Write `release-notes/X.Y.Z.md` on
`develop` first when that text should be the GitHub release body. When the file
is missing, the release uses generated notes. A notes-only commit does not
publish a prerelease.

After the stable publish, bump `podverse-partytime` in the Podverse monorepo.

## Trusted publisher

`repository.url` is `git+https://github.com/podverse/partytime.git`. npm checks
provenance against it. The operator registers `.github/workflows/publish.yml`
as the trusted publisher before the first publish from CI.

## Do not

- Do not run `npm publish`.
- Do not push `develop` or `main`.
- Do not add a script that publishes from a laptop or pushes those branches.
