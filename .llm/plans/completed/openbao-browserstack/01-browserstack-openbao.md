# 01 — OpenBao-backed BrowserStack credentials for CI and local cloud runs

**Repo:** org-shared + podverse · **Covers:** B1–B4 · **Depends on:** plan 05 Phase C
(#1085/#1090/#1097) and plan 08b (#1096) — merged, Phase 2 wiring present on Podverse `develop`
— and OpenBao platform live/available/functional (`.llm/plans/completed/openbao-platform/`;
**met per PR #88**). **Status: complete.** Phase 1 merged in org-shared #93; live setup-check run
`51904268627` loaded BrowserStack (2 keys) and Expo (1 key) via OpenBao OIDC with provider APIs
returning HTTP 200; OpenBao-backed mobile PR E2E run `51904339862` passed `mobile ios
hello-world` on `iPhone 17 Pro-26` (1/1, ~167s) with clean logs/artifacts and no transition
fallback; `pr-e2e` and `nightly-e2e` still have zero secrets.

## Goal

Implement the required OpenBao secret-loading path for BrowserStack API credentials used by the
provider adapter/tunnel in nightly and on-demand PR runs, while keeping GitHub environment
secrets only as transition/fallback and never exposing keys in logs, reports, comments, or
artifacts. Phase 1 loader/wrapper/tests/docs are merged, OpenBao is live, available, and
functional (PR #88), Phase 2 manifest/workflow wiring is present on Podverse `develop`
(#1085/#1090/#1097/#1096), and a real BrowserStack run has succeeded through OpenBao OIDC with
clean output and zero transition environment secrets.

## Files

Phase 1 (done — merged in org-shared #93; disjoint from org-shared plan 02 and the platform
plan):

- `scripts/testing/openbao-secrets.mjs` (merged in org-shared #93 — dependency-free Node
  loader: reads GitHub Actions OIDC request token/URL, exchanges at OpenBao JWT login endpoint
  with the configured role/audience, fetches named KV v2 keys, maps to env vars, and runs a
  child command with env overlay; supports local short-lived `bao` token mode; prints only
  status, never values; fails closed)
- `scripts/testing/openbao-provider-wrapper.mjs` (merged in org-shared #93 — vendor-neutral
  wrapper reading provider `secretPath`/`credentials` from the device-cloud manifest and
  driving the loader around provider/tunnel commands)
- `scripts/testing/openbao-secrets.test.mjs`,
  `scripts/testing/openbao-provider-wrapper.test.mjs`, and fixtures (merged in org-shared #93
  — mock HTTP OIDC/OpenBao fixtures for login, KV read, key mapping, missing/denied secret,
  malformed response, exec isolation, and no-secret-value stdout/stderr)
- `docs/testing/OPENBAO-CI-SECRETS.md` (merged in org-shared #93 — path/key names, operator
  populate/rotate steps, fallback/cutover behavior, local `bao` flow, privacy rules)

Phase 2 (present on Podverse `develop` — landed via plan 05 Phase C #1085/#1090 and plan 08b
#1096; do not reimplement; remaining is live verification only):

- `scripts/ci/device-cloud-manifest.json` (present — BrowserStack provider mapping:
  `secretPath` `secret/ci/podverse/providers/browserstack`, logical `username` ->
  `BROWSERSTACK_USERNAME`, `access_key` -> `BROWSERSTACK_ACCESS_KEY`, plus Expo mapping
  `secret/ci/podverse/providers/expo` `token` -> `EXPO_TOKEN`)
- `scripts/ci/device-cloud.mjs` and `scripts/ci/providers/browserstack.mjs` (present — provider
  adapter and orchestration; BrowserStack env names stay out of core workflow logic)
- Shared wrapper invocation (present — no separate `scripts/ci/with-device-cloud-secrets.*`
  file exists): `scripts/ci/run-nightly-mobile-cloud.sh`, `pr-e2e.yml`, `nightly-e2e.yml`, and
  `mobile-internal-build.yml` invoke `org-shared/scripts/testing/openbao-provider-wrapper.mjs`
  directly around Expo/EAS and BrowserStack commands only
- `.github/workflows/pr-e2e.yml` and `.github/workflows/nightly-e2e.yml` (present — request
  `id-token: write`, pass `OPENBAO_ADDR`/`OPENBAO_ROLE`/`OPENBAO_AUDIENCE` env, wrap provider
  commands; `pr-e2e` has deployment branch policy `develop` and `OPENBAO_ROLE=podverse-ci-pr-e2e`;
  fallback env secrets remain transition-only)
- `docs/testing/PR-E2E.md`, `docs/testing/NIGHTLY-E2E.md` (present — non-secret env var names,
  path/key names, fallback/cutover, local `bao` flow, privacy rules).
  `docs/testing/DEVICE-CLOUD.md` does not exist; `NIGHTLY-E2E.md` carries the device-cloud docs.
  `docs/testing/OPENBAO-CI-SECRETS.md` in org-shared refreshed in this PR to remove its stale
  "pr-e2e remains plan 08b" note
- Unit tests/integration fixtures (present in podverse/org-shared; no real network calls or
  credentials)

## Implementation

1. **Loader contract:** define CLI/module shape for `openbao-secrets.mjs`, e.g. exchange
   `ACTIONS_ID_TOKEN_REQUEST_URL`/`ACTIONS_ID_TOKEN_REQUEST_TOKEN` with role/audience, call
   `POST /v1/auth/jwt/login`, then `GET /v1/secret/data/ci/podverse/providers/<provider>`, and
   `exec` the requested command with mapped env vars. For local development, accept an
   existing short-lived token from the operator's `bao login` environment outside the repo;
   never read/write credentials in repo files or print values. Redact error bodies if they
   could echo secrets. (Done in Phase 1 — merged in org-shared #93.)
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
5. **Cutover and completion:** the OpenBao KV path is populated and OIDC read/deny/audit is
   verified (PR #88); Phase 2 wired the workflows. Live verification passed: setup-check run
   `51904268627` loaded BrowserStack (2 keys) and Expo (1 key) via OpenBao OIDC (provider APIs
   HTTP 200), and OpenBao-backed mobile PR E2E run `51904339862` passed `mobile ios hello-world`
   on `iPhone 17 Pro-26` (1/1, ~167s) with clean logs/artifacts and no fallback. Both `pr-e2e`
   and `nightly-e2e` have zero environment secrets and `podverse/podverse` has no
   BrowserStack/Expo repo secrets. Completion gate satisfied; no fallback/mock/sealed/deferred
   OpenBao would have satisfied it.

## Verification

From org-shared and podverse worktrees:

```bash
# org-shared (Phase 1 — merged in org-shared #93)
node agent-tools/guidance-inventory/check.mjs
node --test scripts/testing/openbao-secrets.test.mjs \
  scripts/testing/openbao-provider-wrapper.test.mjs
# podverse (Phase 2 wiring present on develop #1085/#1090/#1096; run if touching code)
node --test scripts/ci/device-cloud.test.mjs \
  scripts/ci/providers/browserstack.test.mjs
```

With a mock/local OpenBao endpoint, verify OIDC exchange, scoped read, env mapping for
`BROWSERSTACK_USERNAME`/`BROWSERSTACK_ACCESS_KEY`, missing/denied secret fail-closed behavior,
and that stdout/stderr/logs/artifacts contain no secret values. Confirm the GitHub environment
secret fallback works only during transition, and with OpenBao configured confirm no provider
call occurs on auth/secret-read failure. Live verification is complete: setup-check run
`51904268627` loaded BrowserStack/Expo credentials via OpenBao OIDC (provider APIs HTTP 200, no
fallback), and mobile PR E2E run `51904339862` passed `mobile ios hello-world` on
`iPhone 17 Pro-26` with clean logs/artifacts; both environments have zero secrets. Never paste
keys into verification commands.

## Done when

- OpenBao is live, available, and functional; `bao status`, KV path, and OIDC role access verify.
  (Met — PR #88 and live health check re-verified 2026-12-26; `secret/ci/podverse/providers/browserstack`
  populated with `username`/`access_key` per PR #88.)
- Shared loader and wrapper are implemented with fixture tests and no secret leakage.
  (Met — merged in org-shared #93.)
- BrowserStack provider credentials load from OpenBao KV for CI/local provider execution
  through a vendor-neutral mapping; GitHub environment secrets are transition/fallback only.
  (Met — wiring present on Podverse `develop`; live OIDC credential loading observed in
  nightly runs.)
- A real or staging BrowserStack run succeeds through OpenBao with short-lived OIDC credentials
  and clean logs/artifacts. (Met — setup-check run `51904268627` verified OIDC loading and
  provider API auth; mobile PR E2E run `51904339862` passed `mobile ios hello-world` on
  `iPhone 17 Pro-26`, 1/1, with clean artifacts.)
- Docs cover path/key names (not values), rotation, local `bao` use, fail-closed behavior, and
  transition fallback; workflows, reports, and artifacts contain no keys. (Met — podverse
  `PR-E2E.md`/`NIGHTLY-E2E.md`; org-shared `OPENBAO-CI-SECRETS.md`.)
- A deferred, declined, mocked, sealed, or local-only OpenBao does not mark this plan or its
  dependent secret-bearing plans complete.

## Handoff

- **Done:**
  - Phase 1 shared loader, provider wrapper, fixture tests, and loader docs merged on
    org-shared `main` in #93 (`scripts/testing/openbao-secrets.mjs`,
    `scripts/testing/openbao-provider-wrapper.mjs`, tests/fixtures,
    `docs/testing/OPENBAO-CI-SECRETS.md`).
  - OpenBao platform gate met per PR #88 and live verification:
    `https://openbao.podcastdj.com/v1/sys/health` HTTP 200 (`initialized:true`,
    `sealed:false`, version `2.7.4`); `secret/ci/podverse/providers/browserstack` holds
    `username`/`access_key` and `secret/ci/podverse/providers/expo` holds `token` (names only,
    never values); live GitHub Actions OIDC allow/deny/audit verification passed.
  - Phase 2 merged on Podverse `develop`: plan 05 Phase C in #1085/#1090/#1097 and plan 08b in
    #1096. `device-cloud-manifest.json` maps BrowserStack and Expo credentials; shared
    `openbao-provider-wrapper.mjs` is invoked directly around provider/EAS commands; no
    separate `scripts/ci/with-device-cloud-secrets.*` file exists. `pr-e2e` has deployment
    branch policy `develop` and `OPENBAO_ROLE=podverse-ci-pr-e2e`; repo variables are
    `OPENBAO_ADDR=https://openbao.podcastdj.com`, `OPENBAO_ROLE=podverse-ci-nightly`, and
    `PODVERSE_MOBILE_E2E_CLOUD_ENABLED=true`.
  - Live verification passed:
    - `nightly-e2e.yml` setup-check run `51904268627` succeeded: OpenBao OIDC loaded 2
      BrowserStack keys and 1 Expo key; BrowserStack plan API and Expo auth API returned HTTP
      200; transition env vars were empty and no fallback was used.
    - `pr-e2e.yml` run `51904339862` succeeded (`ref=develop`, `mobile ios hello-world`,
      `iPhone 17 Pro-26`, 1/1 passed, ~167s; build `c33b9559e9f192f6e585186511c5cce134183fc3`);
      logs show OIDC loading for BrowserStack (2 keys) and Expo (1 key), clean `pr-e2e-run` /
      `pr-e2e-report` artifacts with no secret values, and no fallback use.
    - GitHub environments `pr-e2e` and `nightly-e2e` still have zero environment secrets;
      `podverse/podverse` has no `BROWSERSTACK_USERNAME`, `BROWSERSTACK_ACCESS_KEY`, or
      `EXPO_TOKEN` repo secrets; no migrated secrets remain.
  - Plan files archived under `.llm/plans/completed/openbao-browserstack/`; PR #87 updated and
    closed as a completed plan-only draft without merging.
- **Next agent work:** none.
- **Operator decisions:** none open.
- **Operator actions:** none.
- **Open questions and blockers:** none. Completion gate satisfied.
