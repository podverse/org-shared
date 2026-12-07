# 04: Podverse alpha images and cluster

Read `00-INDEX.md` first. Start only after plan 01 is on `origin/develop`.
Follow **abcdeployrun** for `podverse` `alpha`. This prompt is that command for
this cut. Mobile is plan 06. Do not build or submit here.

## Facts to re-check

- Last pin in `k.podcastdj.com` `apps/podverse-alpha/`: `5.6.0-staging.25`
- Root version: `5.6.0`
- Namespace `podverse-alpha` must already exist. Do not create it.
- Image names are `ghcr.io/podverse/podverse/`.

If `git log 5.6.0-staging.25..origin/develop` is empty, stop. The cluster is
already on this commit.

## Preflight

Stop, and do not push, when any **abcdeployrun** preflight stop is true. The
ones that matter for this cut:

- Scratchpad still has an entry file, or `release-notes/5.6.0.md` is missing
  or empty. That means plan 01 is not done.
- `origin/staging` is not an ancestor of `origin/develop`.
- The range needs a database wipe, a PVC delete, or a namespace teardown.
- An env key since the last pin is missing, stale, or unconfirmed. Name the
  keys. Do not invent a value.

A dirty `org-shared` line on the primary checkout does not block
**Publish (staging)**. It does block a store build. Leave it for plan 06.

## Run

From the Podverse repo root, **Root** tab:

```bash
./scripts/publish/sync-develop-to-staging.sh
```

That script fast-forwards `staging`, pushes it, and waits for **Publish
(staging)**. The workflow's Docker builds are the image proof. If a build fails
on a token CSS path or a module that cannot be resolved, stop. Do not pin. Fix
on a branch into `develop`, then run this plan again. Do not pass `--dry-run`
on the real run.

When the script prints one tag `5.6.0-staging.N`, pin `k.podcastdj.com` `main`
the way **abcdeployrun** describes. Replace `5.6.0-staging.25` everywhere that
skill lists. Leave Postgres, Valkey, and ActiveMQ tags. The database server
is already `19.0`. Do not move the ops `18.3` client pin, the Valkey pin, or
the Artemis pin in this commit. Those are `../alpha-runtime-images.md`. Run both contract
scripts. Commit only the pin. `git push origin main`. No force.

Then the kubectl waits and the public URL checks in **abcdeploysteps** podverse
alpha. Do not change kubectl context. Stop if `podverse-alpha` is missing.

## Done when

Argo reports the alpha apps Healthy and synced to the pin commit, and the four
public hosts return a successful status. Record the tag in the reply.
