# OpenBao platform setup and GitHub OIDC access

Status: complete. OpenBao is live, available, and functional; platform/operator steps and live
GitHub Actions OIDC claims/policy allow/deny verification are done. Split from the org CI
testing plan set so OpenBao platform work can run in parallel with BrowserStack secret
integration, org-shared plan 02, and the rest of CI testing. The companion plan
`.llm/plans/active/openbao-browserstack/` owns BrowserStack/CI secret loading and uses the
OpenBao roles/policies created here.

**Completion gate:** this plan and every dependent plan or PR with a secret/credential step are
not completed until OpenBao is live, available, and functional. A mock, sealed instance, local
file, or documented defer does not satisfy completion.

## Requests

| Row | Request |
| --- | --- |
| O1 | Deploy and configure OpenBao for the Podverse org without committing unseal keys, root tokens, or secret values. |
| O2 | Give GitHub Actions short-lived OIDC access to only the CI secret paths each workflow needs. |
| O3 | Give the operator local CLI access with short-lived tokens and a clear unseal/backup/restore runbook. |
| O4 | Keep BrowserStack API-key loading in the companion plan while requiring OpenBao live, available, and functional before this plan or any dependent secret-bearing plan completes. |

## Decisions

- **Placement:** run OpenBao on the existing homelab k3s cluster through `k.podcastdj.com`
  GitOps (namespace `openbao`, Argo CD app under the `infrastructure` project). Reuse the
  cluster's cert-manager and Cloudflare Tunnel instead of adding a new host. It is a dedicated
  service, separate from Podverse alpha/beta/prod.
- **Storage and sealing:** start with a single OpenBao server using integrated Raft storage on a
  PVC. Use Shamir unseal (3 shares, threshold 2) with shares and the initial root token kept by
  the operator outside git; revoke the initial root token after creating a break-glass operator
  or admin path. Document the sealed-state/unseal procedure and a monitored sealed alert.
- **Network exposure:** expose only the HTTPS OpenBao API through the existing Cloudflare Tunnel
  at a dedicated hostname (for example `openbao.podcastdj.com`) with cert-manager TLS and the
  web UI disabled. No OpenBao ingress is added to alpha, beta, or production. Operator
  maintenance uses `kubectl port-forward` or the Tailscale/internal path; root/admin login is
  not part of the public listener policy.
- **Authentication:** enable OpenBao's JWT auth method for GitHub Actions OIDC. Create
  least-privilege roles for Podverse CI workflows (initially `podverse-ci-pr-e2e` and
  `podverse-ci-nightly`) with audience/issuer and bound claims for `repository`, workflow ref,
  and branch/ref; short token TTL (minutes). Verify exact GitHub OIDC claim names with a real
  test token before locking the role bindings. The workflow's own actor authorization remains
  responsible for who may trigger a run; OpenBao only proves which workflow/ref is asking.
- **KV v2 layout:** mount KV v2 at `secret/` and reserve CI paths:
  - `secret/ci/podverse/providers/<provider>` (for example `browserstack`) for provider API
    credentials;
  - `secret/ci/podverse/pr-e2e/*` and `secret/ci/podverse/nightly/*` for ephemeral app/test
    environment secrets if they are later stored there.
  Policies read only the exact paths the role needs; no broad `secret/*` read policy. The
  BrowserStack integration plan populates and consumes the provider path.
- **Operator access:** use a dedicated operator policy and login method with a short token TTL
  (prefer OIDC/Forgejo if usable; otherwise a named `userpass` operator account with a strong
  password kept outside git and MFA if available). Local clients use `bao login`, never a root
  token. Add the OpenBao/`bao` CLI to `pv-nixos-flake` and document `BAO_ADDR` without embedding
  tokens or secrets.
- **Audit and backup:** enable at least one audit device before storing secrets (HMAC/redacted
  audit logs only), keep logs off git, and run a periodic encrypted Raft snapshot backup to an
  operator-controlled location (prefer existing Garage/S3 if bucket and credentials are
  available, otherwise an off-host encrypted snapshot). Test a restore into a scratch instance
  before relying on it.

## Operator-only steps

- DNS/Cloudflare Tunnel hostname for the OpenBao API, and the k3s manifests/Argo sync.
- Initial `bao operator init`, recording unseal shares/root token outside the repo, and
  unsealing after a restart. Delete any temporary terminal history containing secrets.
- Entering provider/CI secrets into KV later; no secret values are written in plan docs, git,
  SOPS files, issues, or chat.
- Creating/verifying the GitHub OIDC roles and policies, and confirming audit/backup/restore.

## Done when

- OpenBao is live, available, and functional: running in the dedicated `openbao` namespace with
  TLS, persistent integrated storage, audit logging, verified operator/CI access, and a tested
  backup/restore runbook.
- GitHub OIDC roles and least-privilege policies exist for Podverse CI workflows; no root token
  or unseal share is in git or CI secrets.
- The operator can run `bao login`/`bao status` locally with a short-lived token and follow the
  documented unseal/maintenance procedure.
- `.llm/plans/active/openbao-browserstack/` can populate/read its provider secret path without
  changing the platform design.
- Dependent secret-bearing plans/PRs are not completed on a mock, sealed, local-only, or
  deferred setup; verify live/available/functional OpenBao before marking them done.
