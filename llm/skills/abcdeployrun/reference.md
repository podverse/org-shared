# `abcdeployrun`


## Repo

The word immediately after the command is the repo. Do not infer it from the open
workspace, the open files, or a GitHub URL. If that word is missing, or it is not
`podverse` or `metaboost`, ask and stop.

`abcdeployrun metaboost` stops. MetaBoost has no unattended alpha deploy command. Use `abcdeploysteps metaboost alpha` for a checklist. Do not run a Podverse deploy. Do not follow the Podverse procedure below.

Both products, release notes, the package publishes alpha needs, and the GitOps merge are
**abcpodversemetaboostalphadeploy**. This command stays Podverse alpha only, and it still
waits for the operator to merge the GitOps pull request.

`abcdeployrun podverse` follows the rest of this skill.

The operator is leaving the agent to deploy. Run the server path below. Do not stop to ask
while a step is inside the allowed list and is succeeding.

`abcdeploysteps` writes a checklist and does not deploy. This command is the one that deploys.
The "do not run" lines in that skill do not apply here. Its server and GitOps sections are the
recipe for commands, waits, and what "healthy" means. This skill decides what may run.

## Stop before anything destructive

Alpha being disposable does not make an unusual destructive action okay. The operator is away
and did not approve it in this conversation.

Stop, write the concern in the log, and do not run the command when the next action would:

- Delete or wipe data, a PVC, a namespace, a pod, a job, or an Argo application
- Run `apps/podverse-alpha/scripts/ops/reset-alpha-db.sh` or any database reset
- Force-push, rebase published history, or delete a branch or worktree
- Promote `staging` to `main`, run `sync-staging-to-main.sh`, or publish `:latest`
- Run `bump-version.sh`, an EAS build or submit, or change a bundle id
- Generate, rotate, or decrypt a secret, or commit decrypted secret material
- Change a third-party image tag (Postgres, Valkey, ActiveMQ)
- Switch kubectl context, or act on a context that cannot see `podverse-alpha`
- Invent an env value, feature flag, or overlay edit that is not the release pin
- Retry a failed migration or bootstrap job, or delete the PVC after a failure

If you are unsure whether a command is destructive, and it is not in **Allowed actions**, stop.
Do not pick a milder substitute and continue.

## The repo and the environment are required

`abcdeployrun` is three words. The second word is the repo. The third word is the environment.

- `abcdeployrun podverse alpha` — run
- `abcdeployrun podverse beta` — stop. Beta is not stood up.
- `abcdeployrun podverse production` — stop. Do not promote `main`.

This skill applies only when the repo word is `podverse`. Do not infer the repo from the open
workspace. Do not assume alpha. If either word is missing, ask and stop.

Mobile is out of this command. If `apps/mobile/` changed, say so in the log and do not build or
submit.

## Where the work runs

Podverse commands run at the Podverse repo root. GitOps commands run at the `k.podcastdj.com`
checkout. The primary checkout is read-only for every repo; use a sibling worktree for every
edit, commit, and branch. Confirm `origin` before any push. Podverse's origin contains
`podverse/podverse`, and the GitOps origin ends with `k.podcastdj.com.git`. If either primary
checkout is dirty, stop.

The agent runs the commands in its own shell. Do not hand the running steps to the operator as
a paste. A stopped run tells them why and the single next human step.

`make alpha_*` is local Docker. It does not deploy `alpha.podcastdj.com`. Never run it here.

## Log

Write `/tmp/abcdeployrun/podverse-alpha-<YYYYMMDD-HHMM>.md` at the start. Append after each
phase: what ran, the SHA or tag, and the result. No secrets or decrypted env.

On a later run, read the newest log and the git and Actions state. Continue the unfinished
phase. Do not start a second publish for a SHA that already has a staging tag or an in-progress
`publish-staging.yml` run.

## Preflight

Stop before any push when any of these is true:

- Podverse worktree is dirty (`git status --porcelain`). List the paths. A path other than
  `org-shared` stops the run. When that submodule is a dirty path, follow **Dirty org-shared**
  in `abcdeploysteps`. When its checkout is clean and only behind the recorded commit, run
  `git submodule update --init --recursive` from the repo root yourself, recheck, and
  continue. For the other cases, stop and give the commands from **Dirty org-shared** in
  order. Do not stash or restore the submodule yourself. Do not tell them to stash the
  Podverse root for that path.
- The release scratchpad is not empty: any file other than `README.md` under
  `release-notes/scratchpad/`, or a leftover `release-notes/scratchpad.md` that still has
  entries. The next human step is **abcreleasenotes**, committed on `develop`. Do not run
  that command yourself.
- **Owned packages** in `abcdeploysteps` finds a locked `podverse-*` or `@podverse/*` version
  that cannot satisfy an import on `origin/develop`. Write the check in the log either way.
  A lock that is only behind npm does not stop the run. Do not bump a lockfile.
- `release-notes/<X.Y.Z>.md` is missing or empty for the root `package.json` version.
- `origin/staging` is not a fast-forward ancestor of `origin/develop`.
- Local `develop` has diverged from `origin/develop` (not a fast-forward).
- `gh auth status` is not logged in.
- The commit range needs a database wipe, a migration squash reload, a PVC delete, or a
  namespace teardown.
- Nothing on the server has changed since the pinned tag (see **What changed** in
  `abcdeploysteps`). Say the cluster is already on that tag.
- The pinned value is not a real tag. Say so and stop. Do not invent the pin.

A docs-only, test-only, or `.cursor/`-only diff is nothing to ship.

## Allowed actions

Only these writes, and only after preflight passes:

1. Podverse: from the repo root, `git submodule update --init --recursive` when the
   `org-shared` checkout is clean and only behind the recorded commit, then recheck
   `git status --porcelain`.
2. Podverse, on `develop` only: `git push origin develop` when local `develop` is strictly
   ahead of `origin/develop` and that push is a fast-forward. No force, no other ref.
3. Podverse: `./scripts/publish/sync-develop-to-staging.sh` with no flags. That script pushes
   `staging` and waits until **Publish (staging)** finishes. Do not pass `--dry-run` on a real
   run. Do not push `staging` any other way.
4. `k.podcastdj.com`: in a sibling worktree from `origin/main`, one commit on
   `chore/pin-podverse-alpha` whose only change is the alpha pin described under
   **Env and pin**, then `git push -u origin chore/pin-podverse-alpha` and a pull request
   into `main`. Never switch the primary checkout's branch or edit it. Do not push `main`.
   Stop if that branch is not based on current `origin/main`. The kubectl waits start after
   the operator merges the pull request.
5. The kubectl reads, waits, and `create job --from=cronjob/...` commands in the GitOps section
   of `abcdeploysteps`. Create each manual job once. Manual `argocd app sync` only when an
   application is stuck, one app at a time, in the wave order that skill lists.

Read-only `git`, `gh run list`, `gh run view`, and `kubectl get` / `kubectl logs` are fine.

## Env and pin

Wait until the sync script exits 0 and prints one tag matching `X.Y.Z-staging.N`. Stop if that
line is missing, appears more than once, or ends in `.N`.

Run **Env since the last pin** from `abcdeploysteps` against this tag and the previous pin
before editing GitOps. `Env: none` continues. `missing`, `stale`, or `unconfirmed` stops the
run. Name each key in the log. Do not add a value, do not copy an example file over the alpha
overlay, and do not run a secret generator. Mobile keys are named in the log only. This command
does not set EAS env.

Then, in `k.podcastdj.com`, replace the old pin with that tag everywhere `abcdeploysteps` lists
(`?ref=`, `newTag` for `ghcr.io/podverse/podverse/`, `API_RELEASE`,
`READINESS_API_EXPECTED_RELEASE`).
The agent shell is zsh. Apply the replace with `git grep -l` piped to `xargs perl -pi -e`, not
with fish command substitution.

Run the two `git grep` checks and both contract scripts from that skill. A hit or a failing
script stops the run before the commit.

## Cluster

Do not change kubectl context. Before the first kubectl write, record the context and the API
server, and run `kubectl get namespace podverse-alpha`. Stop if that namespace is not found.

The merged pull request is not the end of the run. Do not answer that the pull request is
open and leave
the migrate commands for a later message. Syncing the new tag does not apply SQL to a database
that already exists. The new API stays in `wait-app-migrations`, and web stays Degraded, until
every pending file is applied.

Then follow the GitOps waits in `abcdeploysteps`: `db` and `ops` synced and Healthy, the
bootstrap job, then **Pending migrations** from that skill. Run that check before the public
app waits. Confirm the ops migration ConfigMap for that database lists each pending filename
before creating the job. A file missing from `linear_migration_history` is pending even when
`<pinned-tag>..origin/develop` does not add it. Create the matching migrate job once, wait
for it, and read the log for an `APPLY` line for each pending filename. `Migrations: none`
means skip the job. `unconfirmed` means stop. Then the public apps synced and Healthy, then
the four smoke curls. Do not wait for `podverse-alpha-cron` to become Healthy, and do not
poll until a later CronJob fires. A job that already ran on the new tag and failed is a stop.
Name each CronJob whose last run failed on the previous tag and whose next schedule is later.
Leave those runs to the schedule.

A timeout, a failed job, or a pod stuck in `Init:` is a stop. Read the log the skill names.
Do not create the job again. One web or management-web restart from the sidecar race is
expected. More than one restart is a stop.

Public hosts, after both public waits return:

- `https://alpha.podcastdj.com/`
- `https://api-alpha.podcastdj.com/api/v2/`
- `https://management.alpha.podcastdj.com/`
- `https://management-api.alpha.podcastdj.com/`

## Reply

When the run finishes, say whether alpha is serving the new tag or why it stopped. Include the
tag, the GitOps commit, the `APPLY` lines for each pending migration, smoke status codes when
they ran, and the log path. Name each leftover CronJob whose last run failed on the previous
tag and whose next schedule is later. A reply that stops at the pin while migrations are
pending is not finished. Mention mobile only to say this command did not build it.
