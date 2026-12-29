# OpenBao-backed CI secrets

BrowserStack API credentials can be delivered to CI and local provider commands through short-lived
OpenBao tokens instead of long-lived GitHub environment secrets. **OpenBao is required for plan
completion:** any plan or PR with a secret or credential step is not complete until OpenBao is
live, available, and functional and credentials load through the loader/wrapper path. During
transition, the GitHub environment secret flow (`on-demand-e2e`, `nightly-e2e`) remains a transitional
fallback; fallback-only, mock, sealed, or deferred OpenBao does not satisfy completion. A
configured OpenBao failure fails closed before the provider command runs.

This document is canonical for the shared loader and provider-wrapper rules. Podverse workflow
and provider docs link here instead of duplicating them.

## Secret paths and key names

KV v2 mount: `secret/`. Provider paths follow
`secret/ci/podverse/providers/<provider>`; future providers add a path and manifest entry without a
workflow branch.

| Provider     | KV path                                     | API path                                             | Logical keys             | Environment variables                              |
| ------------ | ------------------------------------------- | ---------------------------------------------------- | ------------------------ | -------------------------------------------------- |
| BrowserStack | `secret/ci/podverse/providers/browserstack` | `/v1/secret/data/ci/podverse/providers/browserstack` | `username`, `access_key` | `BROWSERSTACK_USERNAME`, `BROWSERSTACK_ACCESS_KEY` |
| Expo/EAS     | `secret/ci/podverse/providers/expo`         | `/v1/secret/data/ci/podverse/providers/expo`         | `token`                  | `EXPO_TOKEN`                                       |

Only the paths and key names are documented here. Never commit, paste, or print the values.

## Shared loader

`scripts/testing/openbao-secrets.mjs` is a dependency-free Node ESM loader. It provides both a CLI
and exported functions for wrappers and tests.

```bash
node scripts/testing/openbao-secrets.mjs \
  --path secret/ci/podverse/providers/browserstack \
  --map username=BROWSERSTACK_USERNAME \
  --map access_key=BROWSERSTACK_ACCESS_KEY \
  -- <command> [args...]
```

The command after `--` runs with the mapped variables overlaid on its environment. The loader does
not write `$GITHUB_ENV`, touch the parent environment, or copy credentials into repository files,
reports, comments, or artifacts. Unmapped keys from the KV response are ignored.

### Authentication modes

- **GitHub Actions OIDC:** when `ACTIONS_ID_TOKEN_REQUEST_URL` and
  `ACTIONS_ID_TOKEN_REQUEST_TOKEN` are present (or a role is configured), the loader requests an
  OIDC token with the configured audience, calls `POST /v1/auth/<mount>/login` with `role` and
  `jwt`, and reads the KV v2 path with the resulting short-lived token. Defaults: audience
  `openbao`, auth mount `jwt`, role from `OPENBAO_ROLE`.
- **Local `bao` token:** for workstation and agent runs, use a short-lived login outside the
  repository. The loader reads `BAO_TOKEN` or `VAULT_TOKEN` when set; otherwise it reads the local
  token file from `--token-file`, `OPENBAO_TOKEN_FILE`, or `~/.vault-token` written by `bao login`.
  Never put a token in a repo file or command argument. Token mode is selected explicitly with
  `--auth token` / `OPENBAO_AUTH=token`, or when no OIDC variables or role are configured.

Connection settings:

| Setting        | CLI            | Environment                              | Default   |
| -------------- | -------------- | ---------------------------------------- | --------- |
| Address        | `--addr`       | `OPENBAO_ADDR`, `BAO_ADDR`, `VAULT_ADDR` | required  |
| OIDC role      | `--role`       | `OPENBAO_ROLE`                           | none      |
| OIDC audience  | `--audience`   | `OPENBAO_AUDIENCE`                       | `openbao` |
| Auth mode      | `--auth`       | `OPENBAO_AUTH` (`auto`, `oidc`, `token`) | `auto`    |
| JWT auth mount | `--auth-mount` | `OPENBAO_AUTH_MOUNT`                     | `jwt`     |
| Token file     | `--token-file` | `OPENBAO_TOKEN_FILE`                     | none      |
| Namespace      | none           | `OPENBAO_NAMESPACE`, `VAULT_NAMESPACE`   | none      |
| HTTP timeout   | `--timeout-ms` | `OPENBAO_TIMEOUT_MS`                     | `15000`   |

`--manifest <file> --provider <name>` is an alternative to `--path`/`--map` and resolves the path
and mapping from the provider manifest contract below. HTTPS is required except for localhost
addresses; URLs with embedded credentials, queries, or fragments are rejected.

### Fail-closed and privacy behavior

- Missing mapped keys, denied reads, login failures, malformed responses, and invalid configuration
  exit non-zero before the child command starts.
- Errors include the HTTP status, path, or logical key name only; response bodies and credential
  values are never printed. Values are passed only through the child process environment.
- Status output reports only the count of loaded credentials, the non-secret KV path, and the auth
  mode. `--quiet` suppresses it.
- Treat tokens and keys as absent from prompts, logs, commits, reports, PR comments, and test
  artifacts. If a value is pasted into chat or history, tell the operator to delete that history
  entry and rotate the value.

## Generic provider wrapper contract

`scripts/testing/openbao-provider-wrapper.mjs` is the vendor-neutral wrapper for provider adapter
and tunnel commands. It reads a provider entry from a manifest and injects only that provider's
mapped credentials.

```bash
node scripts/testing/openbao-provider-wrapper.mjs \
  --manifest path/to/device-cloud-manifest.json \
  --provider browserstack \
  -- <provider-command> [args...]
```

Provider manifest shape used by the wrapper:

```json
{
  "providers": {
    "browserstack": {
      "secretPath": "secret/ci/podverse/providers/browserstack",
      "credentials": {
        "username": "BROWSERSTACK_USERNAME",
        "access_key": "BROWSERSTACK_ACCESS_KEY"
      }
    }
  }
}
```

Additional manifest fields, such as provider capabilities or device data, are ignored by the
wrapper. A manifest must not contain secret values.

Selection and fallback:

- When `OPENBAO_ADDR` (or `--addr`) is set, OpenBao is selected. The wrapper loads the provider's
  `secretPath` and `credentials` mapping, injects them only into the child command, and fails closed
  without running the child if the manifest entry, login, or secret read fails.
- Without `OPENBAO_ADDR`, the wrapper runs the command with the existing environment. This is the
  transitional GitHub environment secret fallback and makes no network call; it does not satisfy
  plan completion.
- In CI, a configured role uses OIDC auth. Without a role (local usage), the wrapper uses local
  `bao` token auth. BrowserStack environment names stay in the provider manifest and adapter, not
  in core workflow logic.

### Podverse workflow wiring

Workflow wiring is live for the device-cloud public provider path:

- `scripts/ci/device-cloud-manifest.json` carries the BrowserStack and Expo credential mappings
  above. Another provider adds an entry and KV path, not a new workflow branch.
- `.github/workflows/nightly-e2e.yml` (`mobile-cloud`) and
  `.github/workflows/mobile-internal-build.yml` request `id-token: write` and invoke
  `openbao-provider-wrapper.mjs` around provider/EAS commands only. Remote repo variables
  `OPENBAO_ADDR` and `OPENBAO_ROLE` select OIDC; when unset, the transition GitHub environment
  secret fallback is used and is not completion. `PODVERSE_MOBILE_E2E_CLOUD_ENABLED=true`
  enables the cloud mobile matrix. Keep the plan 04 change gate and plans 08a/08b selector/actor
  gates unchanged.
- `.github/workflows/on-demand-e2e.yml` is live for manual-dispatch On-demand E2E;
  `OPENBAO_ON_DEMAND_E2E_ROLE` selects the dedicated `podverse-ci-on-demand-e2e` role and the
  `on-demand-e2e` environment is restricted to `develop`. The legacy `/e2e` comment trigger
  remains retired.
- **Tailscale VPN access (WIF):** OpenBao is reachable only on the Tailscale tailnet, never
  on the public internet. Every CI job that loads OpenBao credentials must join the tailnet
  first using the SHA-pinned `tailscale/github-action` Workload Identity Federation step when
  `vars.OPENBAO_ADDR != '' && vars.OPENBAO_TAILSCALE_ENABLED == 'true'`, passing
  `oauth-client-id: ${{ secrets.TS_OAUTH_CLIENT_ID }}`, `audience: ${{ secrets.TS_AUDIENCE }}`,
  and `tags: tag:ci-openbao`. Do not run untrusted PR code in the same job as `id-token: write`
  and Tailscale unless isolated to mobile-only trusted scripts.

### Branch-bound OIDC role and policy updates

The `podverse-ci-nightly` JWT role is bound to `refs/heads/develop`, so live OIDC verification
must run on `develop` after the workflow is merged; a `workflow_dispatch` from a feature branch
does not satisfy the `ref`/`workflow_ref` claims. When a new workflow or provider path joins the
role:

- Add each workflow to `bound_claims.workflow_ref` as an exact
  `podverse/podverse/.github/workflows/<workflow>.yml@refs/heads/develop` entry. OpenBao accepts
  a list of strings for a bound claim (a match against any item is sufficient). Keep the
  `repository` and `ref` claims exact; do not use a broad `workflow_ref` wildcard.
- Add only exact `secret/data/ci/podverse/providers/<provider>` `read` capabilities to the
  role's policy (for nightly: `browserstack`, `expo`, plus `nightly/*`). Never grant a broad
  `secret/*` read or list/metadata access.
- Inspect the current non-secret configuration before editing:
  `bao read -format=json auth/jwt/role/podverse-ci-nightly` and
  `bao policy read podverse-ci-nightly`. Verify the same way after the update.

`bao write <path> key=value` sends a JSON-looking value for a map/list field such as
`bound_claims` as a plain string; OpenBao rejects it with `expected type
'map[string]interface {}', got unconvertible type 'string'`. Write the whole role payload as JSON
through stdin instead so nested maps/lists stay typed:

```bash
printf '%s' '{"role_type":"jwt","user_claim":"sub","bound_audiences":["openbao"],"bound_claims":{"ref":"refs/heads/develop","repository":"podverse/podverse","workflow_ref":"podverse/podverse/.github/workflows/nightly-e2e.yml@refs/heads/develop"},"bound_claims_type":"string","token_policies":["podverse-ci-nightly"],"token_ttl":120,"token_max_ttl":120,"token_num_uses":1,"token_no_default_policy":true}' | bao write auth/jwt/role/podverse-ci-nightly -
```

Preserve the role's existing TTLs, audience, and policy list when updating it; reading the role
first avoids dropping unrelated claims. Policy writes also accept stdin with `bao policy write
<policy-name> -`.

## Admin populate and rotation (admin/break-glass)

These are admin/break-glass actions: use the `operator` login (or a per-person admin user with the
`openbao-operator` policy), not the daily `workstation-<handle>` login. Use a secure prompt or
temporary out-of-repo input. Do not paste keys into chat, commits, issues, or docs. For example,
after reading values silently into shell variables, run:

```bash
bao kv put secret/ci/podverse/providers/browserstack username="$BROWSERSTACK_USERNAME" access_key="$BROWSERSTACK_ACCESS_KEY"
unset BROWSERSTACK_USERNAME BROWSERSTACK_ACCESS_KEY
```

To keep a single value out of shell history and process arguments, read it silently and pipe it
into `key=-` (`bao kv put` reads a `-` value from stdin). In fish, for example:

```fish
read -s --line | bao kv put secret/ci/podverse/providers/expo token=-
```

Wait for the silent `read>` prompt, paste the value once, press Enter, then run the key-name check
separately. Confirm only key names (never values):

```bash
bao kv get -format=json secret/ci/podverse/providers/browserstack | jq -r '.data.data | keys[]'
```

Rotation updates the same KV path once, then revoke the old BrowserStack key after verification.
No workflow or GitHub environment secret edit is needed for rotated OpenBao values. Ensure the
OpenBao JWT role from the platform plan can read only this provider path with a short token TTL,
and keep audit/snapshot material out of git and CI artifacts.

## Local workstation and agent flow

Assume the operator's interactive shell already has `direnv allow` active for the repo and
exports the OpenBao address from shell configuration (`OPENBAO_ADDR`, with `BAO_ADDR` set for
the `bao` CLI). Interactive commands stay plain; set those variables explicitly only for
non-interactive shells, fresh machines, or remote machines that lack the shell environment.

A workstation user with a short-lived `bao login` (the daily `workstation-<handle>` login;
admin/break-glass actions use `operator` or a per-person admin user with `openbao-operator`) can
run the same wrapper locally without exporting long-lived keys to the shell. The wrapper requires
`--manifest` plus `--provider`; for an ad-hoc one-provider check, invoke the loader directly with
`--path`/`--map` instead:

```bash
bao login -no-print -method=userpass username=workstation-<handle>
node scripts/testing/openbao-provider-wrapper.mjs \
  --manifest path/to/device-cloud-manifest.json \
  --provider browserstack \
  -- <command> [args...]
# Ad-hoc one-provider local check (wrapper rejects --path/--map):
node scripts/testing/openbao-secrets.mjs \
  --path secret/ci/podverse/providers/expo \
  --map token=EXPO_TOKEN \
  -- <command> [args...]
```

Always pass `-no-print` to `bao login`: without it OpenBao prints the token value into the
terminal/chat transcript. Never paste, echo, or capture token output; if a token was displayed,
delete that history entry, treat it as exposed, and re-login with `-no-print` before running
provider commands. Enter the password only at the interactive prompt or via the repo's secret
script/secret card; never put it on a command line.

Verify the session and provider key names without printing values:

```bash
bao token lookup -format=json | jq '{policies: .data.policies, ttl: .data.ttl, display_name: .data.display_name, expire_time: .data.expire_time}'
bao kv get -format=json secret/ci/podverse/providers/browserstack | jq -r '.data.data | keys[]'
```

The second command should print only `access_key` and `username`. Do not pipe Podverse's
`./scripts/nix/with-env` output directly into `jq` or another JSON parser: the devshell banner
is printed before command stdout and breaks parsing. Run these inside an active devshell (or
use a quiet invocation such as `./scripts/nix/with-env --quiet ...` that suppresses the banner);
the loader/wrapper itself should be invoked with an explicit command or after entering the
devshell.

The wrapper uses the local token file in token mode because no OIDC role is set. Use `bao token
renew`/login as needed outside the repo; never commit or copy the token. Agents must treat the
token and any provider key as absent from prompts, logs, commits, and reports.

## Transition fallback, cutover, and completion

1. Populate the OpenBao KV path with the confirmed provider credentials.
2. Ensure the OpenBao role/policy can read the path for the intended workflow.
3. Run a test workflow or local provider command with `OPENBAO_ADDR` configured and inspect logs
   and artifacts for clean redaction. Never paste keys into verification commands.
4. Only after successful verification, remove duplicated values from the GitHub environment
   secrets (`on-demand-e2e`, `nightly-e2e`).
5. Confirm OpenBao is live, available, and functional (`bao status`, OIDC/secret read verified)
   before marking any secret-bearing plan or PR complete. GitHub environment secrets are
   transition/fallback only. A mock, sealed, local-only, or deferred OpenBao does not satisfy
   completion; no dependent plan is complete on fallback-only setup.

## Tests

Tests use local mock HTTP fixtures only; no real network calls or credentials.

```bash
node --test scripts/testing/openbao-secrets.test.mjs
node --test scripts/testing/openbao-provider-wrapper.test.mjs
```

Coverage includes OIDC exchange, KV read, key mapping, local `bao` token mode, missing/denied
secrets, malformed responses, exec isolation, wrapper fallback/fail-closed behavior, and checks
that stdout/stderr do not contain secret values.
