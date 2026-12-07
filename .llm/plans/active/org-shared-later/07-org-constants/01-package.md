# 01 — `@podverse/org-constants`

org-shared only. Worktree on `feature/org-constants`, pull request into `main`. Do not
commit on `main`. Do not push `main`.

Start only after the operator names a value that passes the gate in
[07-org-constants.md](../07-org-constants.md). Re-read both copies of that value on
`origin/develop` before editing. If they differ, stop. Do not pick one.

Do not edit Podverse or MetaBoost. Do not tag or publish. Merging the pull request
publishes the package. See `org-packages-release`.

Before the pull request is merged, the operator registers `@podverse/org-constants` on
npm with `.github/workflows/publish-org-packages.yml` as its trusted publisher. The
publish job has no npm token.

## Package

Create `packages/constants` as `@podverse/org-constants` version `0.1.0`, license
`AGPL-3.0-only`, `"type": "module"`, Node `>=24`. It is a workspace under the root
`packages/*` glob.

No runtime dependencies. Do not depend on `@podverse/org-tokens`. Do not import React.

Build with `tsc` to `dist`, the same shape as `packages/tokens`. `exports` is `types`
plus `default` pointing at `dist`. `files` is `["dist"]`. `sideEffects` is false.

Copy `publishConfig` (`"access": "public"`) from `packages/react-web/package.json`. Add
`repository` with `"type": "git"`, `"url": "git+https://github.com/podverse/org-shared.git"`,
and `"directory": "packages/constants"`. npm checks provenance against that URL. Run
`npm install` from the org-shared root and commit `package-lock.json`.

`src/index.ts` exports the one value, with the name both repos already use when those
names match. When the names differ, export the name the index records and have each
adoption re-export it under the local name. Do not export a second copy under both
names from this package.

A Vitest test asserts the exported value equals the string or list you read from both
repos. No other tests.

`README.md` states the gate: organization-wide values only, theme ids stay in
`@podverse/org-tokens`, and product constants stay in each product's helpers. Do not
add this package to the `org-shared-design-layers` skill.

## Publish

Do not add a publish workflow or a release script. `.github/workflows/publish-org-packages.yml`
publishes every package under `packages/` when the pull request merges into `main`.
Leave `version` at `0.1.0`. CI publishes that version because it is not on npm yet, then
pushes the tag `org-constants-v0.1.0`.

Do not tag or publish by hand.

## Done when

`packages/constants` builds and its test passes locally. The pull request into `main` is
open.

After the merge, CI publishes. Wait until `npm view @podverse/org-constants@0.1.0 version`
prints `0.1.0` before starting plan 02 or 03.
