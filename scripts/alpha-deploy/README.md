# alpha-deploy CLI

Deterministic preflight and deploy pipeline for Podverse and MetaBoost alpha.

Run from a consumer repo root with `org-shared/scripts/alpha-deploy/cli.py`, or from this
repo with `scripts/alpha-deploy/cli.py`.

```bash
python3 scripts/alpha-deploy/cli.py preflight --json
python3 scripts/alpha-deploy/cli.py prepare-notes --product metaboost
python3 scripts/alpha-deploy/cli.py ship --product metaboost --notes-worktree metaboost=/path
```

- `preflight` is read-only. It checks OpenBao, kubectl context and namespaces, repo origins and
  cleanliness, fast-forward ancestry, pinned tags, owned packages, env diffs, cluster
  migration history, scratchpad notes, and GitHub App authentication. It writes the run log
  under `/tmp/abcpodversemetaboostalphadeploy/`.
- `prepare-notes` creates a worktree under `worktrees/` from `origin/develop` for release-note work.
- `ship` keeps its temporary release-note, ship, and GitOps pin worktrees under `worktrees/`.
- `ship` reruns preflight, then for each clear product: validates/pushes release notes, runs
  `npm run lint:build:fix`, the audit gate (with at most one lockfile-only fix), the develop
  push, `sync-develop-to-staging.sh`, waits for `Publish (staging)`, resolves the staging tag,
  rechecks env, creates/merges the GitOps pin PR, runs Argo CD waits, bootstrap verification,
  pending migrations once each, public-app waits, smoke checks, CronJob checks, and logs each
  phase. It mints the `podverse-alpha-deploy` App token in process and rewrites SSH GitHub
  remotes to HTTPS so pushes never use operator credentials.
- `ship` streams phase headings to stderr and prints the live log path on start. Argo CD waits
  poll status and fail fast when a pod is stuck in a container waiting state such as
  `ErrImagePull`, `ImagePullBackOff`, `InvalidImageName`, `CrashLoopBackOff`, or
  `CreateContainerConfigError`, instead of waiting for the full timeout. Preflight reports the
  same pod waiting failures as blockers so a broken rollout is not misreported as skipped.
- A GHCR `401`/`403` in an image pull error means the namespace `imagePullSecret` is invalid or
  lacks `read:packages`; rotating that secret is an operator-only step.

Alpha only: never production, package publishes, database wipes, or mobile builds.

Tests:

```bash
python3 -m unittest discover -s scripts/alpha-deploy/tests -p 'test_*.py'
```
