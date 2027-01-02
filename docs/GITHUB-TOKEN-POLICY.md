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

## Host-only workflow-file pushes (`podverse-workflow-push`)

`podverse-workflow-push` is the dedicated **host-only** GitHub App for pushing commits that
change `.github/workflows/*`. Public GitHub App metadata (verified 2027-01-02) records app id
`6475711` and permissions `Workflows: write`, `Contents: write`, and `Metadata: read`; it has
no `Pull requests: write`, `Administration`, or Ruleset bypass. Do not add `Pull requests:
write` unless the App is explicitly changed to open pull requests itself. It must never be:

- injected into coding containers or exposed inside `org-sandbox`;
- set as `AGENT_GITHUB_APP_PATH` for `org-sandbox` or used for ordinary agent Git/PR work;
- added as a Ruleset bypass actor; or
- used to widen `podverse-agent-<handle>`, which stays without Workflows write.

When an agent needs a workflow-file edit, it prepares the commit and PR text in its feature
branch worktree and stops before pushing. The operator pushes the branch on the host with the
dedicated App, then the normal PR/review/merge process applies. Never use `gh auth login`,
human GitHub credentials, SSH, a classic PAT, or a `workflow` scope workaround.

### Credential, metadata, and OpenBao access

- Canonical OpenBao KV v2 path: `secret/infra/github/workflow-push`. Store keys `app_id` and
  `github_app_pem` through hidden input or the OpenBao UI only. Never print, paste, or commit
  either value.
- Set KV v2 `custom_metadata` per the `secret-expiry-tracking` standard: `owner`, `purpose`,
  `rotation_due_at` (`YYYY-MM-DD`), `rotation_interval_days`, `last_reviewed_at`,
  `review_interval_days`, and `verification_method`. GitHub App private keys have no provider
  expiry, so record a rotation schedule (`verification_method=metadata-only`) instead of
  inventing an expiry date. Update metadata without reading or printing the value; verify with
  `bao kv metadata get secret/infra/github/workflow-push` only.
- The daily `workstation-<handle>` users and `workstation-agent-github-<handle>` policy grant
  read only on `secret/data/infra/github/agents/<handle>` (plus optional `dev-sandbox`), so
  they cannot read `secret/infra/github/workflow-push` unless a policy grants it. Initial host
  use therefore logs in as `operator` (or a per-person admin user with `openbao-operator`),
  which is admin/break-glass-labelled. Do not broaden `workstation-agent-github-<handle>` or
  inject this credential into a container.
- If routine host operators need access, add a separate host-only least-privilege policy in
  `podverse/k.podcastdj.com` (for example `podverse-workflow-push`) granting only `read` on
  `secret/data/infra/github/workflow-push` plus token self-lookup/renew/revoke, with no list,
  metadata, write, or broad `secret/*`, and attach it only to a host-only operator identity.
  That policy change belongs in `k.podcastdj.com`, not this repository.

### Host operator push

On the host, log in with the admin identity that can read the path (never print the token):

```bash
bao login -no-print -method=userpass username=operator
python3 ~/repos/pv/org-shared/llm/scripts/github-app-command.py --openbao-path secret/infra/github/workflow-push --repo podverse/org-shared -- git -C ~/repos/pv/worktrees/org-shared_feature_example push origin feature/example
```

Replace the example repository, worktree path, and branch with the target checkout. Use
`--repo podverse/podverse` or `--repo podverse/metaboost` for consumer-repo workflow branches;
the App must be installed on that repository with the permissions above. The helper reads the
credential from OpenBao into process memory and injects a short-lived installation token only
through the environment, never argv or output.

Because `podverse-workflow-push` has no `Pull requests: write`, open or update the pull request
after the push with the normal per-operator helper (`AGENT_GITHUB_APP_PATH`) or the operator's
human UI, then follow normal review and merge. Never push a protected branch, force push, or
bypass rulesets; workflow-push is a branch-push identity only.

### Remaining operator-only setup

1. Confirm the `podverse-workflow-push` App has Workflows: write, Contents: write, and Metadata:
   read (no Pull requests write unless intentionally changed), and is installed on
   `podverse/org-shared`, `podverse/podverse`, and `podverse/metaboost` where workflow pushes
   are needed.
2. Store the App id and private key in OpenBao at `secret/infra/github/workflow-push` with the
   metadata above, and confirm which host identity/policy may read it. If a lower-privilege
   policy is desired, open the follow-up change in `podverse/k.podcastdj.com`.
3. Verify no coding container, `org-sandbox` launcher, or `AGENT_GITHUB_APP_PATH` configuration
   exposes `secret/infra/github/workflow-push`, and verify the App is not a Ruleset bypass actor.
4. Before enabling the event-driven submodule-sync dispatcher in `podverse/org-shared`, confirm
   organization secrets `PODVERSE_SUBMODULE_SYNC_APP_ID` and
   `PODVERSE_SUBMODULE_SYNC_APP_PRIVATE_KEY` exist for the `podverse-submodule-sync` App (app id
   `2729578`), scoped to selected repositories including `podverse/org-shared` and each
   consumer repository. Remove legacy per-repository `APP_ID`/`APP_PRIVATE_KEY` secrets after
   the organization secrets and workflow references are verified
   ([#367](https://github.com/podverse/org-shared/issues/367)). Never print secret values.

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
