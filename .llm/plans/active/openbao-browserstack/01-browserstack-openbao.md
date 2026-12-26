# 01 — OpenBao-backed BrowserStack credentials for CI and local cloud runs

**Repo:** org-shared + podverse · **Covers:** B1–B4 · **Depends on:** plan 05 Phase C (#1085/#1090)
and plan 08b (#1096) — both merged, Phase 2 wiring present on Podverse `develop` — and OpenBao
platform live/available/functional (`.llm/plans/active/openbao-platform/`; **met per PR #88**).
Phase 1 (loader, wrapper, tests, docs) is complete and merged in org-shared #93; only the
successful real/staging BrowserStack run through OpenBao OIDC and transition-secret cleanup
remain.

## Goal

Implement the required OpenBao secret-loading path for BrowserStack API credentials used by the
provider adapter/tunnel in nightly and on-demand PR runs, while keeping GitHub environment
secrets only as transition/fallback and never exposing keys in logs, reports, comments, or
artifacts. Phase 1 loader/wrapper/tests/docs are merged, OpenBao is live, available, and
functional (PR #88), and Phase 2 manifest/workflow wiring is present on Podverse `develop`
(#1085/#1090/#1096). Live OpenBao OIDC credential loading for BrowserStack has been observed in
nightly runs, but this plan is not complete until a real or staging BrowserStack run succeeds
through OpenBao OIDC with clean output and transition GitHub environment secrets are confirmed
removed after verification.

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
   verified (PR #88); Phase 2 has wired the workflows and live nightly runs have loaded
   BrowserStack credentials via OIDC, but no successful BrowserStack run has completed yet
   (earlier runs failed before fixes #1090/#1095 or were cancelled). Run a real/staging
   BrowserStack flow on `develop` with `OPENBAO_ADDR` set, verify logs/artifacts are clean and
   no fallback is used, then confirm/remove any migrated GitHub environment secret values after
   successful verification (both `pr-e2e` and `nightly-e2e` currently have zero secrets). This
   plan is not complete on a fallback-only, mocked, sealed, deferred, or declined OpenBao setup;
   dependent plans 05/08b cannot complete without the live OpenBao path verified end to end.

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
call occurs on auth/secret-read failure. OpenBao is live, available, and functional; Phase 2
wiring is present on `develop` and live nightly runs have loaded BrowserStack credentials via
OIDC, but a successful real/staging BrowserStack run is still owed. Run one on `develop` (or
inspect the active `nightly-e2e.yml` run) with production workflow roles and inspect
logs/artifacts for clean redaction and no fallback use; never paste keys into verification
commands.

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
  and clean logs/artifacts. (Pending — BrowserStack OIDC loading is verified, but no successful
  end-to-end BrowserStack run has completed yet.)
- Docs cover path/key names (not values), rotation, local `bao` use, fail-closed behavior, and
  transition fallback; workflows, reports, and artifacts contain no keys. (Met — podverse
  `PR-E2E.md`/`NIGHTLY-E2E.md`; org-shared `OPENBAO-CI-SECRETS.md` refreshed in this PR.)
- A deferred, declined, mocked, sealed, or local-only OpenBao does not mark this plan or its
  dependent secret-bearing plans complete.

## Handoff

- **Done:**
  - Phase 1 shared loader, provider wrapper, fixture tests, and loader docs merged on
    org-shared `main` in #93 (`scripts/testing/openbao-secrets.mjs`,
    `scripts/testing/openbao-provider-wrapper.mjs`, tests/fixtures,
    `docs/testing/OPENBAO-CI-SECRETS.md`).
  - OpenBao platform gate is met per PR #88 and live verification:
    `https://openbao.podcastdj.com/v1/sys/health` returns HTTP 200 (`initialized:true`,
    `sealed:false`, version `2.7.4`; re-checked 2026-12-26T05:21Z);
    `secret/ci/podverse/providers/browserstack` is populated at version 1 with keys `username`
    and `access_key` (per PR #88); live GitHub Actions OIDC allow/deny/audit verification
    passed (branch-bound login 200, allowed path read 200, unapproved provider path 403,
    `podverse-ci-nightly` reading a `pr-e2e` path 403, develop-bound production role rejected
    a branch token, wrong-audience token rejected; temporary role/workflow deleted).
  - Phase 2 prerequisites merged on Podverse `develop`: plan 05 Phase C in #1085/#1090 and plan
    08b in #1096 (verified `origin/develop` at `1daf612b2`).
  - Verified Phase 2 work present on `origin/develop`:
    - `scripts/ci/device-cloud-manifest.json` has BrowserStack (`secretPath`
      `secret/ci/podverse/providers/browserstack`, `username` -> `BROWSERSTACK_USERNAME`,
      `access_key` -> `BROWSERSTACK_ACCESS_KEY`) and Expo (`secret/ci/podverse/providers/expo`,
      `token` -> `EXPO_TOKEN`) mappings; `scripts/ci/device-cloud.mjs` and
      `scripts/ci/providers/browserstack.mjs` exist with tests.
    - No `scripts/ci/with-device-cloud-secrets.*` file exists; Podverse invokes the shared
      `org-shared/scripts/testing/openbao-provider-wrapper.mjs` directly for Expo/EAS commands
      and BrowserStack device-cloud commands in `scripts/ci/run-nightly-mobile-cloud.sh`,
      `pr-e2e.yml`, `nightly-e2e.yml`, and `mobile-internal-build.yml`.
    - `nightly-e2e.yml` (`mobile-cloud`) and `pr-e2e.yml` request `id-token: write`, pass
      `OPENBAO_ADDR`/`OPENBAO_ROLE`/`OPENBAO_AUDIENCE` env, and wrap only provider/EAS steps;
      `pr-e2e.yml` web Playwright steps unset provider env. `pr-e2e` has deployment branch
      policy `develop` and environment variable `OPENBAO_ROLE=podverse-ci-pr-e2e`; repo
      variables are `OPENBAO_ADDR=https://openbao.podcastdj.com`,
      `OPENBAO_ROLE=podverse-ci-nightly`, and `PODVERSE_MOBILE_E2E_CLOUD_ENABLED=true`.
    - Docs updated on `develop`: `docs/testing/PR-E2E.md` and `docs/testing/NIGHTLY-E2E.md`.
      `docs/testing/DEVICE-CLOUD.md` does not exist; `NIGHTLY-E2E.md` carries the device-cloud
      docs. `docs/testing/OPENBAO-CI-SECRETS.md` was refreshed in this PR to replace its stale
      "pr-e2e remains plan 08b" note with the live wiring and role override.
  - Live OpenBao OIDC credential loading already verified:
    - Nightly runs 51894580423 (2026-12-26T04:14Z/04:10Z), 51895881761
      (04:29Z/04:33Z), and 51899020363 (04:54Z/04:57Z) logged
      `openbao-provider-wrapper: loaded 2 credential(s) for provider browserstack from
      secret/ci/podverse/providers/browserstack via oidc auth` for both platforms while
      environment-secret fallbacks were empty/absent. Runs 51894580423 and 51895881761 failed
      at BrowserStack API/suite upload (before #1090/#1095 fixes); 51899020363 loaded
      credentials then was cancelled. No successful BrowserStack run has completed yet.
    - `mobile-internal-build.yml` run 51890840111 succeeded on `develop`, logging
      `openbao-provider-wrapper: loaded 1 credential(s) for provider expo from
      secret/ci/podverse/providers/expo via oidc auth` for both internal builds.
  - Cleanup state verified: GitHub environments `pr-e2e` and `nightly-e2e` exist with zero
    environment secrets each; `podverse/podverse` repo secrets contain no
    `BROWSERSTACK_USERNAME`, `BROWSERSTACK_ACCESS_KEY`, or `EXPO_TOKEN`; no migrated secrets
    are present to remove today.
  - Current live attempt: `nightly-e2e.yml` run 51900976906 on `develop` head `1daf612b2`
    (dispatched 2026-12-26T05:08:57Z) had `mobile-cloud-ios` in progress and
    `mobile-cloud-android` queued as of 2026-12-26T05:22Z; outcome not yet recorded.
- **Next agent work:**
  - Inspect current `nightly-e2e.yml` run 51900976906 (or the latest dispatch on `develop`
    after fixes) through completion. Confirm both mobile platforms load BrowserStack through
    OpenBao OIDC (`openbao-provider-wrapper: loaded 2 credential(s) ... via oidc auth`), run
    successfully through BrowserStack, and produce clean logs/artifacts with no fallback use or
    secret values. Do not reimplement Phase 2 or edit plan 05/08b files.
  - If the live run fails on code/config, record the sanitized failure and fix in a separate
    Podverse issue/PR; if it succeeds and artifacts are clean, record the run URL/outcome in
    this plan, confirm environments still have zero transition secrets, and follow the plan
    lifecycle to mark this plan complete (leave plan-only PR #87 draft; do not merge it).
  - If separately verifying the PR E2E OIDC path, dispatch a narrow mobile `pr-e2e.yml` run on
    `develop` for a same-repo PR/ref and confirm the `podverse-ci-pr-e2e` role and clean
    artifacts; note the plan's completion gate is satisfied by a successful real/staging
    BrowserStack run through OpenBao OIDC.
- **Operator decisions:**
  - None open. BrowserStack OSS plan (no re-application or purchase), KV path/key convention
    `secret/ci/podverse/providers/browserstack` (`username`, `access_key`), vendor-neutral
    provider mapping, fail-closed behavior, and transition-only GitHub environment fallback
    are settled.
- **Operator actions:**
  - None required for the OpenBao gate; it is met.
  - Watch the live `nightly-e2e.yml` run 51900976906 (or dispatch on `develop` after a fix) and
    verify both platforms succeed through OpenBao OIDC with clean logs/artifacts and no
    fallback use. Do not add transition secrets unless needed; there are currently none.
  - After successful verification, confirm `pr-e2e` and `nightly-e2e` still have zero migrated
    BrowserStack/Expo secrets (remove any if provisioned in the meantime).
  - Keep OpenBao credentials/keys out of chat, commits, issues, docs, and artifacts; local
    runs continue via a short-lived `bao login -no-print`.
- **Open questions and blockers:**
  - Phase 2 implementation prerequisite is cleared; completion is blocked only on a
    successful real/staging BrowserStack run through OpenBao OIDC with clean logs/artifacts.
    The live credential-loading step is verified; the end-to-end provider run is not yet
    successful (run 51900976906 was still in progress at 2026-12-26T05:22Z, and earlier runs
    failed before #1090/#1095 or were cancelled).
  - No open operator decisions; the OpenBao live/available/functional gate is met. Mock,
    sealed, local-only, or fallback-only behavior still does not satisfy completion.
  - Plan-only PR #87 remains draft and unmerged.
