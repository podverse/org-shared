---
name: org-packages-release
description: Read when changing a package under packages/ or a dependency on @podverse/org-*.
---

# Org package releases

Packages under `packages/` publish to npm when a pull request merges into `main`.
One workflow, `.github/workflows/publish-org-packages.yml`, publishes every package.
Do not add a per-package workflow or a release script.

## Version

Leave `version` unchanged for a patch. CI publishes the next patch of the version
on npm and pushes the tag `org-<package>-vX.Y.Z`. It does not commit that bump.

Set `version` only for a minor or a major, and only to a version above the one on
npm. In the same pull request, update every workspace dependency range so it allows
that version. That edit publishes the dependent package too.

Do not tag, and do not run `npm publish`.

## New package

Every `package.json` under `packages/` has `publishConfig.access` `public` and a
`repository` with `"url": "git+https://github.com/podverse/org-shared.git"` and
`directory` set to its folder. npm checks provenance against that URL.

The publish job has no npm token. Before the pull request that adds a package merges,
the operator registers the package on npm with `publish-org-packages.yml` as its
trusted publisher.

## Consumers

Podverse and MetaBoost depend on each `@podverse/org-*` package with a caret range
(`^0.1.0`). A minor or major outside that range moves on the grouped Renovate pull
request for `@podverse/org-*`, or on a product pull request that raises the range after
the org-shared publish has finished. A `file:` link into this repo is not a release.

## Trunk

org-shared has no `develop` branch. A merge into `main` publishes the stable version.
There is no `staging` dist-tag. The ruleset
[`.github/rulesets/org-shared-main.json`](/.github/rulesets/org-shared-main.json)
requires the `check` job on `main`. A standalone package repo that has `develop`
follows **standalone-package-release**.
