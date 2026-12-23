# 09 — OpenBao short-lived secrets for CI and preview runs

**Repo:** org-shared + podverse · **Covers:** R2, R6, R16 · **Depends on:** 05, 08

## Goal

Decide whether OpenBao adds value and, if the operator confirms an available server/policy/audit
setup, add it as an optional secret broker for on-demand/nightly browser/device runs and local
agent sessions. OpenBao supplies short-lived, scoped secrets; it does not run tests or replace
the provider adapter. Plans 05/08 must work with GitHub environment secrets alone, so OpenBao is
an additive phase 2.

## Recommendation

Yes, use OpenBao for **short-lived secret delivery and rotation**, not as a required dependency:

- GitHub Actions authenticates with OIDC (`id-token: write`) to an OpenBao role bound to the
  Podverse repo, workflow ref, and allowed branch/event claims; it receives a short-lived token
  (minutes) and reads only the scoped paths needed by that job. Leases expire; no admin/root
  token is ever placed in GitHub or the repo.
- Scope provider credentials (for example `BROWSERSTACK_USERNAME` and
  `BROWSERSTACK_ACCESS_KEY`) and ephemeral app/test-environment secrets through the loader:
  throwaway database credentials, JWT/session keys, test-user passwords, test-assets/webhook
  keys. Prefer dynamic database credentials if the OpenBao database engine is already available;
  otherwise generate per-run random values locally.
- Keep BrowserStack keys in GitHub environment secrets (`pr-e2e`, `nightly-e2e`) as the MVP
  fallback. Use OpenBao only when `OPENBAO_ADDR`/role is configured; if the OpenBao path is
  selected and fails, fail closed rather than silently using stale values.
- Keep Hermes GitHub App private keys and operator state outside the repo and outside the CI
  loader unless a later explicit decision moves them; plan 06's boundary stays intact.
- Local developers/agents can use a short-lived `bao login` token from the operator environment
  when they need provider credentials; never paste tokens/keys into chat, commits, `.env`
  committed files, state files in the repo, or test artifacts. The operator may revoke the token
  when done.
- The only OpenBao reference currently found in the local repos is the trusted SSH CA public key
  in `pv-nixos-flake`; do not assume a usable OpenBao server or OIDC auth exists. Confirm the
  actual address, auth method, KV/database mounts, policy/audit logging with the operator before
  implementing this plan; otherwise defer without blocking plans 05/08.

## Files

- `docs/testing/OPENBAO-CI-SECRETS.md` (new in org-shared — decision, OIDC role/policy shape,
  secret path names only, rotation/lease rules, local operator flow, GitHub-secret fallback,
  audit/redaction requirements; no actual secret values)
- `scripts/testing/openbao-secrets.mjs` (new in org-shared — dependency-free loader using Node
  built-ins: exchange `ACTIONS_ID_TOKEN_REQUEST_*` OIDC token at OpenBao login endpoint, fetch
  only named KV/dynamic secrets, write masked exports to temp/`$GITHUB_ENV` without printing
  values, fail closed on auth/validation errors)
- `scripts/testing/openbao-secrets.test.mjs` (new — mock HTTP/OIDC fixture tests; no real
  network/credentials)
- `scripts/ci/load-ci-secrets.sh` or wrapper in podverse (new/optional — calls shared loader for
  selected secret names, checks required vars, never echoes values)
- `.github/workflows/pr-e2e.yml` and `.github/workflows/nightly-e2e.yml` (edit in podverse —
  request `id-token: write` only when OpenBao mode is enabled; load scoped secrets before the
  provider/tunnel step; keep GitHub environment secret fallback; avoid exposing provider keys to
  unrelated test steps)
- `docs/testing/PR-E2E.md` / `docs/testing/DEVICE-CLOUD.md` (edit in podverse — document
  optional OpenBao env vars and local `bao` login names; no secrets)
- `00-EXECUTION-ORDER.md`/operator docs already list the external OpenBao role/policy setup as
  operator-only work.

## Verification

From org-shared and podverse worktrees:

```bash
# org-shared
node agent-tools/guidance-inventory/check.mjs
node --test scripts/testing/openbao-secrets.test.mjs
# podverse (when wrapper/workflow added)
node --test scripts/ci/pr-e2e-command.test.mjs scripts/ci/device-cloud.test.mjs
```

Using a mock/local OpenBao endpoint or fixture test, verify OIDC token exchange, scoped secret
fetch, missing/denied secret failure, masking, and that logs/artifacts contain no secret values.
Confirm the GitHub-environment-secret path still runs with OpenBao unset. Never paste real keys
into a test command output or commit.

## Done when

- The operator has confirmed whether OpenBao is available, with role/policy/audit/lease TTL
  documented using names only.
- If available: opted-in CI runs can obtain only their scoped short-lived secrets via OIDC;
  logs/artifacts are clean; leases expire; GitHub environment secrets remain fallback.
- If not available or deferred: the docs explicitly record that decision and plans 05/08 use
  GitHub environment secrets without OpenBao.
