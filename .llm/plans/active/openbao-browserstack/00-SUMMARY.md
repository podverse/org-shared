# BrowserStack API secrets through OpenBao

Status: Phase 1 complete (merged in org-shared #93); Phase 2 implementation/wiring is present on
Podverse `develop` after plan 05 Phase C (#1085/#1090) and plan 08b (#1096) merged. Remaining:
a successful real/staging BrowserStack run through OpenBao OIDC with clean logs/artifacts and
transition-secret cleanup after verification. Live BrowserStack credential loading through
OpenBao OIDC has already been observed in nightly runs, but those runs failed at BrowserStack
before a successful test run completed. Split from the org CI testing plan set so this
loader/integration can be developed and tested in parallel with the OpenBao platform deployment
(`.llm/plans/active/openbao-platform/`), org-shared plan 02, and the BrowserStack provider
adapter in plan 05 Phase C / plan 08b. **Completion gate:** this plan and every dependent
secret-bearing plan/PR are not completed until OpenBao is live, available, and functional and
the BrowserStack credential path is verified end to end with a successful run. The OpenBao
platform gate is met (live health check and PR #88 verification); completion still requires a
successful real/staging BrowserStack run through OpenBao and confirmation that no migrated
GitHub environment secrets remain after verification. GitHub environment secrets remain
transition/fallback only; a mock, sealed, or deferred OpenBao does not satisfy completion.

Execution lanes: Phase 1 (shared loader, provider wrapper, mock tests, and loader docs) is
merged in org-shared #93. Phase 2 (provider manifest mapping, workflow wrapper wiring, and
docs) is present on Podverse `develop` (#1085/#1090/#1096); do not reimplement it. The shared
`org-shared/scripts/testing/openbao-provider-wrapper.mjs` is invoked directly from Podverse
scripts/workflows; no separate `scripts/ci/with-device-cloud-secrets.*` file exists. Next work
is live run verification and cleanup only.

## Requests

| Row | Request |
| --- | --- |
| B1 | Make BrowserStack API credentials (`BROWSERSTACK_USERNAME`, `BROWSERSTACK_ACCESS_KEY`) available to CI/provider execution through OpenBao short-lived OIDC tokens rather than long-lived GitHub secrets. |
| B2 | Keep the secret delivery vendor-neutral behind the provider adapter so future providers can use the same loader/path convention. |
| B3 | Keep a GitHub environment secret fallback only during transition, fail closed on a configured-but-broken OpenBao path, and never expose credentials in logs, reports, PR comments, or test artifacts. Plan completion requires OpenBao live, available, and functional. |
| B4 | Support local operator/agent cloud runs with a short-lived OpenBao login when available, without committing tokens or keys. |

## Decisions

- **Secret path:** store BrowserStack provider credentials in KV v2 at
  `secret/ci/podverse/providers/browserstack` (API `/v1/secret/data/ci/podverse/providers/browserstack`)
  with logical keys `username` and `access_key`. The OpenBao platform plan grants the Podverse
  CI OIDC roles read only for the allowed provider path(s). Future providers use
  `secret/ci/podverse/providers/<provider>`, not a new workflow branch.
- **Generic loader:** use org-shared `scripts/testing/openbao-secrets.mjs` (dependency-free
  Node built-ins) to exchange the GitHub Actions OIDC token at OpenBao's JWT login endpoint,
  fetch only the named KV keys, and execute a child command with mapped environment variables.
  Use `scripts/testing/openbao-provider-wrapper.mjs` to read a provider's `secretPath` and
  credential mapping from the device-cloud manifest and invoke the loader around the child
  command only. Credentials exist only in the provider/tunnel process environment, not
  `$GITHUB_ENV` for unrelated test steps. Never print secret values; support local operator
  use via an existing short-lived `bao login` token (outside the repo) and fail closed on
  missing/denied secrets.
- **Provider-neutral wiring:** add a small provider credential mapping in the plan 05
  device-cloud manifest (for example BrowserStack logical keys -> `BROWSERSTACK_USERNAME` /
  `BROWSERSTACK_ACCESS_KEY`) and a generic wrapper that loads the selected provider's OpenBao
  path before invoking the provider adapter/tunnel. Only the provider entry knows BrowserStack
  env names; core workflow logic asks for the selected provider's secret map. Another provider
  adds a manifest entry and OpenBao path without rewriting the workflow.
- **Workflow behavior:** in `pr-e2e.yml` and `nightly-e2e.yml`, request `id-token: write` and
  load the provider secret through OpenBao only around the provider-adapter/tunnel steps using
  the non-secret `OPENBAO_ADDR`/role config. During transition, GitHub environment secrets
  (`pr-e2e`, `nightly-e2e`) may remain as bootstrap/fallback, but plan completion requires
  OpenBao live, available, and functional and the workflow using the OpenBao path. If OpenBao
  login/read fails, fail closed with a clear infra error; do not silently fall back or log
  token contents.
- **Rotation and scope:** rotating BrowserStack keys means updating one OpenBao path (not each
  GitHub environment); tokens are short-lived and never cached in the repo. Keys are injected
  only into adapter/tunnel commands, and report/log redaction from plan 02 still applies.
  Keep the same one-parallel/cost rules from plan 05; OpenBao does not change when BrowserStack
  is called or how many runs are allowed.
- **Completion requirement (not optional):** this plan is not complete until OpenBao is live,
  available, and functional and a real or staging BrowserStack run succeeds through OpenBao
  with short-lived OIDC credentials and clean logs/artifacts. GitHub environment secrets may
  bootstrap development but cannot substitute for this completion gate. A decided defer or
  decline leaves the plan incomplete and does not release dependent plans 05/08b.

## Operator-only steps

- **Done — OpenBao platform gate:** OpenBao is live, available, and functional, verified by
  PR #88 and the live `/v1/sys/health` response (`200`, `initialized:true`, `sealed:false`,
  version `2.7.4`; re-checked 2026-12-26T05:21Z).
- **Done — BrowserStack provider path:** `secret/ci/podverse/providers/browserstack` is
  populated at version 1 with logical keys `username` and `access_key` (per PR #88; only key
  names/lengths and metadata were printed, never values).
- **Done — OIDC roles, policies, and audit:** platform roles/policies (`podverse-ci-pr-e2e`,
  `podverse-ci-nightly`) are present; live GitHub Actions OIDC
  verification passed for allow/deny/audit (branch-bound login 200, allowed BrowserStack path
  read 200, unapproved provider path 403, `podverse-ci-nightly` reading a `pr-e2e` path 403,
  develop-bound production role rejecting a branch token 400, wrong-audience token 400;
  temporary role/workflow deleted and production roles unchanged). The dedicated
  `podverse-ci-pr-e2e` role, `pr-e2e` environment (restricted to `develop`), and
  `OPENBAO_ROLE=podverse-ci-pr-e2e` override are wired per #1092/#1096.
- **Done — Phase 2 wiring present on Podverse `develop`:** plan 05 Phase C merged in #1085/#1090
  and plan 08b merged in #1096; `device-cloud-manifest.json` maps BrowserStack and Expo
  credentials, `nightly-e2e.yml`/`pr-e2e.yml` request `id-token: write`, and the shared
  wrapper loads credentials around provider/EAS commands. Live BrowserStack OIDC loading was
  observed in nightly runs 51894580423, 51895881761, and 51899020363, but those runs failed or
  were cancelled before a successful BrowserStack run completed.
- **Pending — Phase 2 successful run verification and cleanup:** confirm a real/staging
  BrowserStack test succeeds through OpenBao OIDC with `OPENBAO_ADDR` configured, inspect
  logs/artifacts for clean redaction and no fallback use, then confirm/remove any migrated
  values from GitHub environment secrets (`pr-e2e`, `nightly-e2e`). Both environments
  currently have zero secrets and `podverse/podverse` has no BrowserStack/Expo repo secrets, so
  there are no migrated secrets to remove today; if transition secrets are added before
  verification, remove them only after the successful run. Never paste keys into chat, commits,
  issues, or plan docs.

## Done when

- OpenBao is live, available, and functional; `bao status` and the provider secret path verify.
  (Met — PR #88 and live health check re-verified 2026-12-26.)
- The shared loader and tests pass with mock OIDC/OpenBao responses, including denied/missing
  secret failure and no secret-value logging. (Met — merged in org-shared #93.)
- Provider credential mapping and workflow wrapper load BrowserStack credentials through
  OpenBao OIDC; BrowserStack remains behind the provider adapter. GitHub environment secrets
  are transition/fallback only and do not satisfy completion. (Met — wiring present on Podverse
  `develop`; live OIDC credential loading observed in nightly runs.)
- A real or staging BrowserStack run succeeds through OpenBao with short-lived OIDC
  credentials and clean logs/artifacts; local operator flow and rotation/fallback docs are
  complete. (Pending — successful BrowserStack run still owed; docs are present.)
- A deferred, declined, mocked, sealed, or local-only OpenBao does not mark this plan or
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
