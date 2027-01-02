---
name: org-ci-and-secrets-standard
description: Use when adding a new app, repo, CI workflow, or secret-bearing automation in the Podverse org (including MetaBoost or future mobile apps). Defines the org-wide OpenBao, Tailscale WIF, BrowserStack device-cloud, E2E, and workflow security standard.
---

# Org-wide CI, secrets, and device-cloud standard

Every product monorepo and new app in the Podverse org follows the same CI,
secret-brokerage, and testing architecture. Podverse is the reference
implementation; MetaBoost and future apps maintain parity for every surface they
ship (for example, MetaBoost skips mobile jobs until it adds a mobile app).

## Required standards

- **OpenBao first for secrets:** Prefer OpenBao as the final store for every secret or credential
  whenever OpenBao can deliver it — CI provider keys, signing keys, operator/automation tokens,
  vendor OAuth client credentials for read-only verification, and other long-lived credentials.
  Load values through short-lived OIDC or operator tokens with exact-path least-privilege
  policies; never put final values in GitHub Actions secrets, repo files, SOPS manifests, issues,
  chat, or command history. Use GitHub Actions environment secrets or operator-local files only as
  transition/fallback when OpenBao cannot yet deliver the value (for example bootstrap material
  such as unseal shares). Document OpenBao KV paths and logical key names only; never values.
  Let the operator populate OpenBao through hidden input and never ask for a secret value in chat.
  Track every credential/token expiry or rotation date with the `secret-expiry-tracking` skill:
  KV v2 `custom_metadata` for OpenBao secrets, the Hermes credential-rotation inventory for external
  ones, and evidence-based review for credentials that appear unused.
  Give every credential/key a short, operator-friendly label or description of at most 50
  characters where the vendor or store supports one: state what it is for and who or what uses
  it (plus its OpenBao path or rotation owner when useful), without repeating scopes or IDs
  already shown. Prefer plain ASCII letters and digits only so it passes vendors that require
  alphanumeric characters, and keep the same <=50-character style across all vendors. Include
  that exact label in operator setup steps.
- **Local shell assumptions:** Assume the operator's interactive shell already has `direnv allow`
  active for each checkout and exports the OpenBao address from shell configuration
  (`OPENBAO_ADDR`, with `BAO_ADDR`/`VAULT_ADDR` recognized by CLI tools and loaders). Interactive
  operator commands stay plain: do not repeat `direnv exec` or address exports in them. Add those
  only for non-interactive shells, fresh machines, or remote hosts that lack the shell
  environment. `bao login` uses `-no-print` and an interactive password prompt; routine work uses
  the daily `workstation-<handle>` user and admin/break-glass actions use `operator` (or a
  per-person admin user with `openbao-operator`). Stored tokens stay in the CLI token helper,
  never in repo files or command history.
- **OpenBao + Tailscale WIF for CI secrets:** Never store long-lived provider or
  signing secrets directly in GitHub Actions as the final state. Load secrets
  through `org-shared/scripts/testing/openbao-provider-wrapper.mjs` (or
  `openbao-secrets.mjs`) using GitHub Actions OIDC (`id-token: write`) against a
  dedicated per-workflow OpenBao JWT role in `k.podcastdj.com` (`token_ttl: 120`,
  `token_max_ttl: 120`, `token_num_uses: 1`, `token_no_default_policy: true`,
  exact `repository`, `ref`, and `workflow_ref` bound claims). Because OpenBao is
  tailnet-only, join Tailscale first with the SHA-pinned `tailscale/github-action`
  WIF step (`OPENBAO_TAILSCALE_ENABLED == 'true'`, `TS_OAUTH_CLIENT_ID`,
  `TS_AUDIENCE`, `tags: tag:ci-openbao`). See `org-shared/docs/testing/OPENBAO-CI-SECRETS.md`.
- **Provider-neutral device cloud (BrowserStack):** Whenever an app adds mobile
  or cloud-browser E2E, route calls through a provider-neutral adapter and
  manifest (BrowserStack is the org standard provider), enforce at most 1 active
  CI cloud run via the busy lock, verify any downloaded tunnel binary
  (`BrowserStackLocal`) against a pinned SHA256 checksum, and pin CLI versions
  (never `@latest`). See `org-shared/docs/testing/DEVICE-CLOUD.md`.
- **Test tiers and reporting parity:** Adopt `org-shared/docs/testing/ADOPTION.md`
  for every monorepo:
  1. Static + curated smoke gate (`scripts/testing/smoke-suite.json`,
     `scripts/ci/run-smoke.sh`) in `/test` (`ci.yml`) and before staging/main
     publish, emitting normalized `test-run-summary.json` / `.md` via
     `org-shared/scripts/testing/test-report/`.
  2. Dispatch-only, change-gated `nightly-e2e.yml` at 04:00 `America/Chicago`,
     scheduled by the Air host scheduler in
     `org-shared/scripts/testing/nightly-e2e-scheduler.mjs` with `mode=setup`
     for fast OpenBao/provider readiness probes when applicable.
  3. Manual `workflow_dispatch`-only `on-demand-e2e.yml` using
     `org-shared/scripts/testing/e2e-select.mjs` and a repo
     `scripts/testing/e2e-manifest.json` (same-repo refs only, no `/e2e` comment
     trigger, disposable runner-local stack, sticky PR comment).
- **Network exposure boundary:** public exposure is only for product web/API (and MCP when its
  alpha web/API are public) through the version-pinned, egress-restricted Cloudflare Tunnel;
  management web/API, OpenBao, Argo CD, Grafana, Forgejo, and Garage/S3 are Tailscale-only.
  Tailscale ACLs are the tailnet control layer. See the `infra-network-exposure` skill and the
  canonical [`k.podcastdj.com` network exposure record](https://github.com/podverse/k.podcastdj.com/blob/main/docs/k8s/NETWORK-EXPOSURE.md).
- **Workflow supply-chain and isolation hygiene:**
  - Pin all third-party actions and reusable workflow calls (`uses:`) to full
    40-character commit SHAs.
  - Set `persist-credentials: false` on `actions/checkout` unless the job
    explicitly pushes with the checkout token.
  - Protect every OpenBao/secret-bearing workflow job with a branch-restricted
    GitHub `environment:` and never mix untrusted PR code execution with
    `id-token: write`, Tailscale WIF, or provider secrets (split web-only vs
    cloud-credentialed jobs; run OpenBao wrappers from trusted default-branch
    code).
- **Passive PR-bot enrollment:** When adding a new `podverse` organization nextgen
  repository, register it in `org-shared/docs/BRANCH-PROTECTION.md`, install the
  private Podverse PR-bot GitHub App on it, and add the repository to the
  passive-bot site inventory (routed to **MetaBoost bots** for MetaBoost repos or
  **Podverse bots** for Podverse and all other org-wide repos). See the
  `org-pr-bots` skill.
