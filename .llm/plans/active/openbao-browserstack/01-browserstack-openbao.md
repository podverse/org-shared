# 01 — OpenBao-backed BrowserStack credentials for CI and local cloud runs

**Repo:** org-shared + podverse · **Covers:** B1–B4 · **Depends on:** `.llm/plans/active/openbao-platform/` (OpenBao server/OIDC roles live, available, functional), plan 05 Phase C, plan 08b. Loader/tests and loader docs can start now in parallel with org-shared plan 02 and the platform plan; workflow/manifest wiring waits for 05 Phase C and 08b, then rebase before editing those files.

## Goal

Implement the required OpenBao secret-loading path for BrowserStack API credentials used by the
provider adapter/tunnel in nightly and on-demand PR runs, while keeping GitHub environment
secrets only as transition/fallback and never exposing keys in logs, reports, comments, or
artifacts. The loader and mock tests can be built in parallel with the OpenBao platform work;
final integration verification happens once the platform is live. This plan is not complete
until OpenBao is live, available, and functional and a real or staging BrowserStack run loads
credentials through OpenBao OIDC with clean output.

## Files

Phase 1 (can start now, disjoint from org-shared plan 02 and the platform plan):

- `scripts/testing/openbao-secrets.mjs` (new in org-shared — dependency-free Node loader:
  reads GitHub Actions OIDC request token/URL, exchanges at OpenBao JWT login endpoint with the
  configured role/audience, fetches named KV v2 keys, maps to env vars, and runs a child
  command with env overlay; supports local short-lived `bao` token mode; prints only status,
  never values; fails closed)
- `scripts/testing/openbao-secrets.test.mjs` (new — mock HTTP OIDC/OpenBao fixtures for login,
  KV read, key mapping, missing/denied secret, malformed response, exec isolation, and
  no-secret-value stdout/stderr)
- `docs/testing/OPENBAO-CI-SECRETS.md` (new in org-shared — path/key names, operator populate/
  rotate steps, fallback/cutover behavior, local `bao` flow, privacy rules)

Phase 2 (after plan 05 Phase C and plan 08b merge; rebase first):

- `scripts/ci/with-device-cloud-secrets.sh` or `.mjs` (new in podverse — generic provider
  wrapper: reads provider credential env mapping from the plan 05 manifest/config, resolves
  `OPENBAO_ADDR`/role or fallback, invokes the shared loader around the provider-adapter/tunnel
  command only)
- `scripts/ci/device-cloud-manifest.json` (edit in podverse — add provider credential mapping
  for BrowserStack: logical `username` -> `BROWSERSTACK_USERNAME`, `access_key` ->
  `BROWSERSTACK_ACCESS_KEY`, and provider secret path alias; keep future providers additive)
- `.github/workflows/pr-e2e.yml` and `.github/workflows/nightly-e2e.yml` (edit in podverse —
  when OpenBao is configured, request `id-token: write`, pass non-secret role/address config,
  and run provider/tunnel steps through the wrapper; otherwise keep GitHub environment secret
  path; no BrowserStack-specific branching in workflow logic)
- `docs/testing/PR-E2E.md`, `docs/testing/DEVICE-CLOUD.md` (edit in podverse — non-secret env
  var names, path/key names, operator populate/rotate steps, fallback/cutover behavior, local
  `bao` workflow, privacy rules; keep org-shared `OPENBAO-CI-SECRETS.md` canonical for shared
  loader rules)
- `scripts/ci/openbao-secrets` integration tests/fixtures if needed for provider wrapper (no
  real network or credentials)

## Implementation

1. **Loader contract:** define CLI/module shape for `openbao-secrets.mjs`, e.g. exchange
   `ACTIONS_ID_TOKEN_REQUEST_URL`/`ACTIONS_ID_TOKEN_REQUEST_TOKEN` with role/audience, call
   `POST /v1/auth/jwt/login`, then `GET /v1/secret/data/ci/podverse/providers/<provider>`, and
   `exec` the requested command with mapped env vars. For local development, accept an
   existing short-lived token from the operator's `bao login` environment outside the repo;
   never read/write credentials in repo files or print values. Redact error bodies if they
   could echo secrets.
2. **Provider mapping:** keep BrowserStack details in the provider manifest/module. The generic
   wrapper requests the selected provider's secret path/mapping and passes injected env only
   to the adapter/tunnel child process. Do not write secrets to `$GITHUB_ENV` for unrelated
   steps, and do not import `BROWSERSTACK_*` env names in core workflow logic.
3. **Workflows:** request `id-token: write` and load provider credentials through OpenBao
   around the adapter/tunnel steps. During transition, GitHub environment secrets (`pr-e2e`,
   `nightly-e2e`) may bootstrap/fallback, but plan completion requires OpenBao live, available,
   and functional and the workflow using the OpenBao path. If OpenBao login/read fails, fail
   closed with an infra message and stop before any provider call; never silently fall back or
   log secret values. Keep the plan 04 change gate, plan 05 caps, and plans 08a/08b
   actor/selector gates exactly as they are.
4. **Local agent flow:** document how an operator with `bao login` can invoke the same wrapper
   to run selected mobile cloud flows locally without exporting long-lived keys to the shell;
   agents must treat any token/key as absent from prompts, logs, commits, and reports.
5. **Cutover and completion:** populate the OpenBao KV path and test with `OPENBAO_ADDR` set;
   verify logs/artifacts are clean and remove migrated GitHub environment secret values after
   successful real/staging verification. This plan is not complete on a fallback-only, mocked,
   sealed, deferred, or declined OpenBao setup; dependent plans 05/08b cannot complete without
   the live OpenBao path verified.

## Verification

From org-shared and podverse worktrees:

```bash
# org-shared
node agent-tools/guidance-inventory/check.mjs
node --test scripts/testing/openbao-secrets.test.mjs
# podverse
node --test scripts/ci/device-cloud.test.mjs scripts/ci/pr-e2e-command.test.mjs
```

With a mock/local OpenBao endpoint, verify OIDC exchange, scoped read, env mapping for
`BROWSERSTACK_USERNAME`/`BROWSERSTACK_ACCESS_KEY`, missing/denied secret fail-closed behavior,
and that stdout/stderr/logs/artifacts contain no secret values. Confirm the GitHub environment
secret fallback works only during transition, and with OpenBao configured confirm no provider
call occurs on auth/secret-read failure. Once OpenBao is live, available, and functional, run a
real or staging PR/nightly path through OpenBao OIDC and inspect logs/artifacts for clean
redaction and no fallback use; never paste keys into verification commands.

## Done when

- OpenBao is live, available, and functional; `bao status`, KV path, and OIDC role access verify.
- Shared loader and wrapper are implemented with fixture tests and no secret leakage.
- BrowserStack provider credentials load from OpenBao KV for CI/local provider execution
  through a vendor-neutral mapping; GitHub environment secrets are transition/fallback only.
- A real or staging BrowserStack run succeeds through OpenBao with short-lived OIDC credentials
  and clean logs/artifacts.
- Docs cover path/key names (not values), rotation, local `bao` use, fail-closed behavior, and
  transition fallback; workflows, reports, and artifacts contain no keys.
- A deferred, declined, mocked, sealed, or local-only OpenBao does not mark this plan or its
  dependent secret-bearing plans complete.
