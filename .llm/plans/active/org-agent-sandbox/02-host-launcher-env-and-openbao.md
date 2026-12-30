# Plan 02: Host Launcher, Materialized `.env`, Tiered OpenBao & GitHub App Wiring

> **Status:** Merged in `podverse/org-shared#190` (issue `#189`). OpenBao workstation-role
> alignment completed (plan-only draft PR `#268` closed without merge with a completion comment
> on 2026-12-30; plan set archived under
> `.llm/plans/completed/openbao-workstation-roles/`): daily host helper/launcher use is the
> per-person `workstation-<handle>` user (or `org-sandbox-broker-<handle>` AppRole for broker
> flows), with `operator` admin/break-glass only. The canonical read-only `dev-sandbox` policy
> lives in `k.podcastdj.com/scripts/openbao/policies/dev-sandbox.hcl` (read-only on
> `secret/data/dev/sandbox/*`); the legacy shared `dev-sandbox` userpass user was retired while
> the policy remains for per-person `--dev-secrets` users and broker AppRoles. Docs cleanup
> merged in `#327` (`4c66220`) and `#329` (`cdb524f2`), and `#204` closed 2026-12-30.

## Goal

Create the host-side `org-sandbox` launcher in `podverse/org-shared` that binds a single git
worktree into the hardened Plan 01 container, materializes non-secret `.env` files on the host,
injects tiered OpenBao secrets and 1-hour `podverse-agent-<handle>` GitHub App tokens in-memory,
and connects the container to the existing shared local Docker backing stack.

## Target Repository

`podverse/org-shared` (branch: `feat/org-sandbox-launcher`)

## Deliverables

1. **Host launcher CLI (`sandbox/bin/org-sandbox.mjs` + thin shell wrapper):**
   - Commands:
     - `org-sandbox up --repo <podverse|metaboost|...> --worktree <path> [--allow-domain <host>] [--with-dev-secrets]`
     - `org-sandbox exec --worktree <path> -- <cmd...>` (e.g., `opencode`, `npm test`)
     - `org-sandbox refresh-env --worktree <path>` (re-materializes `.env` files if host overrides
       changed)
     - `org-sandbox down --worktree <path>` (stops/removes container and cleans up ephemeral session
       proxy rules)
     - `org-sandbox status` (lists active sandbox containers, slots, and target mode `local`/`cloud`)
   - Enforces single-worktree bind mount: only `--worktree` (plus the worktree's `.git` common
     dir read-only/narrowly as required by git worktrees—or scoped worktree gitdir handling) is
     mounted. Never mounts `~`, `~/.config/*`, `~/.ssh`, `~/.aws`, or `/var/run/docker.sock`.
   - Passes the operator's host `git config user.name` and `user.email` into container env
     (`GIT_AUTHOR_NAME`, `GIT_AUTHOR_EMAIL`, `GIT_COMMITTER_NAME`, `GIT_COMMITTER_EMAIL`) without
     mounting `~/.gitconfig`.

2. **Worktree slot + materialized non-secret `.env` files:**
   - Integrates with `org-shared/worktree-env` to acquire/reuse the worktree's managed slot (`1..N`).
   - Reads non-secret local defaults from `~/.config/<repo>/local-env-overrides/` **on the host** and
     writes real (non-symlink) gitignored `.env` files into the worktree, rewriting container-side
     backing service hosts from `localhost` to the shared Docker container DNS names (e.g.,
     `podverse_local_db:5432`, `podverse_local_keyvaldb:6379`, `podverse_local_mq:5684`,
     `podverse_local_directory_filter:7700`, `podverse_e2e_mailpit:1025`).
   - Explicitly **blocks** copying or mounting sensitive host files (e.g., `v4-database-url`,
     production/alpha credentials, private keys) into the worktree or container.

3. **Tiered OpenBao policy & in-memory secret injection:**
   - Document and ship HCL policy templates under `sandbox/openbao/policies/`:
     - `dev-sandbox.hcl`: read-only access strictly to safe dev-tier external keys (e.g.,
       `secret/data/dev/sandbox/*` such as a dev Podcast Index key). Zero access to `alpha`, `beta`,
       `prod`, `v4`, `infra/github/alpha-deploy`, or other bots' paths.
     - Reference existing per-operator agent policy (`secret/data/infra/github/agents/<handle>`)
       from `#176`/`#177`.
   - When `--with-dev-secrets` is requested (or configured per repo), the host launcher fetches
     allowed dev secrets from OpenBao using the `dev-sandbox` policy and injects them **in-memory**
     (container env vars or RAM-only `tmpfs` `/run/secrets`), never writing them to `.env` on disk.
   - Default mode injects **zero** external API secrets (mocked/seeded dev and tests work offline).

4. **Per-operator GitHub App 1-hour token injection:**
   - Reuses `llm/scripts/github-app-command.py` (or a shared token-mint helper extracted from it) on
     the **host** to mint a short-lived (1-hour) `ghs_` installation token for
     `podverse-agent-<handle>` scoped to the target repository.
   - Injects only the ephemeral `ghs_` token into the container (via RAM-only `tmpfs` / credential
     helper + `GH_TOKEN`), with a lightweight refresh hook if a session exceeds 50 minutes. The App
     private key and OpenBao admin/operator token never enter the container.
   - `podverse-alpha-deploy` is explicitly excluded from `org-sandbox` and remains host/CI-only.

5. **Unit & integration tests (`sandbox/tests/`):**
   - Unit tests for `.env` materialization (no symlinks escaping worktree, `localhost` -> Docker
     service hostname rewriting, sensitive filename blocklist).
   - Integration test verifying container cannot see host `~/.config/podverse/`, can reach the
     shared local Postgres/Valkey slot over Docker networking, and `gh auth status` uses only the
     non-bypass App token.

## Operator Prerequisites (for live verification)

- Canonical read-only `dev-sandbox` policy installed in OpenBao and attached to per-person
  `workstation-<handle>` users / `org-sandbox-broker-<handle>` AppRoles (legacy shared
  `dev-sandbox` userpass user retired per `#268`).
- Complete Plan 01 (`#176`/`#177`) operator setup for `podverse-agent-<handle>` if not yet done.

## Verification

- Run `sandbox/tests/` unit and integration tests.
- Confirm `org-sandbox up` + `org-sandbox exec -- npm run lint` works cleanly against a test
  worktree.
- Open PR into `podverse/org-shared` `main` (linked to its GitHub issue).
