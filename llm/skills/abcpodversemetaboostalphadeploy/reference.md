# `abcpodversemetaboostalphadeploy`

There is no repo word and no environment word. The command is this one name. It deploys
Podverse and MetaBoost to alpha. Do not ask which checkout. Do not ask which environment.

`abcdeploysteps` writes a checklist and does not deploy. `abcdeployrun podverse alpha` deploys
Podverse only and waits for the operator to merge the GitOps pull request. This command runs
both products through a confirmed alpha deploy. The recipes for pins, waits, migrations, smoke
URLs, and env classification stay in `abcdeploysteps`. This skill decides what may run, what
to skip, and when to stop.

## Never production

Alpha only. These are out of this command even when a pipeline is failing:

- Product `main`, `sync-staging-to-main.sh`, a `:latest` tag, or `bump-version.sh`
- A production GitOps overlay, EAS, TestFlight, Play, or a mobile store build
- `make alpha_*` (local Docker, not the live cluster)
- Any `podverse/org-shared` or `podverse/partytime` merge, push, or publish
- A partytime `staging` prerelease, a partytime `main` push, and `npm publish`

Org-shared and partytime package work is outside this command. When a product needs an
unpublished `@podverse/org-*` package, a partytime stable publish, or a Podverse lock bump for
partytime, stop that product and notify the operator. The operator runs the appropriate
package-release process (`org-packages-release` for org-shared, `standalone-package-release`
for partytime) before alpha deploy resumes. Do not merge or push those repos yourself.

Mobile changes are named in the log. This command does not build or submit them.

## Dedicated GitHub App identity

Every authenticated GitHub API, pull-request merge, and protected-branch git push in this
command must run through the dedicated least-privilege `podverse-alpha-deploy` GitHub App
helper, never through the operator's `gh` or git credentials, and never with `--admin`:

```bash
python3 <org-shared>/llm/scripts/alpha-deploy-github.py --repo <owner>/<repo> -- <command> [args...]
```

The helper reads `app_id` and `github_app_pem` from OpenBao
`secret/infra/github/alpha-deploy`, discovers the App installation for `--repo`, mints a
short-lived installation token, and injects it through `GH_TOKEN` and git's
`http.extraHeader` environment (never argv). It supports `gh`, `git`, and deploy scripts
such as `sync-develop-to-staging.sh`. Use it for every alpha deploy write/merge; plain
read-only commands and local checks need no helper.

The `podverse-alpha-deploy` App is installed only on `podverse/podverse`,
`podverse/metaboost`, `mitchdowney/k.podcastdj.com`, and `v4v-io/metaboost.cc`. It is not
installed on `podverse/org-shared` or `podverse/partytime`; do not attempt an alpha helper
command for those repos. Do not substitute the generic workstation-agent helper
(`llm/scripts/github-app-command.py`) or operator GitHub credentials for an alpha deploy
write or merge. An org-shared or partytime write is a stop and operator handoff, not a
helper call.

Before starting, the operator logs in with `bao login -no-print -method=userpass
username=operator`; the token is short-lived. If it expires during the deploy, stop and
ask the operator to log in again—do not fall back to operator GitHub credentials. No
persistent OpenBao login or keep-alive token is used for this interactive command.

## Checkouts

Podverse commands run at the Podverse repo root. MetaBoost commands run at the MetaBoost repo
root. Partytime, org-shared, `k.podcastdj.com`, and `metaboost.cc` use those checkouts. Confirm
`origin` before any push. Podverse contains `podverse/podverse`. MetaBoost contains
`podverse/metaboost`. Partytime ends with `partytime.git`. org-shared ends with
`org-shared.git`. GitOps origins end with `k.podcastdj.com.git` and `metaboost.cc.git`.
Read partytime and org-shared only for preflight and handoff; do not write in them.

Use a sibling worktree for every commit or edit. Never switch the primary checkout's branch
or write in it. Release-note and lockfile commits land on `develop`: create a sibling
worktree from `origin/develop`, make the commit there, and push `HEAD:develop` only when it
is a fast-forward. When that worktree is dirty, or the push would not be a fast-forward,
stop that product. The sync script itself publishes `origin/develop` from a temporary
worktree and does not need a primary checkout `HEAD` to be `develop`.

The agent runs the commands. Do not hand a step that is allowed and succeeding to the operator
as a paste. A stop names the blocker and the one human step.

When invoked through the dedicated App helper, Cursor's shell hook allows this command's
product `develop` push, `sync-develop-to-staging.sh`, and pull request merge without
`--admin` only in the installed alpha-deploy repos (`podverse/podverse`,
`podverse/metaboost`, `mitchdowney/k.podcastdj.com`, `v4v-io/metaboost.cc`). Using operator
GitHub credentials is forbidden. The allow does not include an org-shared or partytime merge
or push; those stop for operator package release. It still asks for every other risky
command, including a `main` push, force-push, and `sync-staging-to-main.sh`. A missing
transcript keeps the ask. OpenCode still asks for skill-gated writes. The generic
workstation-agent helper (`llm/scripts/github-app-command.py`) is classified with normal
shell rules, not this alpha exception. Beta and production stay out of this command.

## Log

Write `/tmp/abcpodversemetaboostalphadeploy/<YYYYMMDD-HHMM>.md` at the start. Append after each
phase: what ran, the SHA or tag, and the result. No secrets and no decrypted env.

On a later run, read the newest log and the git and Actions state. Continue the unfinished
phase. Do not start a second publish for a SHA that already has a staging tag or an in-progress
`publish-staging.yml` run. Org-shared and partytime publishes belong to the operator; do not
start or resume one from this command. When a run stopped for package work, log the handoff and
resume only after the operator confirms the package-release process finished.

## Stop before any write

Investigate both products, org-shared, partytime, and both GitOps repos before the first push,
merge, or sync. List every blocker in the log and the reply. Then continue only with a product
that is clear. A blocked product does not get a package handoff "ahead of" the block. Notify the
operator for org-shared or partytime package work only when at least one product that needs it
will continue.

Stop that product before any write when:

- OpenBao is not logged in (`bao token lookup` fails) or the alpha-deploy App helper cannot
  authenticate for a required repository. This stops both products; ask the operator to run
  `bao login -no-print -method=userpass username=operator` instead of using operator GitHub
  credentials.
- The worktree is dirty for a reason other than notes, a vulnerability fix, or a mechanical
  lint autofix this command is about to commit. List the paths. For `org-shared` inside a
  product repo, follow **Dirty org-shared** in `abcdeploysteps`. When its checkout is clean
  and only behind the recorded commit, run `git submodule update --init --recursive` from
  the product repo root yourself, recheck, and continue. For the other cases, stop and give
  the matching command from **Dirty org-shared**. Do not stash or restore the submodule
  yourself.
- Local `develop` has diverged from `origin/develop` (not a fast-forward).
- `origin/staging` is not a fast-forward ancestor of `origin/develop`. Do not force-push.
- `release-notes/<X.Y.Z>.md` cannot be written from the scratchpad or from the commits, because
  the commits do not support a note. Do not invent one. An empty scratchpad with a missing file
  is not this stop. **Release notes** below fills it.
- The range needs a database wipe, a migration squash reload, a PVC delete, or a namespace
  teardown. A new `NNNN_*.sql` is a migrate job, not a wipe.
- **Env since the last pin** in `abcdeploysteps` is `missing`, `stale`, or `unconfirmed` for a
  key this command must not guess. See **GitOps files**. `Env: none` continues.
- The pinned value is not a real tag. Say so. Do not invent the pin.
- The kubectl context cannot see that product's namespace (`podverse-alpha` or
  `metaboost-alpha`). Do not switch context.
- GitOps `main` cannot accept the pin pull request (no push permission, or a review this token
  cannot satisfy). Check before publishing images.
- Partytime `develop` is dirty, or local partytime `develop` has diverged from
  `origin/develop`, when Podverse needs partytime work. Stop Podverse and hand off to the
  operator.
- Podverse needs partytime package work: `origin/develop` has unpublished stable changes
  (`src/`, `package.json`, or `package-lock.json` since the newest stable tag), npm `latest`
  is ahead of the Podverse lock, or the computed stable version is outside the range Podverse
  declares. Stop Podverse and notify the operator to run `standalone-package-release`. Do not
  publish partytime, merge a partytime pull request, push partytime `develop` or `main`, or
  update the Podverse lock yourself. Resume after the operator confirms the release and lock
  status.
- A shipping product needs an unpublished `@podverse/org-*` export that is only on `origin/main`
  with a failed publish workflow or on an open org-shared pull request. Stop that product and
  notify the operator to run `org-packages-release`. Do not merge or push org-shared, run
  `npm publish`, or update the consumer lockfile yourself. Resume after the operator confirms
  the package is published and the product lock status is ready for alpha.
- org-shared needs a new package whose trusted publisher is not registered. Stop and notify the
  operator; do not merge that pull request.
- An org-shared pull request that would have to merge is not limited to `packages/` and the
  version-range edits **org-packages-release** requires. Stop and name that to the operator;
  do not merge it.

A docs-only, test-only, or `.cursor/`-only diff is nothing to ship. Skip that product. Say the
cluster is already on the pinned tag. Do not publish org-shared or partytime for a product
that is skipped. If a skipped product still needs org-shared or partytime package work, stop
and notify the operator instead of starting a package release.

## Order

1. Preflight, as above. Write the blocker list before any push.
2. If preflight found org-shared or partytime package work for a product that would otherwise
   continue, stop that product and notify the operator. Resume it only after the operator
   completes the package-release process.
3. Podverse, when it is clear and has server changes: notes, vulnerability fix, local lint,
   `develop` fast-forward, staging sync, GitOps pin, cluster confirm.
4. MetaBoost, the same way, when it is clear and has server changes.

Finish or stop Podverse before starting MetaBoost's sync. A Podverse stop does not cancel a
clear MetaBoost deploy.

## Nothing to ship

Last server deploy is the immutable tag pinned in GitOps, not floating `:staging`. Use **What
changed** in `abcdeploysteps` for that product. Server paths are apps other than mobile,
packages, Dockerfiles, and `infra/k8s/base/`. When those paths did not change, skip the
product. MetaBoost has no mobile lane. If Podverse needs an org-shared or partytime package
release or a partytime lock bump, stop and hand that package work to the operator; do not
deploy around it.

## Release notes

This command writes the notes. `abcreleasenotes` is the editing rules (audiences, six bullets,
delete consumed scratchpad files, do not invent a change). The "do not commit" line in that
skill does not apply here.

On the product `develop`, when the scratchpad has entries or `release-notes/<X.Y.Z>.md` is
missing or empty for the root `package.json` version:

- Follow `abcreleasenotes` for that repo. Podverse also writes the store and web files that
  skill requires when those surfaces changed. This command still does not build mobile.
- Commit in that `develop` worktree: `Write release notes for X.Y.Z from the release scratchpad.`
- `git push origin HEAD:develop` only when that push is a fast-forward.

Do not leave the scratchpad occupied. The staging sync refuses while it is.

## Package work handoff

Run **Owned packages** in `abcdeploysteps` during preflight to see which package versions each
product needs. This command does not publish, merge, or push `org-shared` or `partytime`, and
does not change their consumer lockfiles. A lock that is only behind npm, with no missing
export, does not by itself stop the product. When a package release or lock bump is needed,
stop that product and hand it off to the operator.

### org-shared

When a shipping product needs an `@podverse/org-*` export that npm does not yet have, and that
export is on `origin/main` or on one open pull request into `main`:

- Stop that product and notify the operator to run `org-packages-release`.
- Do not merge the org-shared pull request, push org-shared `main`, run `npm publish`, or
  update the consumer lockfile yourself. Name the package, needed export, and whether a pull
  request is limited to `packages/` plus the version-range edits `org-packages-release`
  requires.
- Already on `origin/main` and the publish workflow failed: read the log, name it, and hand off
  to the operator. Do not run `npm publish`.
- Resume the alpha deploy only after the operator confirms the package is published and the
  product lock status is ready for alpha.

### partytime

MetaBoost does not depend on it. Partytime has no alpha track and publishes from `develop` as
a staging prerelease and from `main` as `latest`; alpha uses `latest` only. Follow
**standalone-package-release** and partytime `scripts/publish/README.md` for the operator's
release process, not as commands for this agent.

When Podverse will continue and any of these is true:

- `git diff --name-only` from the newest stable `vX.Y.Z` tag to partytime `origin/develop`
  includes `src/`, `package.json`, or `package-lock.json` (unpublished stable changes);
- npm `latest` is ahead of the version locked in Podverse `package-lock.json` or
  `apps/mobile/package-lock.json` and the declared range accepts it (lock bump due);
- `node scripts/publish/plan-release.mjs --channel latest` computes a stable version outside
  the range Podverse declares;

stop Podverse and notify the operator to run the partytime package-release process. Do not
merge or push partytime `develop` or `main`, merge any partytime pull request, run
`./scripts/publish/open-release-pr.sh`, publish `staging` or `latest`, or update the Podverse
locks yourself. Resume Podverse only after the operator confirms the partytime release and
lock state.

### metaboost-signing

Do not publish it yourself and do not merge a pull request in order to publish it. Commits
already on MetaBoost `develop` ship inside the alpha image. A release-notes commit must not
include signing source.

## Vulnerabilities

The staging sync and **Publish (staging)** run `scripts/lib/check-audit-gate.sh` with the
advisory ID list already in that product's publish scripts. The same list is documented in
the product's npm audit allowlist. Moderate and above fails the gate except those IDs. Low
is allowed.

Run that gate before the sync, with that same ID list, when Docker is available. When it
fails on an advisory that is not in that list, one safe fix is allowed, then the gate runs
again:

- A lockfile change that stays inside the existing `package.json` range and removes the
  advisory, or
- An open Dependabot or Renovate pull request that only bumps that dependency. Renovate merges
  only after the bot account check (`renovate[bot]`, id `29139614`, type `Bot`).

Commit on a branch, open the pull request into `develop`, and merge it when checks are green.
Then fast-forward `develop` if the merge did not already update `origin/develop`.

Stop, and do not sync, when the fix would add a new advisory id to the gate, run
`npm audit fix --force`, add an override, widen a range to a new major, or change application
code. One fix. If the gate still fails, stop that product.

## Local lint before the sync

For each product that will ship, run this from that repo root after the notes and any
vulnerability fix, and before the `develop` push and before `sync-develop-to-staging.sh`. Do
not start that product's sync, GitOps pin, or cluster waits until this step has finished.

```bash
npm run lint:build:fix
```

That script installs stale dependencies, builds packages, then runs the lint summary **Publish
(staging)** uses, in fix mode. ESLint `--fix` and Prettier write run. Type-check runs.
Podverse includes the mobile app. MetaBoost includes `security:check`.

When the command rewrites files and the diff is only that autofix (formatting, import order,
and the same class of mechanical lint):

- Commit on `develop`: `Fix lint so the staging publish can run.`
- Fast-forward push that `develop` as in **Develop and staging**.
- Run `npm run lint`. It must exit 0 before the sync.

Do not open a pull request for this autofix. The commit lands on `develop`.

When a failure remains that an autofix does not clear, stop that product before the sync.
Name the error. A type error, a package or app build error, a `security:check` failure, a
test failure, and any edit that changes behavior are that stop. When the working tree holds
only the autofix, commit and push that, then stop and name the remaining error. Do not repair
a type error or a behavior change in this command.

## Develop and staging

After notes, any vulnerability fix, and **Local lint before the sync**, on that product:

1. `git push --no-verify origin develop` when local `develop` is strictly ahead of
   `origin/develop` and the push is a fast-forward. The local pre-push hook rejects a push
   while the checkout is on `develop`. This command uses `--no-verify` only for that
   fast-forward of product `develop` (notes and a mechanical lint autofix). No force. No
   other ref.
2. `./scripts/publish/sync-develop-to-staging.sh` with no flags. That script pushes `staging`
   and waits for **Publish (staging)**. Do not pass `--dry-run` on a real run. Do not push
   `staging` any other way.

The script prints `Tags at <sha>:` and the tags on that commit. The staging tag is the line
matching `X.Y.Z-staging.N`. Stop if that line is missing, appears more than once, or ends in
`.N`.

## GitOps files

Wait until the sync exits 0. Run **Env since the last pin** from `abcdeploysteps` against the
new tag and the previous pin.

The pin itself is not a guess. In one commit, set every pin site `abcdeploysteps` lists for
that product to the new tag (`?ref=`, `newTag` for that product's `ghcr.io` images, and the
release env keys named there). Leave Postgres, Valkey, and ActiveMQ tags as they are. Apply
the replace from the GitOps repo with `git grep -l` piped to `xargs perl -pi -e`.

Then the best guess, still in that commit, and only when it is mechanical:

- A base manifest change ships through `?ref=`. Do not copy base files over the overlay.
- A new key that is already in the base env and not overridden ships with the pin. Leave the
  overlay alone.
- An overlay key that copies the old base value, where the base value changed, and the key is
  not a URL, host, secret, or feature flag: set it to the new base value. Log the key name.
  Do not log either value.
- A new resource line in a base kustomization, when the matching alpha component lists
  resources by that same relative path and sibling components already include it: add the line.

Stop the pin commit when a required key is missing or empty, when a URL, host, secret, or
feature flag is stale, or when an overlay is shaped differently from the base and the right
edit is unclear. Name the key or file. Do not invent a value. Do not decrypt a secret. Do not
copy an example file over the overlay. Do not run a secret generator.

Run the two `git grep` checks and both contract scripts from `abcdeploysteps`. A hit or a
failing script stops the commit. Fix a leftover placeholder of the old pin. Do not weaken the
script.

Branch `chore/pin-podverse-alpha` or `chore/pin-metaboost-alpha`, from current `origin/main`.
Push that branch. Open a pull request into `main` whose only diff is the pin and the mechanical
overlay edits above. `gh pr merge --merge` when checks are green. Do not use `--admin`. Do not
push `main` directly. If the merge method is rejected, use the method the error names, still
only for that pull request. If reviews block it, stop. Images may already be published. Say
that, and do not claim the cluster moved.

## Cluster

Do not change kubectl context. Record the context and the API server. `kubectl get namespace`
must show `podverse-alpha` or `metaboost-alpha` before any wait.

Follow the GitOps waits, bootstrap job, **Pending migrations**, public-app waits, and smoke
curls in `abcdeploysteps` for that product. Create each manual job once. A failed migration
job is a stop. Read the log. Do not create it again. Do not delete a PVC.

One web or management-web restart from the sidecar race is expected. More than one is a stop.
Manual `argocd app sync` only when an application is stuck, one app at a time, in the wave
order that skill lists.

The deploy is confirmed when `db` and `ops` are synced to the pin commit and Healthy, each
pending migration logged an `APPLY` line, the public apps are synced to the pin commit and
Healthy, and the smoke curls returned success.

Do not wait for `podverse-alpha-cron` to become Healthy. That app stays Degraded while any
CronJob's last run failed, including a last run on the previous tag whose next schedule is
hours or a day later. Do not poll until a later CronJob fires, and do not add a wait that
returns only when every CronJob has succeeded on the new tag.

After the new tag is live, read CronJobs whose last run is after the pin. A job that already
ran on the new tag and failed is a stop. Read the log. Name each CronJob whose last run
failed on the previous tag and whose next schedule is later. Leave those runs to the
schedule.

## When a pipeline fails

Read the failed log before the next write. Keep going only while the next action is on the
allowed list and is not in **Never production** or the destructive list in `abcdeployrun`
(data wipe, force-push, secret generation, third-party image tags, context switch, retrying a
failed migration).

- Runner, network, or registry blip on the same SHA: `gh run rerun` of the failed job, at most
  twice, with no code change between them.
- Audit gate: the one vulnerability fix above. Then stop if it still fails.
- Lint or format that `npm run lint:build:fix` can clear: commit and fast-forward `develop`
  as in **Local lint before the sync**, then run the sync again. One such recovery. The same
  files failing again stops.
- A type error, or any other failure an autofix does not clear: stop. Name the log and the
  next human step.
- The same failure after one fix or two reruns: stop. Name the log and the next human step.

Do not skip a test, disable a check, or empty the scratchpad without writing the notes.

## Reply

For each product, say one of: alpha is serving the new tag, the product was skipped because
nothing shipped, or why it stopped. Include the tag, the GitOps commit, migration `APPLY`
lines when they ran, smoke status codes, and the log path. Name each leftover CronJob whose
last run failed on the previous tag and whose next schedule is later. Name mobile only to say
this command did not build it. If the run stopped for org-shared or partytime package work,
name the package or version and the operator package-release process to run before alpha
deploy resumes; this command does not publish org-shared or partytime. A reply that stops at
the pin while migrations are pending is not finished.
