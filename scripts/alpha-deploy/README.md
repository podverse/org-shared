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
  `--notes-worktree` override), runs read-only workspace validation (package build, lint,
  audit gate), the develop push, `sync-develop-to-staging.sh`, waits for
  `Publish (staging)`, resolves the staging tag, rechecks env, creates/merges the GitOps pin
  PR, runs Argo CD waits, bootstrap verification, pending migrations once each, public-app
  waits, smoke checks, CronJob checks, and logs each phase. It mints the
  `podverse-alpha-deploy` App token in process from OpenBao
  `secret/infra/github/alpha-deploy` and uses that App environment for every remote Git
  operation: product worktree fetches/tags/pushes and submodule updates use the product repo
  token, and GitOps worktree fetch/push/main fetch use the GitOps repo token (including
  `prepare-notes` and ship's temporary worktrees; `stitch-notes` is local-only). SSH GitHub
  remotes are rewritten to HTTPS with the App token so no operator Git credentials are used.
  Deploy child processes also run with `GIT_TERMINAL_PROMPT=0` and `GH_PROMPT_DISABLED=1`;
  a missing App installation or permission fails fast with a clear non-zero error instead of
  prompting for a username/password.
- Workspace validation commands (`npm run build:packages`, `npm run lint`,
  `scripts/lib/check-audit-gate.sh`) are read-only and run inside an ephemeral Linux
  `org-sandbox` container for the product ship worktree, never on the macOS host.
  `build:packages` runs first because `npm run lint` skips type-check and exits 1 when
  package builds are stale; `Publish (staging)` runs the app build, type-check, and smoke
  gate for the shipped commit, so deploy does not duplicate those expensive steps. Deploy
  never runs lint/audit autofixes, commits, pushes, or opens fix PRs; validation failures
  stop before sync/pin with logged output tails. Each run provisions the sandbox with
  `sandbox/bin/org-sandbox up --repo <product> --worktree <worktree>`, ensures
  container-owned Linux dependencies with `sandbox/bin/org-sandbox deps --worktree <worktree>`,
  executes commands with `sandbox/bin/org-sandbox exec --worktree <worktree> -- ...`, and
  always tears it down with `sandbox/bin/org-sandbox down --worktree <worktree>` in a
  `finally` block without stopping an existing unrelated sandbox. Host root `node_modules`
  is never created and host `npm ci`/`npm install` is never run. Git commits/pushes for
  release notes and the GitOps pin stay on the host against the worktree; host
  prerequisites, OpenBao/kubectl/GitHub checks, and operator-only guards remain in the host
  wrapper.
- If workspace validation fails, fix the lint/type-check/prettier or package-build failure
  in a separate change/PR, or run the audit fix in a separate review PR/operator step (for
  example `npm audit fix --package-lock-only` or a reviewed dependency bump), then rerun
  `preflight` and `ship`.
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
