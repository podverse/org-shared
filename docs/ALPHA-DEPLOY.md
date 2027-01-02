# Alpha deploy (operator-only)

Podverse and MetaBoost alpha deploys are **operator-only on the host** through
`scripts/alpha-deploy/run-alpha-deploy.sh` in the `podverse/org-shared` checkout. The script
checks host prerequisites and hands off to the deterministic engine at
`scripts/alpha-deploy/cli.py`.

Agents never run the wrapper or engine. They may author code and release notes in prepared
worktrees, but only the operator runs the deploy. The Cursor hook and OpenCode permissions
hard-deny agent attempts to invoke `alpha-deploy/cli.py` or `run-alpha-deploy.sh`; there is
no agent deploy approval prompt. See [BRANCH-PROTECTION.md](BRANCH-PROTECTION.md) for the
sole operator/CI Ruleset bypass exception.

## Scope and safety boundaries

- **Alpha only:** Podverse (`podverse-alpha` in `k.podcastdj.com`) and MetaBoost
  (`metaboost-alpha` in `metaboost.cc`). Beta and production have no cluster or overlay in
  this batch.
- Never production or main promotion, mobile builds, package publishes, database wipes, or
  secret changes. The engine keeps its own deterministic preflight, tag resolution, staging
  sync, GitOps pin, cluster waits, migrations, smoke checks, and logging.
- The wrapper refuses to run inside `org-sandbox` or any container (`ORG_SANDBOX_CONTAINER`,
  container environment markers, `/.dockerenv`, `/run/.containerenv`, or container cgroup
  markers).
- Coding containers never receive `podverse-alpha-deploy` credentials, kubeconfig
  (`~/.kube`), or admin/operator OpenBao tokens. The wrapper never prints secret values.
- The wrapper never switches the kubectl context. It fails if the current context, cluster
  server, or either namespace is missing.

## Host prerequisites

Run from the host workstation after `direnv allow` or in the Nix dev shell. The wrapper checks
and reports every missing item before any deploy action:

- Tools on `PATH`: `python3`, `git`, `jq`, `kubectl`, `bao`, `openssl`, `curl`, `node`, `npm`.
  If any is missing, enter the Nix dev shell or direnv from the `org-shared` checkout.
- OpenBao token: `bao token lookup` must succeed and include either the `openbao-operator`
  policy (per-person admin/break-glass identity) or the scoped `alpha-deploy` policy. Daily
  `workstation-<handle>` tokens do not qualify.
- Readable `secret/infra/github/alpha-deploy` with required key names `app_id` and
  `github_app_pem`. Values are never printed.
- Sibling primary checkouts under the repos root, each a git repository with the expected
  origin:
  - `podverse` -> `podverse/podverse`
  - `metaboost` -> `podverse/metaboost`
  - `k.podcastdj.com` -> `podverse/k.podcastdj.com`
  - `metaboost.cc` -> `podverse/metaboost.cc`
- `kubectl config current-context` and the cluster server are non-empty, and namespaces
  `podverse-alpha` and `metaboost-alpha` exist and are visible in that context.

The repos root is the parent of the primary `org-shared` checkout (for example
`~/repos/pv`). The engine uses the same layout.

## OpenBao setup and least-privilege design

Environment-scoped deploy automation uses one policy and one AppRole per environment
(`alpha-deploy` / `alpha-deploy-automation` for alpha; beta and prod use their own names
and paths). **Only alpha is created in this batch**, in the companion
`podverse/k.podcastdj.com` change. Beta and production stay design-only until those
environments and credentials exist.

- Policy `alpha-deploy`: read-only access to
  `secret/data/infra/github/alpha-deploy` (and read-self token lookup). No write, metadata
  write, admin, auth, policy, other-environment, agent, or bot paths. Agent and bot App
  paths `secret/data/infra/github/agents/*` and `secret/data/bots/*` stay denied.
- AppRole `alpha-deploy-automation`: bound to policy `alpha-deploy`, with a bounded token
  TTL and an owner-recorded `secret_id`/`role_id` lifecycle. Host-side use only; AppRole
  credentials never enter a coding container.
- Secret path `secret/infra/github/alpha-deploy` stores the `podverse-alpha-deploy` GitHub
  App `app_id` and `github_app_pem`. Set KV metadata on the path: `owner`, `purpose`,
  `environment=alpha`, `rotation_due_at`, `rotation_interval_days`, `max_ttl_seconds`, and
  `verification_method`. Record rotation and expiry ownership.
- Preserve per-person user identities and human break-glass/admin access. Do not create
  shared static userpass accounts for deploy automation. Per-person admin/break-glass
  identities keep `openbao-operator`; unattended automation uses the confined AppRole and
  short-lived tokens.
- The `podverse-alpha-deploy` App is installed only on `podverse/podverse`,
  `podverse/metaboost`, `podverse/k.podcastdj.com`, and `podverse/metaboost.cc`. It is a
  Ruleset bypass actor only on `podverse/podverse` and `podverse/metaboost`, solely as the
  operator/CI script mechanism. Do not install it on `podverse/org-shared` or
  `podverse/partytime`.
- All remote Git operations in the alpha deploy engine (fetches, tag resolution, pushes, and
  submodule updates) use the `podverse-alpha-deploy` App environment: product worktree
  operations use the product repository token, and GitOps worktree fetch/push/main fetch use
  the GitOps repository token. Deploy child processes set `GIT_TERMINAL_PROMPT=0` and
  `GH_PROMPT_DISABLED=1`. No operator Git credentials are used, and a missing App installation
  or permission fails fast with a clear non-zero error instead of prompting for a
  username/password.

Implement the alpha policy, AppRole, and path metadata in `podverse/k.podcastdj.com`, then
verify on the host without printing secret values:

```bash
cd ~/repos/pv/k.podcastdj.com
bao policy read alpha-deploy
bao read auth/approle/role/alpha-deploy-automation
bao kv metadata get secret/infra/github/alpha-deploy
```

Log in on the host with a per-person identity carrying `openbao-operator`, or obtain a
short-lived token with `alpha-deploy` from the AppRole. Never paste a secret or token into
chat or shell history.

## Operator commands

Use the wrapper on the host; arguments are passed through to the deterministic engine.

```bash
cd ~/repos/pv/org-shared
./scripts/alpha-deploy/run-alpha-deploy.sh --help
./scripts/alpha-deploy/run-alpha-deploy.sh preflight --json
./scripts/alpha-deploy/run-alpha-deploy.sh prepare-notes --product podverse
./scripts/alpha-deploy/run-alpha-deploy.sh prepare-notes --product metaboost
./scripts/alpha-deploy/run-alpha-deploy.sh stitch-notes --product podverse --dry-run
```

`preflight` is read-only. It checks OpenBao, kubectl context and namespaces, repo origins and
cleanliness, fast-forward ancestry, pinned tags, owned packages, env diffs, cluster migration
history, release-notes scratchpads, and GitHub App authentication. The log is written under
`/tmp/alpha-deploy/`.

### Release-note worktrees and manual fallback

Routine structured release-note fragments are stitched automatically by `ship`; see
[Release notes fragment format](#release-notes-fragment-format). `prepare-notes` still creates
a worktree under `worktrees/` from `origin/develop` and prints its path and next step for the
manual legacy/free-form path or a hand edit. Agents may author release notes (and code in
their normal feature worktrees) inside the prepared release-notes worktree, but only the
operator runs `ship`. The notes worktree may contain only `release-notes/` changes; the
engine commits or accepts the notes commit and pushes it during `ship`. A manual
`--notes-worktree` override disables automatic stitching for that product. Example after an
agent prepares manual notes:

```bash
cd ~/repos/pv/org-shared
./scripts/alpha-deploy/run-alpha-deploy.sh ship --product metaboost --notes-worktree metaboost=~/repos/pv/worktrees/metaboost_alpha_notes_20261231-120000
./scripts/alpha-deploy/run-alpha-deploy.sh ship --product podverse --notes-worktree podverse=~/repos/pv/worktrees/podverse_alpha_notes_20261231-120000
```

The example worktree names above are placeholders: use the exact path `prepare-notes`
reported. Run a dry run first when validating:

```bash
cd ~/repos/pv/org-shared
./scripts/alpha-deploy/run-alpha-deploy.sh ship --dry-run
```

### Release notes fragment format

Structured fragments live in each product repo at `release-notes/scratchpad/<branch>.md`
(`/` in the branch name becomes `-`). `release-notes/scratchpad/README.md` stays in git and
is never an entry file. Each fragment starts with a small YAML frontmatter block so the
deterministic stitcher can tell it apart from legacy/free-form text. One fragment may hold
one or more `##` entries; each entry may override the file defaults with plain metadata
lines before its bullets.

```markdown
---
order: 20
audiences: github, web
category: added
---

## Playlist tags

Order: 30
Audiences: github, web, mobile
Category: fixed

### GitHub
- Playlist owners can save tags on create and edit.

### Web
- Add and remove playlist tags.

### Mobile
- Add and remove playlist tags on the phone.

## Internal-only cleanup

Audiences: none
- Refactor with no shipped behavior.
```

Schema rules:

- Frontmatter keys are optional: `order` (integer, default `100`; lower sorts first),
  `audiences` (comma-separated `github`, `web`, `mobile`, or `none`; Podverse supports all,
  MetaBoost supports `github` only), and `category` (`added`, `changed`, `fixed`,
  `security`, `operator`, or `removed`; default `changed`).
- A file with no `##` entry heading is one implicit entry. Entry metadata lines
  `Order:`, `Audiences:`, and `Category:` override the file defaults. Categories sort in the
  order listed above within the same `order` number.
- Plain `- ` bullets target the entry's default `audiences` (so one entry can target
  multiple audiences with the same text). `### GitHub`, `### Web`, and `### Mobile`
  sections target exactly the named audience with audience-specific text; an entry that
  uses only sections ignores the default audiences and targets only the sections present.
  An `Audiences: none` entry with no sections is internal-only: it is consumed and reported
  without writing a note. Bullets outside sections mixed with sections still require a
  non-`none` default `audiences` value.
- `order` is the reorder control: raise or lower the number to move an entry before or after
  peers. Ties break deterministically by category, fragment path, and document order.
- Existing bullets in `release-notes/X.Y.Z.md` (and `release-notes/web/X.Y.Z.md` /
  `release-notes/mobile/X.Y.Z.md` for Podverse) are preserved first. New bullets are
  appended in sorted order; exact duplicate bullets are skipped.
- Limits are enforced, not truncated: Podverse GitHub at most 6 bullets, web at most 6
  bullets, mobile at most 4 bullets and 500 characters; MetaBoost GitHub at most 6 bullets.
  Every product version note file must exist and be non-empty after stitching. An
  over-limit or missing note result fails clearly before any file is written or fragment
  deleted.
- On success the stitcher writes the version note files, then deletes the consumed fragment
  files. It leaves `release-notes/scratchpad/README.md` in place. On any failure nothing is
  written or deleted.
- Legacy/free-form fragments (no structured frontmatter) and a non-empty leftover
  `release-notes/scratchpad.md` fail with an actionable message. Convert them to structured
  fragments, or use the manual `abcreleasenotes` / `prepare-notes` + `--notes-worktree`
  fallback; the stitcher never invents note text from free-form entries.

`ship` automatically runs the stitcher for each clear product that has structured fragments
and no legacy/invalid fragments: it creates its temporary worktree, stitches notes, commits
`release-notes/`, and pushes that notes commit to `develop` before continuing. If a product
has legacy/invalid fragments, or needs notes but has no structured fragments, `ship` stops
with the manual fallback command. Supplying `--notes-worktree` uses the manual path and
bypasses automatic stitching.

An operator can inspect or run stitching without a full deploy:

```bash
cd ~/repos/pv/org-shared
./scripts/alpha-deploy/run-alpha-deploy.sh stitch-notes --product podverse --dry-run
./scripts/alpha-deploy/run-alpha-deploy.sh stitch-notes --product metaboost --worktree ~/repos/pv/worktrees/metaboost_alpha_notes_20261231-120000
```

Consumer repos must update their `release-notes/scratchpad/README.md` and release-notes
guidance to document this structured format in separate consumer-repo changes; this
org-shared change does not edit Podverse or MetaBoost guidance.

### What `ship` does

For each clear product, the engine validates/pushes release notes, runs read-only workspace
validation (package build, lint, audit gate), the develop push,
`sync-develop-to-staging.sh`, waits for `Publish (staging)`, resolves the staging tag,
rechecks env, creates and merges the GitOps pin pull request, runs Argo CD waits and
bootstrap verification, applies pending migrations once each, waits for public apps, runs
smoke checks and CronJob checks, and logs each phase. It mints the
`podverse-alpha-deploy` App token in process from OpenBao
`secret/infra/github/alpha-deploy` and uses the App environment for every remote Git
operation (product worktree fetches/tags/pushes and submodule updates with the product repo
token; GitOps fetch/push/main fetch with the GitOps repo token), rewriting SSH GitHub remotes
to HTTPS. `prepare-notes` worktrees use the same product App environment and `stitch-notes`
is local-only. Git/gh child processes run with `GIT_TERMINAL_PROMPT=0` and
`GH_PROMPT_DISABLED=1`, so a missing App installation or permission fails fast with a clear
non-zero error rather than prompting; the engine never uses operator `gh` or git credentials.

- Workspace validation commands (`npm run build:packages`, `npm run lint`,
  `scripts/lib/check-audit-gate.sh`) are read-only and run inside an ephemeral Linux
  `org-sandbox` container for the product ship worktree, not on the macOS host.
  `build:packages` runs first because `npm run lint` skips type-check and exits 1 when
  package builds are stale; `Publish (staging)` runs the app build, type-check, and smoke
  gate for the shipped commit, so deploy does not duplicate those expensive steps. The
  engine provisions the sandbox with `sandbox/bin/org-sandbox up --repo <product>
  --worktree <worktree>`, ensures container-owned Linux dependencies with
  `sandbox/bin/org-sandbox deps --worktree <worktree>`, runs each command through
  `sandbox/bin/org-sandbox exec --worktree <worktree> -- ...`, and always tears it down with
  `sandbox/bin/org-sandbox down --worktree <worktree>` in a `finally` block without stopping
  an existing unrelated sandbox. It never runs lint/audit autofixes, commits or pushes
  validation changes, or opens fix pull requests; a validation failure stops before
  sync/pin with logged stdout/stderr tails. No host root `node_modules` is created and no
  host root `npm ci`/`npm install` runs. Host-only concerns and credentials remain in the
  operator wrapper and host-side git/kubectl/GitHub steps.
- On a workspace validation failure, fix lint/type-check/prettier or package-build errors in
  a separate change/PR, or run the audit fix in a separate review PR/operator step (for
  example `npm audit fix --package-lock-only` or a reviewed dependency bump), then rerun
  `preflight` and `ship`.

- `ship` streams phase headings to stderr and prints the live log path on start.
- Argo CD waits poll status and fail fast when a pod is stuck in a container waiting state
  such as `ErrImagePull`, `ImagePullBackOff`, `InvalidImageName`, `CrashLoopBackOff`, or
  `CreateContainerConfigError`, instead of waiting out the full timeout. Preflight reports
  the same pod waiting failures as blockers.
- A GHCR `401`/`403` in an image pull error means the namespace `imagePullSecret` is invalid
  or lacks `read:packages`; rotating that secret is an operator-only step.
- On a stop, the JSON result names the failing phase/error and the log path. Read the log,
  fix the blocker, and rerun `preflight` then `ship`. A blocked product stops; a later clear
  product may still proceed. Use the printed `remaining_worktrees` list when cleaning up.

## Both products (alpha only)

| Product  | GitOps repo             | Namespace        | Alpha hosts |
| -------- | ----------------------- | ---------------- | ----------- |
| Podverse | `podverse/k.podcastdj.com` | `podverse-alpha` | `alpha.podcastdj.com`, `api-alpha.podcastdj.com`, `management.alpha.podcastdj.com`, `management-api.alpha.podcastdj.com` |
| MetaBoost | `podverse/metaboost.cc` | `metaboost-alpha` | `alpha.metaboost.cc`, `api.alpha.metaboost.cc`, `management.alpha.metaboost.cc`, `management-api.alpha.metaboost.cc` |

`make alpha_*` targets are local Docker only and are not an alpha deploy. Mobile alpha is
not built, submitted, or shipped by this flow. MetaBoost has no mobile lane.

When an alpha deploy needs `org-shared` or `partytime` package work (an unpublished
`@podverse/org-*` package, a partytime stable publish, or a partytime Podverse lock bump),
the script stops and reports it. The operator runs `org-packages-release` or
`standalone-package-release` first. This flow does not merge or push `podverse/org-shared`
or `podverse/partytime`, does not publish either package, and does not change their consumer
lockfiles.

## Tests

```bash
cd ~/repos/pv/org-shared
python3 -m unittest discover -s scripts/alpha-deploy/tests -p 'test_*.py'
```
