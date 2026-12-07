# Ship the restructure to alpha and the stores

Written 2026-12-06. Re-check every SHA, tag, and pin before acting. Do not treat the
numbers below as still current.

## End state

- Podverse alpha (`podverse-alpha` in `k.podcastdj.com`) is Healthy on a new
  `5.6.0-staging.N` image set built from current `develop`.
- MetaBoost alpha (`metaboost-alpha` in `metaboost.cc`) is Healthy on a new
  `0.1.16-staging.N` image set built from current `develop`.
- Podverse Next (`com.podverse.app.next`) has a new iOS TestFlight build and a new
  Android Play draft, both from that same Podverse `develop`. Profile is EAS `beta`.
  Not production. Not the old Podverse store listing.

Beta and production are not stood up. Do not promote `main`, run
`sync-staging-to-main.sh`, bump the version, or use `PROFILE=production`.

## What is already on develop

Both products record `org-shared` (not `llm-guidance`). The shared corpus lives in
`org-shared/dev-env`. `@podverse/org-tokens@0.1.0` is on npm. Podverse alpha is
pinned at `5.6.0-staging.26`. MetaBoost alpha is pinned at `0.1.16-staging.4`.
Root versions are `5.6.0` and `0.1.16`.

Image Dockerfiles do not copy `org-shared`. The token CSS path is a relative
`node_modules/@podverse/org-tokens/...` path, and both lockfiles hoist that package
to the repo root. **Publish (staging)** has already built both image sets. Do not
publish either product again for this set.

## Order

| Plan | File | Wait for |
| --- | --- | --- |
| 01 | completed: `../../completed/ship-alpha/01-podverse-release-notes.md` | nothing |
| 02 | completed: `../../completed/ship-alpha/02-metaboost-release-notes.md` | nothing |
| 03 | completed: `../../completed/ship-alpha/03-pr-labeler.md` | nothing |
| 04 | completed: `../../completed/ship-alpha/04-podverse-alpha.md` | 01 merged to `develop` |
| 05 | completed: `../../completed/ship-alpha/05-metaboost-alpha.md` | 02 merged to `develop` |
| 06 | `06-podverse-stores.md` | 01 merged to `develop` |

01 through 05 are done. 06 is the remaining prompt. It can start now.

## Before the first prompt

Both primary checkouts are on `develop` and show ` M org-shared` because the
folder is behind the recorded commit. From **Root**, then **Metaboost Root**:

```bash
git submodule update --init --recursive
```

A store build refuses that dirty line. Publish (staging) does not read the
checkout, but fix it first anyway.

## How a pasted prompt runs

The agent for that prompt may commit, push the named branch, open one pull request
into `develop`, and merge with a merge commit. No force, no squash. `--admin` is
allowed only when the required check `validate` was never reported. Stop when
`validate` is failing.

Plans 01 and 02 may comment `/test` on that prompt's pull request only, then wait
for `validate`. That is the app-build proof (token CSS included). Do not comment
`/test` on any other pull request.

Plans 04 and 05 may run the publish script and the GitOps pin those plans name.
They may not wipe data, delete a PVC, reset a database, change a third-party image
tag, or promote `main`.

Plan 06 does not run EAS from the agent shell. The commands prompt in the terminal.

## Not this set

- org-shared-later plans 05, 06, and 07. Their gates are still closed.
- `make link` and `make local_env_setup`. Local corpus only. Not required to ship.
- Closing issue 614, archiving `podverse/agent-tools`, and removing old worktrees.
- F-Droid and other Android stores.
- MetaBoost Postgres 19. The base image is `postgres:19.0`. Alpha data is still a Postgres
  18 cluster, so plan 05 leaves the db overlay at `18.3`. The upgrade is Phase 3 of
  `metaboost/.llm/plans/active/metaboost-alpha-deploy-catchup.md`. Do not set that `newTag`
  to `19.0` from this set.
- Podverse's database server is already `postgres:19.0` (upgraded 2026-12-04). Plan 04
  leaves the other third-party tags. The ones still older than the base are listed in
  `../alpha-runtime-images.md`.
