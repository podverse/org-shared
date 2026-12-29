# OpenBao AppRole for unattended org-sandbox token refresh

This plan eliminates 1-hour GitHub token expirations during unattended or overnight `org-sandbox`
runs by giving the host broker/refresher its own least-privilege OpenBao AppRole identity stored
in macOS Keychain, instead of depending on a human `bao login` session.

## Decisions

- **Best-practice identity split:**
  - `operator` — human admin/break-glass (`openbao-operator`).
  - `workstation-<handle>` — human interactive daily login (`workstation-agent-github-<handle>` +
    optional `dev-sandbox`). Stays short-lived; do not stretch human token TTLs to keep sandboxes
    alive.
  - `org-sandbox-broker-<handle>` — machine AppRole for the host `org-sandbox` launcher/refresher.
    Reuses the exact-path `workstation-agent-github-<handle>` policy (and optional `dev-sandbox`
    when `--with-dev-secrets` is enabled). No admin, list, metadata, write, or `alpha-deploy`
    access.
  - Container `agent` — still receives **zero** OpenBao credentials; only the host-minted 1-hour
    `ghs_` GitHub App installation token in RAM-only `/run/secrets/gh-token`.
- **Host credential storage:** Store AppRole `role_id` and `secret_id` in **macOS Keychain**
  (never plaintext in `~/.config`, never mounted into containers, never passed in argv or logs).
- **Secret ID lifecycle:** Issue `secret_id` with a finite rotation window (default 90 days) and
  provide a one-command host rotation script.
- **Unattended refresh:** The host refresher authenticates via AppRole on demand (no dependency on
  interactive `bao login`), mints a fresh 1-hour `ghs_` token every 50 minutes, and writes it into
  `/run/secrets/gh-token` for each running container.
- **Observability:** Surface `githubTokenExpiresAt`, `githubTokenRefreshedAt`, and
  `lastRefreshError` in `org-sandbox status` and broker `GET /sandboxes` so failures are never
  hidden only in `.refresh.log`.

## Plans

| Plan | Repo | Branch | Depends on |
| --- | --- | --- | --- |
| [01](01-k-podcastdj-openbao-approle.md) | `podverse/k.podcastdj.com` | `feature/openbao-sandbox-broker-approle` | none |
| [02](02-org-shared-broker-approle-refresher.md) | `podverse/org-shared` | `feature/sandbox-approle-token-refresh` | Plan 01 merged + operator provisions AppRole in Keychain for live verification |

Plans 01 and 02 can be implemented in parallel as draft PRs; Plan 02 stays draft/blocked until
Plan 01 is merged and the operator verifies unattended refresh on the host.

## Clean branches and cross-repo prompts

Follow `AGENTS.md` and `branch-naming`. Never edit a primary checkout. A spawned worktree for
`k.podcastdj.com` does not mount `org-shared`, so prompts read the plan from this draft PR branch
via `gh api`. Host operator commands must be Fish-safe, use concrete values (no `<handle>`
placeholders), include an explicit `cd` when targeting another checkout, and give the complete
wrapped `github-app-command.py` command for any host GitHub network operation.
