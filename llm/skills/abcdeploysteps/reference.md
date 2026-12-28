# `abcdeploysteps`

The operator is asking for a deploy checklist, not for the agent to deploy. Investigate, warn,
and write the steps. Do not run publish, push, EAS, Argo, kubectl apply, or `cli.py ship`.

Automated deploys use **abcpodversemetaboostalphadeploy**, which drives
`scripts/alpha-deploy/cli.py preflight` and then `cli.py ship`. `abcdeployrun` is retired;
use the CLI/skill instead of a separate Podverse-only agent workflow.

## Repo

The second word is the repo. The third word is the environment.

- `abcdeploysteps podverse alpha`
- `abcdeploysteps metaboost alpha`

If either word is missing, ask for both and stop. Do not infer the repo from the workspace.
Do not assume alpha. Then follow only that repo's section below.

Only **alpha** is in use. `beta` and `production` have no cluster or overlay: say they are not
stood up and stop. Do not promote `main`, use `PROFILE=production`, or run EAS production.

## Alpha facts

- **Podverse** GitOps namespace `podverse-alpha` in `k.podcastdj.com`; hosts
  `alpha.podcastdj.com`, `api-alpha.podcastdj.com`, `management.alpha.podcastdj.com`,
  `management-api.alpha.podcastdj.com`. Mobile alpha is Podverse Next with EAS profile `beta`
  (`preview`). `make alpha_*` is local Docker and is never part of an alpha deploy.
- **MetaBoost** GitOps namespace `metaboost-alpha` in `metaboost.cc`; hosts
  `alpha.metaboost.cc`, `api.alpha.metaboost.cc`, `management.alpha.metaboost.cc`,
  `management-api.alpha.metaboost.cc`. No mobile lane.

## Preflight without the CLI

For a server checklist, you may run the read-only CLI report to get the same inventory:

```bash
python3 org-shared/scripts/alpha-deploy/cli.py preflight --json
```

That report lists the pinned tag, server/mobile change classification, env status, pending
migrations, owned-package warnings, and blockers. Do not run `ship` from this skill. The
checklist refuses when the report has blockers. Treat a handoff for `org-shared` or
`partytime` as a hard stop: name the package/version and the operator package-release process.

A lock behind npm alone does not stop the file unless the skill's package rule calls it a
handoff; the alpha image keeps the locked version. Never update consumer lockfiles here.

## Dirty org-shared

Podverse and MetaBoost record `org-shared` as a submodule. `git status --porcelain` prints
` M org-shared` when files inside it differ. A root stash or `git restore org-shared` does not
clear it; `git submodule update --remote` checks out the wrong commit.

From the product repo root inspect:

```bash
git rev-parse HEAD:org-shared
git -C org-shared rev-parse HEAD
git -C org-shared status --porcelain
git -C org-shared status -sb
```

- SHAs match and porcelain has paths: `git -C org-shared stash push -u -m 'org-shared before deploy'`.
  After deploy `git -C org-shared stash pop`. To discard tracked edits only:
  `git -C org-shared restore .` (never `git clean`).
- SHAs differ and porcelain is empty:
  - Checkout behind recorded commit: `git submodule update --init --recursive`.
  - Checkout ahead of recorded commit: keep commits on a branch
    (`git -C org-shared switch -c keep-org-shared` if detached), then
    `git submodule update --init --recursive`.
  - Diverged: stop and show both SHAs and `git -C org-shared log --oneline -5`.
- Do not set `submodule.org-shared.ignore`.

For the automated command the CLI handles the clean behind/behind-submodule case and blocks
other dirty states.

## What a server checklist must cover

For the product in this command, use `origin/develop` and the pinned tag from that product's
GitOps overlay (`?ref=` in `apps/<product>-alpha`):

1. **Changes** — `git log --oneline <pinned-tag>..origin/develop`, split server (apps other
   than mobile, packages, Dockerfiles, `infra/k8s/base/`) and mobile (Podverse only, last EAS
   `beta` build commit != cluster pin). Omit unchanged lanes. A docs/test/`.cursor`-only diff
   skips the product.
2. **Env** — `cli.py preflight` reports `Env:` status and clauses. Missing, stale, or
   unconfirmed required/security keys stop the pin unless the operator chooses the value in
   this conversation. Never print env values or decrypt secrets. New optional keys absent from
   base and overlay are confirm lines, not commit requirements.
3. **Migrations** — preflight reports pending `*.sql` basenames from git and the cluster's
   `linear_migration_history`; `unconfirmed` means stop. One manual migrate job per database
   applies all pending files; expected log is `Linear migration run completed.` with an
   `APPLY <file>` line each.
4. **Warnings** — do not include `bump-version.sh`, `sync-staging-to-main.sh`/`main` promote,
   `PROFILE=production`, `make mobile_eas_env_set`, third-party image tag edits, database
   reset/PVC delete, pinning a nonexistent tag, or a second paste beside EAS build/submit.
   Name them and leave them out unless the operator explicitly asks in this conversation.
5. **Secrets/env** — never print values or `ENC[` blobs.

## Server checklist template

When server changes exist and the report is clear, write
`/tmp/abcdeploysteps/<product>-alpha-<YYYYMMDD-HHMM>.md` (do not put it in git) with:

- Clear or blockers; pinned tag -> next `<X.Y.Z>-staging.N` from **Publish (staging)**
- Commits and surfaces; `Migrations:` line; `Env:` line
- **Do not** list that applies
- **Lanes** (Publish (staging) and, for Podverse, iOS/Android store builds)
- Steps in fish-safe `bash` fences (no heredoc, no `VAR=value command`, no `[[ ]]`):
  1. `git status` then `git push origin develop` (**Root**)
  2. `./scripts/publish/sync-develop-to-staging.sh` (**Root**)
  3. GitOps pin in `k.podcastdj.com` / `metaboost.cc` repo root: replace the old pin in
     `apps/<product>-alpha` for every `?ref=`, `ghcr.io/podverse/<product>/` `newTag`,
     `API_RELEASE`, `MANAGEMENT_API_RELEASE`, and `READINESS_API_EXPECTED_RELEASE`; leave
     Postgres/Valkey/ActiveMQ tags; run the version and DB-secret contract scripts; branch
     `chore/pin-<product>-alpha`; commit `Pin <product>-alpha to <tag>.`; push; open PR into
     `main`; merge. Apply any mechanical overlay env edits only for keys the report marked.
     Before any kubectl, confirm `kubectl config current-context` and
     `kubectl config view --minify -o jsonpath='{.clusters[0].cluster.server}'`; do not switch
     context. The namespace must exist. Wait for `db`/`ops` sync to the pin commit and
     Healthy, run the bootstrap job once, then pending migrate jobs (or `No pending linear
     migrations.`), wait for public apps synced and Healthy, run the four smoke curls
     (expect 200). Do not wait for `podverse-alpha-cron` Healthy. Read CronJobs whose last
     run is after the pin; a new-tag failure is a stop. Name leftover previous-tag failures
     with later schedules and leave them to the schedule. One web/management-web restart from
     the sidecar race is expected; more than one is a failure.
- Mobile steps for Podverse only when mobile changed: `make mobile_eas_ios_build` and
  `make mobile_eas_android_build` (one command per fence, profile `beta`; answers: `y` start,
  `Y` encryption, decline `expo-updates`, no Apple login with remote credentials, no new
  cert/profile/keystore). After each build FINISHED and commit matches:
  `make mobile_eas_ios_submit` or `make mobile_eas_android_submit`. `ROLLOUT=1` only when the
  operator asks. Copy prompt answers from the mobile-store-builds-on-demand rule.

Reply shape: blockers or clear; changed surfaces with a few commit subjects; `Migrations:`;
`Env:`; lanes; steps; temp file path. Do not run the steps. If the operator later says to
carry them out, that is **abcpodversemetaboostalphadeploy** / `cli.py ship` (includes migrate
jobs when pending). Still refuse EAS build/submit, database wipes, secret generation, and
`main` promotion from this command.

## MetaBoost notes

No mobile lane. Pinned tag is `?ref=` under `metaboost.cc` `apps/metaboost-alpha/`; a change
under `infra/k8s/base/` counts even without app code changes. `packages/metaboost-signing`
changes on `develop` publish the npm package while alpha images ship the monorepo copy; name
that publish, do not add a tag or `npm publish`.
