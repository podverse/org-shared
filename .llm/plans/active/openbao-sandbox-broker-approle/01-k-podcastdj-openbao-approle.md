# 01 — k.podcastdj.com OpenBao AppRole for org-sandbox broker

Implement in `podverse/k.podcastdj.com` on `feature/openbao-sandbox-broker-approle` in a sibling
worktree from `origin/main`. Open a PR into `main`; do not merge or create live credentials from
the sandbox.

## Enable AppRole auth and extend admin policy

- Update `scripts/openbao/configure.sh` to enable `auth/approle` if not already enabled (idempotent,
  matching the existing `jwt/` and `userpass/` pattern).
- Update `scripts/openbao/policies/openbao-operator.hcl` to allow `operator` to manage
  `auth/approle/role/org-sandbox-broker-*` (create/read/update/delete/list) and generate/revoke
  `secret-id`s for those roles, without granting arbitrary auth-method changes.
- Update `scripts/openbao/verify.sh` to verify `approle/` is enabled in `bao auth list`.

## Provisioning script: `scripts/openbao/broker-approle.sh`

Add executable `scripts/openbao/broker-approle.sh` with `--help`. It must:

- Require a logged-in admin token (`openbao-operator` policy); fail clearly if not admin.
- Accept `--handle <handle>` (same GitHub-handle validation as `workstation-user.sh`), optional
  `--dev-secrets`, `--rotate-secret-id`, `--store-keychain` (macOS helper mode), and `--verify`.
- Derive role name `org-sandbox-broker-<handle>` and require that policy
  `workstation-agent-github-<handle>` already exists (and `dev-sandbox` if `--dev-secrets` is
  passed).
- Configure the AppRole with:
  - `token_policies` = `["workstation-agent-github-<handle>"]` (plus `"dev-sandbox"` only with
    `--dev-secrets`)
  - `token_no_default_policy=true`
  - `token_ttl=30m`
  - `token_max_ttl=1h`
  - `secret_id_ttl=2160h` (90 days)
  - `secret_id_num_uses=0` (reusable within TTL for unattended 50-minute refreshes)
- When `--store-keychain` is passed on macOS, write `role_id` and a freshly minted `secret_id`
  directly into macOS Keychain (`security add-generic-password -U ...`) under service
  `org-sandbox-openbao-approle` and account `<handle>` (separate entries for `role_id` and
  `secret_id`) without printing either value to stdout or writing them to disk.
- Support `--rotate-secret-id` to mint a new `secret_id`, update Keychain, and keep existing
  policies intact.
- Support `--verify` (read-only, non-secret summary: role name, policies, TTLs, `secret_id_ttl`).

## Documentation

Update `docs/k8s/OPENBAO.md`:
- Add `org-sandbox-broker-<handle>` (AppRole) to the identity roles table.
- Document provisioning, 90-day `secret_id` rotation, and boundary verification using Fish-safe,
  concrete commands (no `<handle>` placeholders, no unnecessary variables).

## Verification

- `bash -n scripts/openbao/broker-approle.sh scripts/openbao/configure.sh scripts/openbao/verify.sh`
- `git diff --check`
- End with Fish-safe host operator commands (using concrete `mitchdowney` and full
  `github-app-command.py` pull command) to merge, run `configure.sh`, run
  `broker-approle.sh --handle mitchdowney --store-keychain`, and run `--verify`.
