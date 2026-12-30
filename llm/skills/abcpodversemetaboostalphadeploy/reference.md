# `abcpodversemetaboostalphadeploy`

Deploys Podverse and MetaBoost to alpha through the deterministic CLI at
`scripts/alpha-deploy/cli.py` in the org-shared checkout (from a consumer repo, use
`org-shared/scripts/alpha-deploy/cli.py`). There is no repo word and no environment word.
Do not ask which checkout or environment.

## Never production

Alpha only. Out of scope even when a pipeline fails:

- Product `main`, `sync-staging-to-main.sh`, `:latest`, `bump-version.sh`
- Production GitOps overlays, EAS, TestFlight, Play, mobile store builds
- `make alpha_*` (local Docker)
- Any `org-shared` or `partytime` merge, push, publish, or consumer lockfile edit
- Third-party image tag changes (Postgres, Valkey, ActiveMQ)
- Database wipes, PVC deletes, namespace teardown, secret generation/decryption

Mobile changes are named in the report. This command does not build or submit them.

Podverse and MetaBoost GHCR images are public and pull without `imagePullSecrets`; do not create
`github-registry-secret`. If a private GHCR package ever needs cluster pulls, follow the rare
classic-PAT exception in [/docs/GITHUB-TOKEN-POLICY.md](/docs/GITHUB-TOKEN-POLICY.md).

## Identity and approvals

The CLI mints short-lived `podverse-alpha-deploy` GitHub App tokens in process from OpenBao
`secret/infra/github/alpha-deploy`; it never uses the operator's `gh` or git credentials.
It rewrites SSH GitHub remotes to HTTPS so every push uses that token.

The permitted commands are:

```bash
python3 <org-shared>/scripts/alpha-deploy/cli.py preflight --json
python3 <org-shared>/scripts/alpha-deploy/cli.py prepare-notes --product <podverse|metaboost>
python3 <org-shared>/scripts/alpha-deploy/cli.py ship --product <name> [--notes-worktree <name>=<path>]
```

`preflight` and `prepare-notes` are read-only/local and allowed without a prompt. `ship` asks
once, early, then runs all deploy writes internally. Do not hand-edit permissions, use raw
`git push`/`gh pr merge`, or invoke any separate GitHub App helper.

This admin-only deploy helper reads `secret/infra/github/alpha-deploy` and still requires an admin
OpenBao login (`operator`, or a per-person admin user with the `openbao-operator` policy), not the
daily `workstation-<handle>` login. If `preflight` reports OpenBao is not logged in, ask the
operator to run the admin/break-glass login:

```bash
bao login -no-print -method=userpass username=operator
```

Then rerun preflight. Do not use operator GitHub credentials.

## Run order

1. Run `preflight --json`. It checks OpenBao TTL, kubectl context/namespaces, repo origins,
   clean worktrees/submodules, fast-forward ancestry, pinned tags, owned packages, env diffs,
   cluster pod failures, cluster migration history, scratchpad, and GitHub App installation.
2. Read each product's status: `clear`, `skipped`, or `blocked`.
   - Relay every blocker. `blocked` conditions include package handoffs, dirty worktrees,
     missing env keys, stale sensitive env keys, unconfirmed migrations, wrong context, and
     pods stuck waiting (`ErrImagePull`, `ImagePullBackOff`, `CrashLoopBackOff`, and similar).
   - `skipped` means no server changes since the pinned tag; say the cluster is already on
     that tag.
   - If no product is `clear`, stop. No notes, no ship.
   - Package handoffs (`org-shared` or `partytime`) stop that product. Do not merge, push,
     publish, or update consumer locks. Tell the operator the package/version and the
     `org-packages-release` or `standalone-package-release` process to run.
3. For each `clear` product whose report shows release notes are needed:
   - Run `prepare-notes --product <name>` and use the returned worktree path under `worktrees/`.
   - Follow `abcreleasenotes` (Podverse also writes required mobile/web files when those
     surfaces changed). Never invent a change.
   - In that worktree, delete consumed scratchpad entries and commit locally:
     `git add release-notes && git commit -m "Write release notes for <X.Y.Z> from the release scratchpad."`
     Do not push; `ship` pushes it.
4. Run `ship` for the clear products, passing each prepared notes worktree with
   `--notes-worktree <name>=<path>`. This is the one approval. `ship` owns lint/autofix,
   audit gate (at most one safe lockfile fix), develop fast-forward, staging sync,
   `Publish (staging)` wait, tag resolution, env recheck, GitOps pin branch/PR/merge,
   Argo CD waits, bootstrap check, pending migrations (each manual job once), public waits,
   CronJob check, smoke curls, and log writes. Do not duplicate any of those commands by hand.
   - While `ship` runs, its phase headings stream to stderr and the full log updates at the
     path printed on start. If it appears idle, read that log to name the current phase; do
     not assume it is doing work silently.
   - Argo CD waits poll application status and fail fast on a pod stuck in a container waiting
     reason such as `ErrImagePull` or `ImagePullBackOff`. Relay the pod/image/error message.
     A GHCR `401`/`403` means the namespace `imagePullSecret` is invalid or missing registry
     permission; secret rotation is an operator-only step. Do not edit, decrypt, or recreate
     secrets yourself.
5. If `ship` stops, read the JSON error and the log named in it. Report the failing phase,
   log path, and the single human next step. Do not retry destructive steps or rerun a failed
   migration job. A type/lint failure beyond autofix or a second failure is a stop.

## Never bypass the CLI

The CLI enforces: linked worktrees under `worktrees/` only (primary checkouts are never edited), same-product
order before starting the next product's sync, no force pushes, no `--admin`, no production
refs, no package publishes, migrations once per pending file with `APPLY` evidence, and a
structured log `/tmp/abcpodversemetaboostalphadeploy/<YYYYMMDD-HHMM>.md`.

## Reply

For each product say: alpha serves the new tag, skipped (nothing shipped), or stopped and why.
Include tag, GitOps commit, migration `APPLY` lines, smoke status codes, leftover CronJobs
whose last run failed on the previous tag with a later schedule, and the log path. Name mobile
only to say this command did not build it. If stopped for org-shared/partytime package work,
name the package or version and the operator package-release process needed before resume.
