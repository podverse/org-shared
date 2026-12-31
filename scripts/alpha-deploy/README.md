# alpha-deploy

Deterministic Podverse+MetaBoost alpha deploy engine with an operator-only host wrapper.
Full runbook and OpenBao setup: [docs/ALPHA-DEPLOY.md](../../docs/ALPHA-DEPLOY.md).

Agents never run the wrapper (`scripts/alpha-deploy/run-alpha-deploy.sh`) or engine
(`scripts/alpha-deploy/cli.py`); Cursor and OpenCode hard-deny either invocation with an
operator-only refusal. Agents may author release notes/code in prepared worktrees, but only
the operator runs `ship` on the host.

```bash
cd ~/repos/pv/org-shared
./scripts/alpha-deploy/run-alpha-deploy.sh --help
./scripts/alpha-deploy/run-alpha-deploy.sh preflight --json
./scripts/alpha-deploy/run-alpha-deploy.sh prepare-notes --product metaboost
./scripts/alpha-deploy/run-alpha-deploy.sh stitch-notes --product podverse --dry-run
./scripts/alpha-deploy/run-alpha-deploy.sh ship --product metaboost
./scripts/alpha-deploy/run-alpha-deploy.sh ship --product metaboost --notes-worktree metaboost=~/repos/pv/worktrees/metaboost_alpha_notes_20261231-120000
```

The wrapper refuses to run inside `org-sandbox`/containers, checks host tooling,
OpenBao auth/policies and `secret/infra/github/alpha-deploy` key names without printing
values, sibling checkouts/origins, and kubectl context/server/namespaces, then hands off to
`scripts/alpha-deploy/cli.py` with arguments preserved. It never switches kubectl context
or prints secrets.

- `preflight` is read-only. It checks OpenBao, kubectl context and namespaces, repo origins
  and cleanliness, fast-forward ancestry, pinned tags, owned packages, env diffs, cluster
  migration history, scratchpad notes, and GitHub App authentication. It writes the run log
  under `/tmp/alpha-deploy/`.
- `prepare-notes` creates a worktree under `worktrees/` from `origin/develop` for manual
  release-note work (legacy/free-form entries or hand edits). Agents may author notes there;
  only the operator ships.
- `stitch-notes` deterministically compiles structured scratchpad fragments into the version
  note files and deletes consumed fragments. It is read-only with `--dry-run`; see
  [Release notes fragment format](../../docs/ALPHA-DEPLOY.md#release-notes-fragment-format).
- `ship` keeps its temporary release-note, ship, and GitOps pin worktrees under
  `worktrees/`. It reruns preflight, then for each clear product: automatically stitches
  structured scratchpad fragments when present (or validates/pushes a manual
  `--notes-worktree` override), runs `npm run lint:build:fix`, the audit gate (with at most
  one lockfile-only fix), the develop push, `sync-develop-to-staging.sh`, waits for
  `Publish (staging)`, resolves
  the staging tag, rechecks env, creates/merges the GitOps pin PR, runs Argo CD waits,
  bootstrap verification, pending migrations once each, public-app waits, smoke checks,
  CronJob checks, and logs each phase. It mints the `podverse-alpha-deploy` App token in
  process from OpenBao `secret/infra/github/alpha-deploy` and rewrites SSH GitHub remotes to
  HTTPS so pushes never use operator credentials.
- `ship` streams phase headings to stderr and prints the live log path on start. Argo CD
  waits poll status and fail fast when a pod is stuck in a container waiting state such as
  `ErrImagePull`, `ImagePullBackOff`, `InvalidImageName`, `CrashLoopBackOff`, or
  `CreateContainerConfigError`, instead of waiting for the full timeout. Preflight reports
  the same pod waiting failures as blockers so a broken rollout is not misreported as
  skipped.
- Structured fragment stitching fails clearly on legacy/free-form fragments, invalid schema,
  missing required note files, or audience limits, and changes no files on failure. Use the
  manual `abcreleasenotes` / `prepare-notes` + `--notes-worktree` fallback for those cases.
- A GHCR `401`/`403` in an image pull error means the namespace `imagePullSecret` is invalid
  or lacks `read:packages`; rotating that secret is an operator-only step.

Alpha only: never production/main promotion, mobile builds, package publishes, database
wipes, or secret changes. When `org-shared`/`partytime` package work is needed, the script
stops for the operator to run `org-packages-release` or `standalone-package-release`.

Tests:

```bash
cd ~/repos/pv/org-shared
python3 -m unittest discover -s scripts/alpha-deploy/tests -p 'test_*.py'
```
