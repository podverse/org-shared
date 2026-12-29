# 01 — org-shared LikeC4 setup, Level 1 map, and Dev/Sandbox drill-down

Implement in `podverse/org-shared` on `feature/likec4-org-architecture` in a sibling worktree from
`origin/main`. Open a PR into `main`; do not merge.

## Model & views (`docs/architecture/`)

Add a LikeC4 project under `docs/architecture/` with:

- `likec4.config.json` (or standard LikeC4 config) and modular `.c4` files:
  - `spec.c4` — element kinds (`actor`, `system`, `container`, `component`, `datastore`, `external`)
    and relationship styles.
  - `org-level1.c4` — **Level 1 (System Context)** of the next-gen Podverse org:
    Operators/Contributors, Local Dev & Agent Sandbox, GitHub (next-gen repos & Actions),
    OpenBao (secrets & identity), K3s Cluster & GitOps (`k.podcastdj.com` / Argo CD), Passive
    Maintenance Bots (`podverse/bots` / Hermes), and External Providers. No legacy v4 systems.
  - `dev-sandbox.c4` — **Level 2 (Containers/Processes)** and **Level 3 (Auth & Network
    Boundaries)** drill-down for the **Local Dev & Agent Sandbox**:
    - Host: Kitty Org Shared Stack shortcut, Host Broker (`127.0.0.1:48210`), OpenCode Desktop
      (thin client + `org-pair-link`), `github-app-command.py`, OpenBao AppRole/Keychain &
      `workstation-<handle>` login, per-repo backing DBs/Valkey/MQ.
    - Container: `org-sandbox` (non-root `agent`, read-only rootfs, read-only `.git/config`,
      per-slot OpenCode data volume, `/run/secrets/gh-token`), per-session Egress Allowlist Proxy,
      per-session Localhost Ingress Proxy.
    - Key flows: 50-minute unattended token refresh, pairing link redemption, and worktree/slot
      isolation.
- `README.md` in `docs/architecture/` explaining how to view locally (`npx likec4 start
  docs/architecture`), validate (`npx likec4 validate docs/architecture`), and the public-repo
  no-secrets rule.

## GitHub Pages publishing

- Document the GitHub Actions workflow needed to run `likec4 build docs/architecture` and deploy
  to GitHub Pages on `main`. Because `podverse-agent-<handle>` does not have Workflows write
  permission, include the exact workflow YAML in `docs/architecture/README.md` (or PR handoff)
  for the operator to commit/enable GitHub Pages.

## Verification

- Validate the LikeC4 model (`npx --yes likec4 validate docs/architecture` or build check) so
  there are zero syntax or broken-reference errors.
- Confirm zero secrets, private IPs, or v4 legacy references appear in `docs/architecture/`.
- `git diff --check`
