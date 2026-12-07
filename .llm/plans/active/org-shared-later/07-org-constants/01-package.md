# 01 — `@podverse/org-constants`

org-shared only. Worktree on `feature/org-constants`, pull request into `main`. Do not
commit on `main`. Do not push `main`.

Start only after the operator names a value that passes the gate in
[07-org-constants.md](../07-org-constants.md). Re-read both copies of that value on
`origin/develop` before editing. If they differ, stop. Do not pick one.

Do not edit Podverse or MetaBoost. Do not publish the npm tag in this plan. After
the pull request is merged, give the operator the release commands and stop.

## Package

Create `packages/constants` as `@podverse/org-constants` version `0.1.0`, license
`AGPL-3.0-only`, `"type": "module"`, Node `>=24`. It is a workspace under the root
`packages/*` glob.

No runtime dependencies. Do not depend on `@podverse/org-tokens`. Do not import React.

Build with `tsc` to `dist`, the same shape as `packages/tokens`. `exports` is `types`
plus `default` pointing at `dist`. `files` is `["dist"]`. `sideEffects` is false.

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

Add `.github/workflows/publish-org-constants.yml` by copying
`.github/workflows/publish-org-tokens.yml`. Trigger on tag `org-constants-v*`. Publish
`@podverse/org-constants` from `packages/constants`. Leave the tokens workflow as it is.

Add `scripts/publish/release-constants.sh` by copying `scripts/publish/release.sh`. It
reads `packages/constants/package.json`, tags `org-constants-vX.Y.Z`, and prints the
push commands. Keep `release.sh` limited to `@podverse/org-tokens`.

Do not run either script. Do not push a tag.

## Done when

`packages/constants` builds and its test passes locally. The pull request into `main` is open. The operator
has the release commands below and the tag is not pushed.

Operator, from the **Org Shared Root** tab, after the pull request is merged. The release
script may commit on `main` and this push is that ship step:

```bash
./scripts/publish/release-constants.sh 0.1.0
git push origin main
git push origin org-constants-v0.1.0
```

Wait until `npm view @podverse/org-constants@0.1.0 version` prints `0.1.0` before
starting plan 02 or 03.
