# GitHub token policy

This policy applies across Podverse and MetaBoost repositories and clusters. Use GitHub Apps or
fine-grained personal access tokens by default. Classic personal access tokens (PATs) are a
rare exception with a documented reason and expiry.

## Defaults

- **No credential first.** Prefer public container packages that pull anonymously. Do not add
  `imagePullSecrets` to workloads that only use public images.
- **Automation and deploys:** use a GitHub App installation token minted per operation (for
  example the `podverse-alpha-deploy` App used by the operator-only alpha deploy host script
  in [ALPHA-DEPLOY.md](ALPHA-DEPLOY.md)). Keep the App private key in OpenBao at
  `secret/infra/github/alpha-deploy` with owner, purpose, rotation/expiry, and verification
  metadata, and grant only the permissions and repositories the job needs. Deploy credentials
  stay host/CI-only and out of coding containers.
- **Private Git/API access:** use a fine-grained PAT scoped to the specific repository and
  read-only permission (for example Argo CD GitOps repository credentials use `Contents:
  Read-only`). Store the token in OpenBao as the source of truth with `owner`, `purpose`,
  `rotation_due_at`, `rotation_interval_days`, and `verification_method` metadata. A
  SOPS-encrypted Kubernetes Secret is a derived copy only; update both on rotation.
- **Never use a classic PAT by default.** Do not create `repo`, `workflow`, `write:packages`,
  or `delete:packages` classic tokens to work around repository or package access.

## Rare exception: private GitHub Packages / GHCR pulls

GitHub's documentation currently states that **GitHub Packages only supports authentication
using a personal access token (classic)**. Fine-grained PATs and GitHub App installation tokens
are not supported for GitHub Packages registry authentication. This is a GitHub limitation, not
a local configuration choice.

A classic PAT is permitted **only** when all of these are true:

- A GHCR package must stay private and a cluster workload must pull it. If the package can be
  public, make it public and pull anonymously instead.
- No other registry or credential mechanism is available without a larger migration.
- The token has **only** the `read:packages` scope. Never include `repo`, `workflow`,
  `write:packages`, or `delete:packages`.
- The token has a short explicit expiration and a recorded owner. Use a dedicated machine
  identity where feasible rather than a personal account.
- The token is stored in OpenBao as the source of truth with `owner`, `purpose`,
  `rotation_due_at`, `rotation_interval_days`, and `verification_method` metadata. The
  SOPS-encrypted `docker-registry` Kubernetes Secret is a derived copy only.
- `imagePullSecrets` is attached only to workloads that pull private packages.
- The exception is reviewed at rotation time and removed once the package can be public or the
  registry can use short-lived credentials.

Current state (verified 2026-12-27): Podverse and MetaBoost GHCR packages are public and pull
anonymously with `HTTP 200`. Alpha clusters must not contain or mount
`github-registry-secret` for these images. If a future package is made private, record the
exception and its owner in OpenBao metadata and in the package change that introduces it.

## Rotating or deleting a token

1. Inventory every consumer before revoking: GitHub token page (name, scopes, last used),
   cluster secrets (`kubectl get secrets -A --field-selector type=kubernetes.io/dockerconfigjson`),
   SOPS files, OpenBao records, CI secrets, and local Docker/Git credential stores.
2. Create the replacement credential and update one consumer at a time.
3. Verify a real pull or sync from each consumer, not only an existing cached workload.
4. Revoke the old token in GitHub only after verification.
5. Delete retired SOPS files and cluster Secrets once no manifest references them, and watch
   pod events and Argo CD syncs for regressions.
