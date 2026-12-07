# 05: MetaBoost alpha images and cluster

Read `00-INDEX.md` first. Start only after plan 02 is on `origin/develop`.
There is no `abcdeployrun` for MetaBoost. Follow the MetaBoost alpha section of
**abcdeploysteps** for the pin list, the waits, and the smoke URLs. This prompt
allows the writes below and no others.

## Facts to re-check

- Last pin in `metaboost.cc` `apps/metaboost-alpha/`: `0.1.16-staging.2`
- Root version: `0.1.16`
- Namespace `metaboost-alpha` must already exist.
- Image names are `ghcr.io/podverse/metaboost/`.
- No workers, cron, or mq apps. No mobile steps.

If `git log 0.1.16-staging.2..origin/develop` is empty, stop.

## Preflight

Stop when any of these is true:

- Scratchpad still has an entry file, `release-notes/scratchpad.md` still has
  entries, or `release-notes/0.1.16.md` is missing or empty.
- `origin/staging` is not an ancestor of `origin/develop`.
- The range needs a database wipe or a PVC delete.
- An env key since the last pin has no value the operator already chose. Do
  not invent one and do not copy an example over the overlay.
- The next command would publish `metaboost-signing` to npm, promote `main`,
  or change the Postgres image tag. The base is `postgres:19.0`. This plan
  left the db overlay at `newTag: "18.3"` because the data directory was still
  Postgres 18. That upgrade finished on 2026-12-06. See
  `metaboost/.llm/plans/completed/metaboost-alpha-deploy-catchup.md`.

## Run

From the MetaBoost repo root, **Metaboost Root**:

```bash
./scripts/publish/sync-develop-to-staging.sh
```

**Publish (staging)** is the image proof. If Docker fails on a token CSS path
or a missing module, stop, fix on a branch into `develop`, and run this plan
again. Do not pin a failed tag.

When one tag `0.1.16-staging.N` exists, pin `metaboost.cc` `main` in one commit:

- every `?ref=` under `apps/metaboost-alpha/*/kustomization.yaml`
- every `newTag` for `ghcr.io/podverse/metaboost/`
- `READINESS_API_EXPECTED_RELEASE` in both sidecar env files

Run `bash ./scripts/check_metaboost_alpha_version_contract.sh` and
`bash ./scripts/secret-generators/check_db_secret_contract.sh alpha` from the
`metaboost.cc` root. Both must pass before the commit. Then:

```bash
git add apps/metaboost-alpha
git commit -m 'Pin metaboost-alpha to 0.1.16-staging.N.'
git push origin main
```

Use the real tag in that message. No force.

Wait for Argo the way **abcdeploysteps** writes it: sync revision, then
Healthy, for api, management-api, web, and management-web. Do not change
kubectl context. Manual `argocd app sync` only if an app is stuck, in the wave
order that skill lists. Then the four curl checks.

## Done when

Those four apps are Healthy on the pin commit and the four public hosts return
a successful status. Record the tag in the reply.
