# `abcdeploysteps`

The operator is asking for a deploy checklist, not for the agent to deploy. Investigate, warn,
and write the steps. Do not run publish, push, EAS, Argo, or kubectl apply.

`abcdeployrun` is a different command. It runs a Podverse alpha deploy and waits for the
operator to merge the GitOps pull request. **abcpodversemetaboostalphadeploy** deploys both
products to alpha. The refusals in this skill apply only when the operator said
`abcdeploysteps`.

## Repo

The second word is the repo. The third word is the environment.

- `abcdeploysteps podverse alpha`
- `abcdeploysteps metaboost alpha`

If the repo word or the environment word is missing, ask for both and stop. Do not infer the
repo from the open workspace. Do not assume alpha. Then follow only that repo's section below.
Both sections use **Dirty org-shared** when that submodule is why the worktree is dirty.

## Dirty org-shared

Podverse and MetaBoost record `org-shared` as a submodule. `git status --porcelain` prints
` M org-shared` when files inside that checkout differ, including when its commit already
matches the gitlink. A Podverse store build counts that line and refuses. Publish (staging)
does not. It publishes `origin/develop` from a temporary worktree.

A stash, `git restore org-shared`, or `git checkout -- org-shared` at the product repo
root does not clear those files. `git submodule update` does nothing when the commits already
match. `git submodule update --remote` checks out the remote branch tip instead of the
recorded commit. Do not give those commands for this path.

The shared checkout, the gitlink, and the `.cursor` symlinks stay. These commands do not
remove the submodule.

Run the comparison from the product repo root. In `abcdeploysteps`, give the operator the
matching **Root** command, in its own fence. An agent running `abcdeployrun` or
`abcpodversemetaboostalphadeploy` runs the safe update itself when the submodule is only
behind the recorded commit, then rechecks. The next command waits until that one exits 0.
Never put one in the same fence as `make mobile_eas_*_build` or `make mobile_eas_*_submit`.

```bash
git rev-parse HEAD:org-shared
git -C org-shared rev-parse HEAD
git -C org-shared status --porcelain
git -C org-shared status -sb
```

If `HEAD:org-shared` fails, the path is not the recorded submodule. Treat it like any other
dirty path.

The two SHAs match and porcelain prints paths. The recorded guidance is checked out, and the
dirt is uncommitted files. Show `git -C org-shared diff --stat`. This keeps the edits and
clears the parent:

```bash
git -C org-shared stash push -u -m 'org-shared before deploy'
```

After the deploy, `git -C org-shared stash pop` brings the edits back. When they want those
edits discarded, and porcelain shows only tracked files:

```bash
git -C org-shared restore .
```

`restore` leaves untracked files in place. Do not `git clean` inside `org-shared`.

The two SHAs differ and porcelain prints paths. Give the stash first. The stash does not
change the submodule HEAD. Then use the clean-mismatch case below.

The two SHAs differ and porcelain is empty. `git merge-base --is-ancestor A B` exits 0 when A
is an ancestor of B, including when A and B are equal.

The submodule HEAD is an ancestor of the recorded SHA. The checkout is behind the product
repo. An agent running `abcdeployrun` or `abcpodversemetaboostalphadeploy` runs this from
the product repo root itself, rechecks `git status --porcelain`, and continues.
`abcdeploysteps` gives the operator this **Root** command. It moves the checkout to the
recorded commit:

```bash
git submodule update --init --recursive
```

The recorded SHA is an ancestor of the submodule HEAD. The checkout has commits this product
repo has not recorded. Do not update the gitlink as a cleanup. When `status -sb` shows
`## HEAD`, those commits are only on a detached HEAD. Keep them on a branch, then return this
checkout to the recorded commit. If `keep-org-shared` already exists, pick another name:

```bash
git -C org-shared switch -c keep-org-shared
```

```bash
git submodule update --init --recursive
```

When `status -sb` shows a branch, the commits are already on it. Give only the submodule
update. The newer guidance remains on that branch. This checkout loads the recorded commit
until they switch back, which makes the parent dirty again.

Neither SHA is an ancestor of the other. Stop. Show the two SHAs and
`git -C org-shared log --oneline -5`. Do not pick a commit to check out.

Do not set `submodule.org-shared.ignore`. A normal `git status` in the product repo should
keep showing this path.

## Owned packages

Run this before the checklist, for the product in this command. Put the result in the reply,
above Clear or the blockers. A lock behind npm, or a stable publish that has not happened, does
not by itself stop the file. The alpha image keeps the locked version until a lockfile change is
on `develop` before **Publish (staging)**. Do not add a lockfile bump to the deploy steps unless
the operator asked to put that version in this deploy.

Stop when `origin/develop` imports an export the locked version does not contain. Name the
package, the locked version, and the import.

Check every dependency named `podverse-*` or `@podverse/*` that is not a workspace `link`.
Today that set is:

- `podverse-partytime`, repo `partytime`. Podverse locks it in the root `package-lock.json` and
  in `apps/mobile/package-lock.json`. MetaBoost does not depend on it. Compare npm dist-tag
  `latest`, npm dist-tag `staging`, the version `partytime` `origin/develop` would publish, and
  the locked version. `package.json` `version` left at `X.Y.Z` publishes the next patch when
  that version is not above npm `latest` and the newest stable tag. `develop` ahead of `main`
  while `latest` is still the older stable version means the stable publish has not happened.
  The notes file that publish reads is `release-notes/<that computed version>.md`. A notes file
  for a different version is not that publish.
- `@podverse/org-tokens`, `@podverse/org-react-web`, and `@podverse/org-react-native`, repo
  `org-shared`. Compare each npm version with the consumer lockfile. On org-shared,
  `git log <org-<package>-vX.Y.Z>..origin/main -- packages/<dir>` shows unpublished package
  commits. Empty means nothing is waiting. `package.json` `version` staying at `0.1.0` while
  npm is ahead is the CI patch. It is not an unpublished version.
- `metaboost-signing`, on a MetaBoost deploy, when shippable files under
  `packages/metaboost-signing` differ from the `metaboost-signing-v*` tag. A merge to
  `develop` publishes the next npm patch and pushes that tag. A `package.json` version that
  is not above npm is that patch. A version above npm publishes as written. The alpha image
  does not publish the package. Name the npm publish. Do not add a tag or an `npm publish`
  step. Follow `docs/api/METABOOST-SIGNING-DISTRIBUTION.md`.

## podverse

The operator is asking for a deploy checklist, not for the agent to deploy. Investigate, warn,
and write the steps. Do not run publish, push, EAS, Argo, or kubectl apply.

`abcdeployrun` is a different command. It runs the alpha server deploy. The refusals in this
skill apply only when the operator said `abcdeploysteps`.

## The repo and the environment are required

`abcdeploysteps` is three words. The second word is the repo. The third word is the environment.

- `abcdeploysteps podverse alpha`
- `abcdeploysteps podverse beta`
- `abcdeploysteps podverse production`

This section is the Podverse checklist. Do not add MetaBoost hosts or steps.

If the repo word or the environment word is missing, ask for both and stop. Do not infer the repo
from the open workspace. Do not assume alpha.

## What the names mean right now

Only **alpha** is in use. Beta and production are real words for later. They are not aliases for
alpha.

| Word         | Right now                                                                 |
| ------------ | ------------------------------------------------------------------------- |
| `alpha`      | The live preprod cluster and the Podverse Next store app. See below.      |
| `beta`       | No cluster and no GitOps overlay. Stop.                                   |
| `production` | No production cluster. Stop. Do not promote `main` or use EAS production. |

**Alpha, server.** GitOps namespace `podverse-alpha` in the `k.podcastdj.com` checkout. Argo CD
tracks that repo's `main` branch. Public hosts:

- `https://alpha.podcastdj.com` (web)
- `https://api-alpha.podcastdj.com` (API)
- `https://management.alpha.podcastdj.com` (management web)
- `https://management-api.alpha.podcastdj.com` (management API)

**Alpha, mobile.** Podverse Next, bundle id `com.podverse.app.next`. Store builds use EAS profile
`beta` (the EAS `preview` environment). That is the alpha binary. It is not the old Podverse store
listing, and it is not `PROFILE=production`.

When the operator says this meaning has changed, update this skill before writing another
checklist.

`make alpha_*` in the Podverse repo is a **local Docker** alpha. It does not deploy
`alpha.podcastdj.com`. Never put those targets in an alpha checklist.

## Stop before writing a checklist

Write the temp file only when alpha is clear **and** at least one surface below has changes since
its last deploy. Otherwise say why and stop. Do not write a partial file that skips the warning.
Run **Owned packages** first. A lock behind npm does not by itself stop the file.

### Hard stops

- Environment is `beta` or `production`. Say those environments are not stood up. Do not draft a
  promote-to-`main` or `PROFILE=production` run from this keyword.
- Nothing to ship (see **What changed**).
- Dirty worktree on Podverse (`git status --porcelain`). A store build refuses any line,
  including ` M org-shared`. List every path. Commit or stash paths other than
  `org-shared`. When that submodule is dirty, follow **Dirty org-shared** and give that
  command. A root stash does not clear it. Stop so the checklist is not written against
  unknown files. Publish (staging) does not read this worktree.
- The release scratchpad is not empty: any file other than `README.md` under
  `release-notes/scratchpad/`, or a leftover `release-notes/scratchpad.md` that still has
  entries. Tell the operator to run **abcreleasenotes**, commit that on `develop`, then say
  `abcdeploysteps podverse alpha` again.
- `release-notes/<X.Y.Z>.md` is missing or empty for the root `package.json` version. The staging
  sync refuses. Same for `release-notes/mobile/<X.Y.Z>.md` when mobile will build.
- `staging` is not a fast-forward ancestor of `develop`. Do not suggest a force push.
- The commits need a database wipe, a migration squash reload, a PVC delete, or a namespace
  teardown. Say so and wait. Do not put those commands in the file unless the operator confirms
  that wipe in this conversation. A new `NNNN_*.sql` under `linear-migrations/` is not a wipe.
  It is a migrate job in the checklist (**Pending migrations**).
- `gh auth status` is not logged in. The sync script needs it.
- The checklist would change the bundle id, ship EAS Update, or point a binary at the old Podverse
  store listing.

A docs-only, test-only, or `.cursor/`-only diff is nothing to ship.

### Warn, and leave the step out until they agree

These are significantly inadvisable on a routine alpha deploy. Name them and do not include them
unless the operator explicitly wants that step in this conversation:

- `./scripts/publish/bump-version.sh` (it rewrites every workspace version, pushes `develop`, and
  bypasses hooks). The next `X.Y.Z-staging.N` is chosen by **Publish (staging)** from the current
  base version. Do not bump just to deploy.
- `./scripts/publish/sync-staging-to-main.sh` or any `main` promote. That publishes production GHCR
  tags (`X.Y.Z` and `:latest`). Alpha pins stay on `X.Y.Z-staging.N`.
- `PROFILE=production`, or `make mobile_eas_env_set` (changes the URLs baked into later builds).
- Pinning GitOps to a tag that does not exist yet.
- Editing third-party image tags (Postgres, Valkey, ActiveMQ) while bumping Podverse.
- Deleting `db-data-podverse-db-0` or running `apps/podverse-alpha/scripts/ops/reset-alpha-db.sh`.
- A second paste in the same block as an EAS `build` or `submit`. Those commands read the next
  line as the prompt answer. A blank line is "no" and cancels the build.

## What changed

Last **server** deploy is the immutable tag pinned in `k.podcastdj.com`, not floating `:staging`.
Read `?ref=` under `apps/podverse-alpha/` (every Podverse base ref is the same tag). Compare:

```bash
git fetch origin
git log --oneline <pinned-tag>..origin/develop
```

If the pinned value is not a real tag (`git rev-parse --verify '<pinned>^{commit}'` fails, for
example a literal `5.5.3-staging.N`), the pin was committed with a placeholder. Say so, compare from
the last real tag in `k.podcastdj.com` `git log -- apps/podverse-alpha`, and have the pin step
replace that placeholder.

Split that log:

- **Server** — anything that ships in GHCR images or in `infra/k8s/base/` (apps other than mobile,
  packages, Dockerfiles, Kustomize bases). This includes a base-manifest change with no app code
  change, because GitOps `?ref=` is that tag.
- **Mobile** — `apps/mobile/` and the workspace packages `apps/mobile/package.json` depends on.
  The last mobile deploy is the git commit on the newest finished EAS `beta` build for that
  platform, not the cluster pin. `make mobile_eas_ios_list` and `make mobile_eas_android_list`
  are read-only. If they fail, say mobile is unconfirmed and ask. Do not guess that mobile must
  ship.

Omit a lane whose paths did not change. Say that in the reply.

### Pending migrations

Run this before the checklist file exists. A server checklist with no `Migrations:` line is
incomplete. Do not guess `none`.

From the Podverse repo, files added since the pin:

```bash
git diff --name-only <pinned-tag>..origin/develop -- infra/k8s/base/ops/source/database/linear-migrations/app infra/k8s/base/ops/source/database/linear-migrations/management
```

That diff is not the whole check. `ops-db-migrate-app` and `ops-db-migrate-management` are
suspended CronJobs. Syncing ops does not apply SQL to a database that already exists.
`ops-db-bootstrap-migrations` runs once, on a fresh database. A file that landed in an earlier
pin and was never applied is absent from the next range, and the new API still waits forever
in `wait-app-migrations`. Web then waits in `wait-api-version-contract`. Argo shows api and web
Degraded, and the previous pods keep serving.

When `kubectl get namespace podverse-alpha` succeeds, also read what is already applied. Do
not print secret values. App database is `$POSTGRES_DB` on `podverse-db-0`:

```bash
kubectl -n podverse-alpha exec podverse-db-0 -- bash -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "SELECT migration_filename FROM linear_migration_history ORDER BY 1;"'
```

Management database name is `DB_MANAGEMENT_NAME` in Secret `podverse-db-opaque`. Decode that
one key, then run the same query against that database. Pending means a `*.sql` basename at
`origin/develop` under `linear-migrations/app` or `linear-migrations/management` that is missing
from that database's history.

If the cluster cannot be read, say so. Pending is then the git diff only. Do not write `none`
for that case; write `unconfirmed` plus the diff result.

One manual job per database applies every pending file for that database, in order. Name each
filename in the checklist. Do not create a second job for a second file.

### Env since the last pin

Run this before the checklist file exists. A checklist with no `Env:` line is incomplete. Do not
guess `none`.

The range is the same pin as **What changed**. For mobile keys, use the git commit on the newest
finished EAS `beta` build when that commit is known. Otherwise use the cluster pin and say the
mobile baseline is the pin.

Diff that range for:

- `apps/*/.env.example`, `apps/*/sidecar/.env.example`, and `extensions/*/.env.example`
- `infra/k8s/base/**/source/*.env`
- `apps/api`, `apps/management-api`, and `apps/workers` `src/lib/startup/validation.ts`
- `apps/web/scripts/validate-env.ts` and `apps/management-web/scripts/validate-env.ts`
- `apps/mobile/.env.example` when the mobile lane is included

A key is in play when that diff adds it, removes it, or changes a `KEY=` value, or when it adds or
drops `validateRequired('KEY'` or another validator called with required true. Ignore comment-only
edits. Ignore `API_RELEASE` and `READINESS_API_EXPECTED_RELEASE`; the pin step already sets those.

Alpha pods receive the base env from the pinned tag, then `configMapGenerator` `behavior: merge`
from `k.podcastdj.com` `apps/podverse-alpha/**/source/*.env`. The overlay wins on the same key.
Match a base file to the overlay file with the same basename (`api.env` to
`apps/podverse-alpha/api/source/api.env`, and the same for workers, web, management-api, and
management-web). `product-membership-settings.env` and the extension env files live under
`apps/podverse-alpha/common/source/`.

A required key is one that `origin/develop` rejects at startup when unset. It is **missing** when
it is absent from the base env at `origin/develop`, absent from the alpha overlay, and absent from
secret key names, or when the overlay sets it to an empty value. Secret key names come from
comments in the alpha env files and from `scripts/secret-generators/`. A SOPS file that lists the
key next to `ENC[` counts as present. Do not decrypt, and do not copy a value or an `ENC[` blob
into the checklist or the reply.

An overlay key is **stale** when the overlay sets it and the base `source/*.env` value changed in
the range (or `.env.example`, when the base file has no line). The new base value will not apply.
Do not print either value. Do not replace the overlay with the base file. Alpha hosts and flags
differ from base on purpose; the operator confirms the alpha value before the pin commit.

A new key that is already in the base env and not overridden ships with the pin. Leave it off the
`Env:` line. A new optional key that is in neither the base env nor the overlay is a confirm line
under `Env:`, not a commit requirement, unless startup requires it.

Mobile keys added in that range are not in git on the cluster. Name each one as `mobile KEY — set
on the EAS preview environment before the build` (profile `beta` uses `preview`). Do not put
`make mobile_eas_env_set` in the file until the operator gives the value in this conversation.
Never write that value into the file.

`Env:` is `none` when nothing is missing or stale and no mobile key was added. Otherwise one
clause per key, with the overlay path or the secret name. When the GitOps checkout cannot be
read, write `unconfirmed` plus which keys the diff added. Do not write `none` for that case.

The pin commit includes every missing or stale edit whose value the operator has already chosen.
Skip secret generators unless a new secret is required for startup. Never commit decrypted
secrets.

## Where the checklist file goes

When alpha is clear and a lane has changes, write one markdown file locally. Do not put it in the
git repo.

`/tmp/abcdeploysteps/podverse-alpha-<YYYYMMDD-HHMM>.md`

Create the directory if needed. No secrets, tokens, or decrypted env. Tell the operator the path.
The chat reply is the same checklist, with the blockers (or "clear") first.

## How to write the file

Short headings, ordered steps, copy-paste commands. Almost no explanation. Fill in the real pin,
version, and commit range. The new staging number does not exist until **Publish (staging)**
finishes. The checklist still includes the GitOps pin as the last letter of series 1. That letter
reads the tag from the Podverse remote. It does not contain `NEW_TAG`, `staging.N`, or `X.Y.Z`.
When the tag is already known, write that literal into the pin commands instead of the lookup.

Operator commands are fish-safe (**fish-operator-commands**): fence labeled `bash`, no heredoc,
no `VAR=value command`, no `[[ ]]`. One command per fence when the command prompts (every
`make mobile_eas_*` build, submit, and rollout).

Name the cwd in bold before each fence. Use **Root** and **Mobile** from
`.vscode/terminals.json` for Podverse commands. GitOps commands are a terminal whose cwd is the
`k.podcastdj.com` repo root. There is no GitOps tab.

### Step numbers

Label every operator step `<number><letter>`: `1a`, `1b`, `2a`, `3a`, `3b`, `3c`.

The number is one terminal. Letters in that number run there, in order. Do not paste `1b` into a
different terminal, and do not paste it until `1a` in that terminal has finished.

A different number is a different terminal. It can run beside the others when the start condition
on its first letter says so. Put that start condition on the first letter (`2a` starts with `1a`
when its lane allows it).

Series 1 is the server lane. Its early letters run in **Root**. Its last letter is the GitOps pin.
That letter runs in the `k.podcastdj.com` repo root, and only after the publish letter has exited 0
and printed the staging tag. Say that directory change on the letter. Cluster waits, migrations,
and smoke are the next number, in that same GitOps checkout, and they start only after the pin
push.

The recipes below use `1.` `2.` `3.` as content order. Those are not the labels in the file or the
reply. Translate them into `1a`, `1b`, `2a`, and so on when writing the checklist.

When a step has a command and a prompt/answer table, the command fence comes first and the table
follows it.

When a later step must wait for auto-sync, a workflow, or any other background finish, the step
in front of it is a command that blocks until that condition is true and exits 0. The operator
runs the next command only after that one returns. Do not write "after it is healthy" without
that command. A timeout means stop.

For this cluster, run that wait from the `k.podcastdj.com` repo root so `git rev-parse HEAD` is
the pin commit. The first wait returns when each named Argo app is synced to that commit. The
next wait returns when those apps are Healthy.

Commands run from the Podverse repo root or the GitOps repo root. Prefer `make mobile_eas_*`.
Publish has no Make target; use `scripts/publish/`. Do not invent a wrapper.

### File shape

```text
# abcdeploysteps podverse alpha — <local time>

Clear to deploy.
Server: <pinned tag> -> next staging tag of <X.Y.Z>
Mobile: <include, or "no mobile changes">
Commits: <range>
Migrations: <none, or "app 0003_stats_channel_hidden.sql" and the same for management. "unconfirmed" when the cluster was not read.>
Env: <none, or each missing or stale key with its overlay path. "unconfirmed" when the GitOps checkout was not read.>

## Do not
<the inadvisable list that applies this time, one line each>

## Lanes
<which terminals run at the same time>

## Steps
<1a, 1b, 1c, 2a, 3a, 3b. 1c is the GitOps pin, last letter of series 1. A different number is a separate terminal.>
```

### Lanes that may run at the same time

Put this table in the file, dropping rows for lanes you omitted.

| Lane              | Starts when                                  | Terminal                                              |
| ----------------- | -------------------------------------------- | ----------------------------------------------------- |
| Publish (staging) | `develop` is clean, pushed, notes committed  | **Root**                                              |
| iOS build         | Any time, including during Publish (staging) | **Mobile**                                            |
| Android build     | Same moment as the iOS build                 | Second **Mobile**                                     |
| GitOps pin        | Publish letter exited 0 and printed the tag  | `k.podcastdj.com` repo root (last letter of series 1) |
| iOS submit        | That iOS build finished                      | **Mobile** (after the build)                          |
| Android submit    | That Android build finished                  | Second **Mobile**                                     |

GitOps push and the two store submits may overlap. Do not start GitOps before the tag exists.
Do not sync Argo by hand while auto-sync is rolling out a later wave ahead of ops.

The sync script publishes from a temporary worktree. It does not switch branches in this checkout
and it does not change `node_modules`. The iOS build and the Android build may start at any time,
including while that script runs.

### Server steps (only if server changed)

1. **Root.** Confirm `develop` matches what will ship. If it is ahead of `origin/develop`, the
   operator pushes `develop` before the sync. Do not push it yourself.

```bash
git status
git push origin develop
```

2. **Root.** Publish images. This fast-forwards `staging` from `origin/develop`, pushes, and waits
   for **Publish (staging)**. The checkout and its `node_modules` stay as they are. When it exits
   0, it prints `Tags at <sha>:` and then the tags on that commit. The staging tag is the line
   matching `X.Y.Z-staging.N`. Stop if that line is missing, appears more than once, or ends in
   `.N`.

```bash
./scripts/publish/sync-develop-to-staging.sh
```

The next letter is the GitOps pin. It is the last letter of series 1 (`1c` when publish is `1b`).
Do not end the checklist before it.

The tag is the single line under `Tags at <sha>:` that matches `X.Y.Z-staging.N` and does not end
in `.N`. The pin commands below read that tag from the Podverse remote. They use the real old pin
and the real `X.Y.Z`. They do not ask the operator to type the new tag. A pasted `NEW_TAG`,
`staging.N`, or `X.Y.Z` lands in the files, and a committed placeholder passes the version
contract check because every file agrees. When the tag is already known, replace the lookup with
that literal in the `perl` command and the commit message.

### GitOps pin (last letter of series 1)

Repo is the local `k.podcastdj.com` checkout. Argo applications under `argocd/podverse-alpha/`
use `targetRevision: main` and automated sync. Pushing `main` is what rolls the cluster.
`?ref=` is the Podverse git tag. It is not the GitOps branch.

In one commit, set all of these to the new tag:

- Every `https://github.com/podverse/podverse//infra/k8s/base/...?ref=` under
  `apps/podverse-alpha/*/kustomization.yaml`
- Every `newTag` whose image name is `ghcr.io/podverse/podverse/` (apps and
  `extension-prometheus`)
- `READINESS_API_EXPECTED_RELEASE` in `apps/podverse-alpha/web/source/web-sidecar.env` and
  `apps/podverse-alpha/management-web/source/management-web-sidecar.env`
- `API_RELEASE` in `apps/podverse-alpha/api/source/api.env` and
  `apps/podverse-alpha/management-api/source/management-api.env`

Every one of those holds the same old tag, so one replace of the old pin covers them all.
**k.podcastdj.com repo root.** In the checklist, write the real old pin and the real base version
where this recipe says `OLD_PIN` and `X.Y.Z`. The lookup prints the new tag, refuses an empty
result or a tag that ends in `.N`, and checks that the tag exists. `sort -t. -k4n` picks the
highest staging number for that base version, which is the tag **Publish (staging)** just created.

```bash
set new_tag (git -C /Users/mitcheldowney/repos/pv/podverse ls-remote --tags origin 'refs/tags/X.Y.Z-staging.*' | string match -ar 'X\.Y\.Z-staging\.[0-9]+' | sort -t. -k4n | tail -1)
if test -z "$new_tag"; or string match -q -- '*.N' $new_tag
  echo 'Stop: no staging tag, or the tag is still a placeholder.'
  exit 1
end
echo $new_tag
git -C /Users/mitcheldowney/repos/pv/podverse fetch origin tag $new_tag
git -C /Users/mitcheldowney/repos/pv/podverse rev-parse --verify "$new_tag^{commit}"
perl -pi -e "s/OLD_PIN/$new_tag/g" (git grep -l 'OLD_PIN' -- apps/podverse-alpha)
```

Before the contract checks, both of these must print nothing. A hit means a placeholder or the old
pin survived. Stop and fix it. In the checklist, the second pattern is the real old pin.

```bash
git grep -nE 'staging\.N|REPLACE_WITH|X\.Y\.Z' -- apps/podverse-alpha
git grep -n 'OLD_PIN' -- apps/podverse-alpha
```

Leave Postgres, Valkey, and ActiveMQ tags as they are. The `Env:` line is the list of overlay
edits for this release. Include each one whose value the operator has already chosen in this
same commit, before the contract checks. A missing or stale key with no chosen value stops the
commit. Do not invent a value and do not copy an example file over the overlay.

**k.podcastdj.com repo root:**

```bash
bash ./scripts/check_podverse_alpha_version_contract.sh
bash ./scripts/secret-generators/check_db_secret_contract.sh alpha
```

Then the operator opens a pull request into `main`. Argo CD reads `main` after that pull
request is merged. The same terminal still has `new_tag` from the pin letter. When the tag
was written as a literal, use that literal inside single quotes instead.

```bash
git switch -c chore/pin-podverse-alpha
git add apps/podverse-alpha
git commit -m "Pin podverse-alpha to $new_tag."
git push -u origin chore/pin-podverse-alpha
gh pr create --base main --head chore/pin-podverse-alpha --title "Pin podverse-alpha to $new_tag." --body "Pins the alpha overlay to the staging tag from Publish (staging)."
```

Auto-sync follows sync waves: `common` (-3), `db` / `keyvaldb` / `mq` (-2), `ops` (-1),
`api` / `management-api` (0), then `workers` / `cron` / `web` / `management-web` (1). Do not add
manual `argocd app sync` commands unless an application is stuck. If one is stuck, sync in that
wave order, one app at a time (`podverse-alpha-common`, then `podverse-alpha-db`, and so on).

Before any `kubectl`, have the operator confirm the context. Put this in the file and wait if
they have not confirmed in this conversation:

```bash
kubectl config current-context
kubectl config view --minify -o jsonpath='{.clusters[0].cluster.server}'
```

From the `k.podcastdj.com` repo root, after the pin is pushed. This returns when `db` and `ops`
are synced to that commit. Then the next command returns when they are Healthy. Run the bootstrap
job only after both return.

```bash
kubectl wait -n argocd application/podverse-alpha-db application/podverse-alpha-ops --for=jsonpath='{.status.sync.revision}'="$(git rev-parse HEAD)" --timeout=20m
```

```bash
kubectl wait -n argocd application/podverse-alpha-db application/podverse-alpha-ops --for=jsonpath='{.status.health.status}'=Healthy --timeout=20m
```

```bash
kubectl -n podverse-alpha create job --from=cronjob/ops-db-verify-bootstrap-contract ops-db-verify-bootstrap-contract-manual
```

```bash
kubectl wait -n podverse-alpha --for=condition=complete job/ops-db-verify-bootstrap-contract-manual --timeout=20m
```

```bash
kubectl -n podverse-alpha logs job/ops-db-verify-bootstrap-contract-manual
```

`logs` returns `waiting to start: ContainerCreating` if it runs while the new pod is still
starting. `--pod-running-timeout` does not prevent that. Wait for the Job `complete` condition,
which is true only after the container has finished successfully, then read the log. A timeout
means stop. Read the log and do not create the Job again.

Expect `Bootstrap contract verification passed for app and management databases.` If it fails,
the deploy is not done. Do not delete the PVC as the next step.

#### App and management migrations

These steps are required on every server deploy, after the bootstrap check and before the
public app waits. Use the pending list from **Pending migrations**. These are forward schema
updates, not a wipe. Do not re-run one after a failure; stop and read the log.

When that list is `none`, the step is one line: `No pending linear migrations.` Do not create
a migrate job.

When the app database has pending files, name them, then:

```bash
kubectl -n podverse-alpha create job --from=cronjob/ops-db-migrate-app ops-db-migrate-app-manual
```

```bash
kubectl wait -n podverse-alpha --for=condition=complete job/ops-db-migrate-app-manual --timeout=20m
```

```bash
kubectl -n podverse-alpha logs job/ops-db-migrate-app-manual
```

When the management database has pending files, name them, then:

```bash
kubectl -n podverse-alpha create job --from=cronjob/ops-db-migrate-management ops-db-migrate-management-manual
```

```bash
kubectl wait -n podverse-alpha --for=condition=complete job/ops-db-migrate-management-manual --timeout=20m
```

```bash
kubectl -n podverse-alpha logs job/ops-db-migrate-management-manual
```

Expect `Linear migration run completed.` with an `APPLY <file>` line for each new migration.

Before smoke, the same pair of waits for the public apps. Run the curls only after both return.

```bash
kubectl wait -n argocd application/podverse-alpha-api application/podverse-alpha-management-api application/podverse-alpha-web application/podverse-alpha-management-web --for=jsonpath='{.status.sync.revision}'="$(git rev-parse HEAD)" --timeout=20m
```

```bash
kubectl wait -n argocd application/podverse-alpha-api application/podverse-alpha-management-api application/podverse-alpha-web application/podverse-alpha-management-web --for=jsonpath='{.status.health.status}'=Healthy --timeout=20m
```

That wait prints nothing until every app is Healthy. A few minutes is normal for image pulls and
probes. When the operator asks whether it is stuck, the agent checks rather than guessing. These
reads are safe for the agent to run with network access:

```bash
kubectl get applications -n argocd -o custom-columns=NAME:.metadata.name,HEALTH:.status.health.status
kubectl get pods -n podverse-alpha
kubectl get pod -n podverse-alpha <new-pod> -o jsonpath='{range .status.initContainerStatuses[*]}{.name}{" ready="}{.ready}{"\n"}{end}'
kubectl logs -n podverse-alpha <new-pod> -c <waiting-init-container> --tail=15
```

A cron pod in `wait-app-migrations` or `wait-management-migrations` is the same wait as the
API: it holds until the matching migrate Job finishes, or until its deadline fails the Job.
An API or web pod parked in `Init:` for more than a few minutes is still a blocker.

Do not wait for `podverse-alpha-cron` to become Healthy, and do not add a wait that returns
only when every CronJob has succeeded on the new tag. Confirmation is `db`, `ops`, the public
apps, migrations, and smoke. After the new tag is live, a job that already ran on that tag
and failed is a stop. Read the log. A CronJob whose last run failed on the previous tag, and
whose next schedule is later, is named in the reply and left to that schedule.

One web or management-web restart is expected right now. The `web` container can start before
its `runtime-config` sidecar listens on 3001. The log then shows `An error occurred while loading
instrumentation hook: fetch failed` with `ECONNREFUSED 127.0.0.1:3001`, liveness returns 500,
and the container restarts once and comes up ready. More than one restart is a real failure.

Smoke:

```bash
curl -fsS -o /dev/null -w '%{http_code}\n' https://alpha.podcastdj.com/
curl -fsS -o /dev/null -w '%{http_code}\n' https://api-alpha.podcastdj.com/api/v2/
curl -fsS -o /dev/null -w '%{http_code}\n' https://management.alpha.podcastdj.com/
curl -fsS -o /dev/null -w '%{http_code}\n' https://management-api.alpha.podcastdj.com/
```

### Mobile steps (only if mobile changed)

Profile stays `beta`. Copy the current prompt-answer table from
**mobile-store-builds-on-demand** into the file after that step's command fence. The command
comes first. One command per fence.
Answers that stay the same: start the build with `y`; encryption `Y` when asked; decline
`expo-updates`; do not log in to Apple when remote credentials are already in use; do not
generate a new certificate, profile, or keystore.

Store `build` counts `git status --porcelain` at the repo root. When a build refuses and the
only line is `org-shared`, give the command from **Dirty org-shared** on **Root** in its
own fence. The operator finishes it before the build command is pasted again.

**Mobile:**

```bash
make mobile_eas_ios_build
```

**Second Mobile** (same time as the iOS build and as **Publish (staging)**):

```bash
make mobile_eas_android_build
```

After that platform's build is FINISHED, and the printed commit matches the commit you meant to
ship:

```bash
make mobile_eas_ios_submit
```

```bash
make mobile_eas_android_submit
```

iOS submit goes to TestFlight. Paste the printed notes into What to Test. Android submit uploads
a Play internal draft. Testers see nothing until a separate rollout. Only include rollout when
the operator wants testers on this binary, in its own fence, and only for the versionCode printed
for the build just made:

```bash
make mobile_eas_android_submit ROLLOUT=1
```

Type that versionCode when asked. If the script prints an older finished build, the answer is
Return, which cancels.

Add the CarPlay or Android Auto manual check only when this diff touches that surface. Point at
the checklist path in `apps/mobile/modules/podverse-media-engine/`. Do not paste those steps.

## Reply shape

1. Clear, or the blockers. Blockers end the reply.
2. Which surfaces changed, from which tag or build, in a few commit subjects.
3. The `Migrations:` line. A server deploy that omits it is not done.
4. The `Env:` line. A checklist that omits it is not done.
5. The lanes that run together.
6. The steps (same text as the file).
7. The temp file path.

Do not run the steps from this command. If the operator later tells you to carry out the pin
or to finish the alpha update, that is **abcdeployrun** for the server lane, and it includes
the migrate jobs when `Migrations:` is not `none`. A pin whose pending list is not `none` is
not done at `git push`. Do not hand those jobs back as the next paste when you are the one
deploying. The new API stays in `wait-app-migrations` until they run.

Still refuse EAS build or submit, a database wipe, secret generation, and a `main` promote.
Repeat the warning before any step in the inadvisable list. That refusal is for this command.
`abcdeployrun` runs the server and GitOps steps, including the migrate jobs.

## metaboost

The operator is asking for a deploy checklist, not for the agent to deploy. Investigate, warn,
and write the steps. Do not run publish, push, Argo, or kubectl apply.

This repo has no mobile app. Do not add EAS, store, or TestFlight steps.

## The repo and the environment are required

`abcdeploysteps` is three words. The second word is the repo. The third word is the environment.

- `abcdeploysteps metaboost alpha`
- `abcdeploysteps metaboost beta`
- `abcdeploysteps metaboost production`

This section is the MetaBoost checklist. Do not add Podverse or Podverse Next steps.

If the repo word or the environment word is missing, ask for both and stop. Do not infer the repo
from the open workspace. Do not assume alpha.

## What the names mean right now

Only **alpha** is in use. Beta and production are real words for later. They are not aliases for
alpha.

| Word         | Right now                                                             |
| ------------ | --------------------------------------------------------------------- |
| `alpha`      | The live preprod cluster. See hosts below.                            |
| `beta`       | No cluster and no GitOps overlay. Stop.                               |
| `production` | No production cluster. Stop. Do not promote `main` from this keyword. |

**Alpha.** GitOps namespace `metaboost-alpha` in the `metaboost.cc` checkout (sibling of this
repo). Argo CD applications under `argocd/metaboost-alpha/` track that repo's `main` branch and
use automated sync. Public hosts:

- `https://alpha.metaboost.cc` (web)
- `https://api.alpha.metaboost.cc` (API)
- `https://management.alpha.metaboost.cc` (management web)
- `https://management-api.alpha.metaboost.cc` (management API)

When the operator says this meaning has changed, update this skill before writing another
checklist.

There is no `make alpha_*` path that deploys this cluster. Do not invent one.

## Stop before writing a checklist

Write the temp file only when alpha is clear **and** `origin/develop` has shippable changes since
the tag pinned in `metaboost.cc`. Otherwise say why and stop. Run **Owned packages** first. A
lock behind npm does not by itself stop the file.

### Hard stops

- Environment is `beta` or `production`. Say those environments are not stood up. Do not draft a
  `sync-staging-to-main.sh` run from this keyword.
- Nothing to ship. Docs-only, test-only, and `.cursor/`-only diffs do not ship.
- Dirty worktree (`git status --porcelain`). List every path. Commit or stash paths other
  than `org-shared`. When that submodule is dirty, follow **Dirty org-shared** and give
  that command. A root stash does not clear it. Stop until porcelain is empty. Publish
  (staging) does not read this worktree.
- `staging` is not a fast-forward ancestor of `develop`. Do not suggest a force push.
- The commits need a database wipe or a PVC delete. Say so and wait. Do not put those commands
  in the file unless the operator confirms that wipe in this conversation.
- `gh auth status` is not logged in.
- The release scratchpad is not empty: any file other than `README.md` under
  `release-notes/scratchpad/`, or a leftover `release-notes/scratchpad.md` that still has
  entries. Tell the operator to run **abcreleasenotes**, commit that on `develop`, then say
  `abcdeploysteps metaboost alpha` again.
- `release-notes/<X.Y.Z>.md` is missing or empty for the root `package.json` version. The
  staging sync refuses.

### Warn, and leave the step out until they agree

- `./scripts/publish/bump-version.sh`. **Publish (staging)** mints the next `X.Y.Z-staging.N`
  from the current base version. Do not bump just to deploy. The script pushes `develop`.
- `./scripts/publish/sync-staging-to-main.sh`. That publishes production GHCR tags. Alpha pins
  stay on `X.Y.Z-staging.N`.
- Pinning GitOps to a tag that does not exist yet, or to `develop` / `main`.
- Changing third-party image tags (Postgres) while bumping Metaboost images.
- A `packages/metaboost-signing` change on `develop` publishes the npm package. The alpha
  images ship the copy inside the monorepo. Name the npm publish. Do not add a tag or an
  `npm publish` step. Follow `docs/api/METABOOST-SIGNING-DISTRIBUTION.md`.

## What changed

Last deploy is the immutable tag pinned in `metaboost.cc` `apps/metaboost-alpha/` (`?ref=` on
`github.com/podverse/metaboost` bases). Compare:

```bash
git fetch origin
git log --oneline <pinned-tag>..origin/develop
```

A change under `infra/k8s/base/` counts even when application code did not change, because GitOps
`?ref=` is that tag.

### Env since the last pin

Run this before the checklist file exists. A checklist with no `Env:` line is incomplete. Do not
guess `none`.

Diff `<pinned-tag>..origin/develop` for:

- `apps/*/.env.example` and `apps/*/sidecar/.env.example`
- `infra/k8s/base/**/source/*.env`
- `apps/api` and `apps/management-api` `src/lib/startup/validation.ts`
- `apps/web/scripts/validate-env.ts` and `apps/management-web/scripts/validate-env.ts`

A key is in play when that diff adds it, removes it, or changes a `KEY=` value, or when it adds or
drops `validateRequired('KEY'` or another validator called with required true. Ignore comment-only
edits. Ignore `READINESS_API_EXPECTED_RELEASE`; the pin step already sets it.

Alpha pods receive the base env from the pinned tag, then `configMapGenerator` `behavior: merge`
from `metaboost.cc` `apps/metaboost-alpha/**/source/*.env`. The overlay wins on the same key.
Match a base file to the overlay file with the same basename (`api.env` to
`apps/metaboost-alpha/api/source/api.env`, and the same for web, management-api, and
management-web, including sidecars).

A required key is one that `origin/develop` rejects at startup when unset. It is **missing** when
it is absent from the base env at `origin/develop`, absent from the alpha overlay, and absent from
secret key names, or when the overlay sets it to an empty value. Secret key names come from
comments in the alpha env files and from `scripts/secret-generators/` in `metaboost.cc`. A SOPS
file that lists the key next to `ENC[` counts as present. Do not decrypt, and do not copy a value
or an `ENC[` blob into the checklist or the reply.

An overlay key is **stale** when the overlay sets it and the base `source/*.env` value changed in
the range (or `.env.example`, when the base file has no line). The new base value will not apply.
Do not print either value. Do not replace the overlay with the base file. Alpha hosts and flags
differ from base on purpose; the operator confirms the alpha value before the pin commit.

A new key that is already in the base env and not overridden ships with the pin. Leave it off the
`Env:` line. A new optional key that is in neither the base env nor the overlay is a confirm line
under `Env:`, not a commit requirement, unless startup requires it.

`Env:` is `none` when nothing is missing or stale. Otherwise one clause per key, with the overlay
path or the secret name. When the GitOps checkout cannot be read, write `unconfirmed` plus which
keys the diff added. Do not write `none` for that case.

The pin commit includes every missing or stale edit whose value the operator has already chosen.
Skip secret generators unless startup needs a new secret. Never commit decrypted secrets.

## Where the checklist file goes

`/tmp/abcdeploysteps/metaboost-alpha-<YYYYMMDD-HHMM>.md`

Create the directory if needed. Not in the git repo. No secrets. The chat reply is the same
checklist, with the blockers (or "clear") first.

## How to write the file

Short headings, ordered steps, copy-paste commands. Almost no explanation. Fill in the real pin,
version, and commit range. Until **Publish (staging)** finishes, the new tag is
`<X.Y.Z-staging.N from the Publish (staging) log>`.

The file starts with `Clear to deploy.`, the commit range, and the `Env:` line from **Env since
the last pin**.

Operator commands are fish-safe (**fish-operator-commands**): fence labeled `bash`, no heredoc,
no `VAR=value command`, no `[[ ]]`.

Name the cwd in bold before each fence. **Root** means this repo's root. GitOps commands are a
terminal whose cwd is the `metaboost.cc` repo root.

### Step numbers

Label every operator step `<number><letter>`: `1a`, `1b`, `2a`, `3a`, `3b`, `3c`.

The number is one terminal. Letters in that number run there, in order. Do not paste `1b` into a
different terminal, and do not paste it until `1a` in that terminal has finished.

A different number is a different terminal. It can run beside the others when the start condition
on its first letter says so. Put that start condition on the first letter (`2a` starts with `1a`
when its lane allows it). GitOps starts when Publish (staging) has created the tag.

When a step has a command and a prompt/answer table, the command fence comes first and the table
follows it.

When a later step must wait for auto-sync, a workflow, or any other background finish, the step
in front of it is a command that blocks until that condition is true and exits 0. The operator
runs the next command only after that one returns. Do not write "after it is healthy" without
that command. A timeout means stop.

For this cluster, run that wait from the `metaboost.cc` repo root so `git rev-parse HEAD` is the
pin commit. The first wait returns when each named Argo app is synced to that commit. The next
wait returns when those apps are Healthy.

The recipes below use `1.` `2.` `3.` as content order. Those are not the labels in the file or the
reply. Translate them into `1a`, `1b`, `2a`, and so on when writing the checklist.

Publish has no Make target. Use `scripts/publish/` from the repo root.

### Lanes that may run at the same time

| Lane              | Starts when                                    | Terminal                   |
| ----------------- | ---------------------------------------------- | -------------------------- |
| Publish (staging) | `develop` is clean and pushed                  | **Root**                   |
| GitOps pin        | Publish (staging) succeeded and the tag exists | `metaboost.cc` repo root   |

Do not start GitOps before the tag exists. The sync script publishes from a temporary worktree.
It does not switch branches in this checkout and it does not change `node_modules`.

### Server steps

1. **Root.** If `develop` is ahead of origin, the operator pushes it. Do not push it yourself.

```bash
git status
git push origin develop
```

2. **Root.** Fast-forward `staging` from `origin/develop` and push. Docker `npm ci` runs in a
   temporary worktree. This checkout and its `node_modules` stay as they are. Publish (staging)
   creates the git tag when that workflow finishes.

```bash
./scripts/publish/sync-develop-to-staging.sh
```

3. Read `X.Y.Z-staging.N` from the workflow log. The sync script says to do that when it exits.

### GitOps steps

In one commit on `metaboost.cc`, set all of these to that tag:

- Every `https://github.com/podverse/metaboost//infra/k8s/base/...?ref=` under
  `apps/metaboost-alpha/*/kustomization.yaml`
- Every `newTag` whose image name is `ghcr.io/podverse/metaboost/` (including web and
  management-web sidecars)
- `READINESS_API_EXPECTED_RELEASE` in
  `apps/metaboost-alpha/web/source/web-sidecar.env` and
  `apps/metaboost-alpha/management-web/source/management-web-sidecar.env`

Leave Postgres tags as they are. The `Env:` line is the list of overlay edits for this release.
Include each one whose value the operator has already chosen in this same commit, before the
contract checks. A missing or stale key with no chosen value stops the commit. Do not invent a
value and do not copy an example file over the overlay.

Components are `common`, `db`, `keyvaldb`, `ops`, `api`, `management-api`, `web`,
`management-web`. There are no workers, cron, or mq apps.

**metaboost.cc repo root:**

```bash
bash ./scripts/check_metaboost_alpha_version_contract.sh
bash ./scripts/secret-generators/check_db_secret_contract.sh alpha
```

Operator pull request into `main` (Argo CD reads `main` after the merge):

```bash
git switch -c chore/pin-metaboost-alpha
git add apps/metaboost-alpha
git commit -m 'Pin metaboost-alpha to X.Y.Z-staging.N.'
git push -u origin chore/pin-metaboost-alpha
gh pr create --base main --head chore/pin-metaboost-alpha --title 'Pin metaboost-alpha to X.Y.Z-staging.N.' --body 'Pins the alpha overlay to the staging tag from Publish (staging).'
```

Sync waves: `common` (-3), `db` / `keyvaldb` (-2), `ops` (-1), `api` / `management-api` (0),
`web` / `management-web` (1). Do not add manual `argocd app sync` unless an application is stuck.
If one is stuck, sync in that order (`metaboost-alpha-common`, then `metaboost-alpha-db`, and so
on).

Before any `kubectl`, the operator confirms the context:

```bash
kubectl config current-context
kubectl config view --minify -o jsonpath='{.clusters[0].cluster.server}'
```

Before smoke, from the `metaboost.cc` repo root after the pin is pushed. The first command returns
when the public apps are synced to that commit. The second returns when they are Healthy. Run the
curls only after both return.

```bash
kubectl wait -n argocd application/metaboost-alpha-api application/metaboost-alpha-management-api application/metaboost-alpha-web application/metaboost-alpha-management-web --for=jsonpath='{.status.sync.revision}'="$(git rev-parse HEAD)" --timeout=20m
```

```bash
kubectl wait -n argocd application/metaboost-alpha-api application/metaboost-alpha-management-api application/metaboost-alpha-web application/metaboost-alpha-management-web --for=jsonpath='{.status.health.status}'=Healthy --timeout=20m
```

Smoke:

```bash
curl -fsS -o /dev/null -w '%{http_code}\n' https://alpha.metaboost.cc/
curl -fsS -o /dev/null -w '%{http_code}\n' https://api.alpha.metaboost.cc/
curl -fsS -o /dev/null -w '%{http_code}\n' https://management.alpha.metaboost.cc/
curl -fsS -o /dev/null -w '%{http_code}\n' https://management-api.alpha.metaboost.cc/
```

Canonical pin rules:
[METABOOST-PUBLISH-GITOPS-BUMP-CHECKLIST.md](/docs/development/release/METABOOST-PUBLISH-GITOPS-BUMP-CHECKLIST.md)
and the `metaboost.cc` doc `docs/k8s/metaboost-alpha/README.md`.

## Reply shape

1. Clear, or the blockers. Blockers end the reply.
2. Commits since the pinned tag, a few subjects.
3. The `Env:` line. A checklist that omits it is not done.
4. The lanes that run together.
5. The steps (same text as the file).
6. The temp file path.

Do not run the steps. If the operator later says to run one, still refuse push, secret
generation, and anything that deletes cluster data. Repeat the warning before any step in the
inadvisable list.
