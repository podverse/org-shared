# 01 — Deploy OpenBao and configure GitHub Actions OIDC

**Repo:** k.podcastdj.com + pv-nixos-flake · **Covers:** O1–O4 · **Depends on:** none (coordinate
with `.llm/plans/active/openbao-browserstack/` on secret path names). Runs in parallel with
org-shared plan 02 and the BrowserStack loader plan; the platform deployment and tests do not
edit those repos' product files.

## Goal

Stand up a safe, dedicated OpenBao service on the homelab k3s cluster, configure operator and
GitHub Actions OIDC access with least-privilege policies, and document the unseal/audit/backup
runbook. Do not store any real secret values, unseal keys, or root tokens in the repo. This
plan is not complete until OpenBao is live, available, and functional and dependent
secret-bearing plans/PRs can verify their paths against it.

## Files

- `k.podcastdj.com/apps/openbao/manifests/` (new — namespace or kustomize app manifests,
  StatefulSet/Deployment, PVC, Service, cert-manager Certificate/Ingress or Cloudflare Tunnel
  route, NetworkPolicy, config for Raft storage, TLS listener, audit, UI disabled)
- `k.podcastdj.com/argocd/apps/openbao.yaml` (new — Argo CD Application for the `openbao` app;
  add to the infrastructure project if its source allowlist requires it)
- `k.podcastdj.com/scripts/openbao/` (new — no-secret helper scripts/policy HCL templates for
  applying initial config, policies/roles, audit check, snapshot/restore check; never write
  secret values to disk or stdout)
- `k.podcastdj.com/docs/k8s/OPENBAO.md` (new — architecture, hostname/TLS, init/unseal, operator
  login, GitHub OIDC roles/claims, KV path/policy map, rotation, audit, backup/restore, local
  `bao` commands, troubleshooting)
- `pv-nixos-flake/flake.nix` (edit — add the OpenBao/`bao` CLI to the devShell if the nixpkgs
  package is available; document/configure non-secret `BAO_ADDR` usage without committing a
  token)
- `llm/skills/ci-test-command/SKILL.md` or operator docs only if a durable shared note about
  `bao login`/no-secret-values is needed (coordinate with plan 07 rollout; do not duplicate the
  OpenBao runbook there)

## Deployment shape

1. **Namespace and workload:** put OpenBao in namespace `openbao` on the existing k3s cluster.
   Pin an official OpenBao image/tag or chart version; use one replica with integrated Raft
   storage and a persistent volume. Do not expose it through Podverse alpha/beta/prod.
2. **TLS/API exposure:** route the HTTPS API through the existing Cloudflare Tunnel and
   cert-manager setup, with the OpenBao web UI disabled. Allow only API paths required by
   operator/CI clients; no direct root/admin path on the public listener. Keep internal
   service access available for `kubectl port-forward`/maintenance.
3. **Configuration:** configure listener TLS, cluster/Raft storage, disable UI, set a sane
   default/max token TTL, and ensure audit logging points to an operator-controlled sink (not
   git and not a test report artifact). Keep unseal/init material outside the cluster repo.
4. **Initialization:** `bao operator init` once, record unseal shares and initial root token
   outside git, unseal, enable the audit device before writing secrets, then configure operator
   auth and OIDC. Revoke/remove the initial root token from daily use after break-glass access
   is documented.
5. **GitHub OIDC:** enable JWT auth at `auth/jwt` with issuer
   `https://token.actions.githubusercontent.com`. Create roles:
   - `podverse-ci-pr-e2e` bound to `repository=podverse/podverse`, the `pr-e2e.yml` workflow
     ref, and the default-branch workflow context used by `issue_comment`; verify actual claims
     from a test workflow run before tightening.
   - `podverse-ci-nightly` bound to `podverse/podverse`, `nightly-e2e.yml`, and
     `refs/heads/develop`.
   Attach policies that can read only the needed KV paths under
   `secret/ci/podverse/providers/<provider>` and workflow-specific app-secret prefixes. No
   policy grants root/admin or broad `secret/*` read. Keep token TTL short (minutes) and role
   audience set to a stable value such as `openbao`.
6. **KV and policies:** enable KV v2 at `secret/`. Commit only policy HCL templates/script
   references, no secret values. The companion BrowserStack plan owns the concrete provider
   path/loader; allow it to request `secret/ci/podverse/providers/browserstack` without
   redesigning policies.
7. **Operator access:** create operator auth/policy with short token TTL and no root token for
   normal work. Document `bao login`, `bao status`, reading/updating policy/role config, and
   never pasting tokens/secrets into chat or commits. Add the CLI to the Nix devShell.
8. **Backup/restore:** schedule encrypted Raft snapshots to the chosen operator-controlled
   location (existing Garage/S3 if available, else off-host encrypted file). Verify restore on
   a scratch instance; document the procedure and keep snapshot credentials outside git.

## Verification

From the operator/control host with access to `k.podcastdj.com` and the cluster:

```bash
kubectl -n openbao get pods,svc,pvc
kubectl -n openbao logs statefulset/openbao --tail=100
curl -fsS https://openbao.podcastdj.com/v1/sys/health
bao status
bao audit list
bao auth list
bao policy list
bao token lookup
```

From a test GitHub Actions workflow or operator shell, confirm the OIDC login works only for
the intended workflow/ref and that a policy read of an unapproved KV path is denied. Confirm
`kubectl port-forward`/local `bao login` works with a short TTL, the UI is not served on the
public hostname, audit logging records requests without plaintext secrets, and a snapshot
restore check succeeds. Never print unseal keys, root tokens, or secret values in verification
output.

## Done when

- OpenBao is live, available, and functional; `apps/openbao` and Argo CD app are on
  `k.podcastdj.com` `main`, pinned, TLS-terminated, and running on persistent integrated storage
  in namespace `openbao`.
- GitHub OIDC roles/policies and KV v2 path conventions exist with least privilege and short
  TTLs; the companion BrowserStack plan can read its provider path without platform changes.
- Operator docs, `pv-nixos-flake` CLI, audit, unseal, rotation, and backup/restore steps are
  documented and verified; no secrets or unseal material are committed.
- A live verification confirms `bao status`, OIDC login/secret read, denied unapproved path,
  audit logging, and restore; no dependent secret-bearing plan/PR is completed on a mock,
  sealed, local-only, or deferred OpenBao.
