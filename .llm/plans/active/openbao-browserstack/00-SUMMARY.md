# BrowserStack API secrets through OpenBao

Status: Phase 1 complete (merged in org-shared #93); Phase 2 pending plan 05 Phase C and
plan 08b workflow wiring. Split from the org CI testing plan set so this loader/integration
can be developed and tested in parallel with the OpenBao platform deployment
(`.llm/plans/active/openbao-platform/`), org-shared plan 02, and the BrowserStack provider
adapter in plan 05 Phase C / plan 08b. **Completion gate:** this plan and every dependent
secret-bearing plan/PR are not completed until OpenBao is live, available, and functional and
the BrowserStack credential path is verified end to end. The OpenBao platform gate is met
(live health check and PR #88 verification); completion still requires a real/staging
BrowserStack run through OpenBao and removal of migrated GitHub environment secrets after
verification. GitHub environment secrets remain transition/fallback only; a mock, sealed, or
deferred OpenBao does not satisfy completion.

Execution lanes: Phase 1 (shared loader, provider wrapper, mock tests, and loader docs) is
merged in org-shared #93. Phase 2 (provider manifest mapping, workflow wrapper, and
PR/nightly workflow edits) waits for plan 05 Phase C and plan 08b; rebase then and do not
edit those plans' files before they merge.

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
  version `2.7.4`).
- **Done — BrowserStack provider path:** `secret/ci/podverse/providers/browserstack` is
  populated at version 1 with logical keys `username` and `access_key` (per PR #88; only key
  names/lengths and metadata were printed, never values).
- **Done — OIDC roles, policies, and audit:** platform roles/policies (`podverse-ci-pr-e2e`,
  `podverse-ci-nightly`) are present; live GitHub Actions OIDC
  verification passed for allow/deny/audit (branch-bound login 200, allowed BrowserStack path
  read 200, unapproved provider path 403, `podverse-ci-nightly` reading a `pr-e2e` path 403,
  develop-bound production role rejecting a branch token 400, wrong-audience token 400;
  temporary role/workflow deleted and production roles unchanged).
- **Pending — Phase 2 workflow verification:** after plan 05 Phase C and plan 08b merge and
  Phase 2 wires the provider wrapper and workflows, run a real/staging BrowserStack test
  through OpenBao OIDC with `OPENBAO_ADDR` configured, inspect logs/artifacts for clean
  redaction and no fallback use, then remove migrated values from GitHub environment secrets
  (`pr-e2e`, `nightly-e2e`). Verified on 2026-12-25 that `podverse/podverse` currently has no
  GitHub environments (`total_count: 0`), so there are no migrated environment secrets to
  remove yet; if transition secrets are added before verification, remove them only after the
  successful run. Never paste keys into chat, commits, issues, or plan docs.

## Done when

- OpenBao is live, available, and functional; `bao status` and the provider secret path verify.
  (Met — PR #88 and live health check.)
- The shared loader and tests pass with mock OIDC/OpenBao responses, including denied/missing
  secret failure and no secret-value logging. (Met — merged in org-shared #93.)
- Provider credential mapping and workflow wrapper load BrowserStack credentials through
  OpenBao OIDC; BrowserStack remains behind the provider adapter. GitHub environment secrets
  are transition/fallback only and do not satisfy completion.
- A real or staging BrowserStack run succeeds through OpenBao with short-lived OIDC
  credentials and clean logs/artifacts; local operator flow and rotation/fallback docs are
  complete.
- A deferred, declined, mocked, sealed, or local-only OpenBao does not mark this plan or
  dependent secret-bearing plans complete.

## Handoff

- **Done:**
  - Phase 1 shared loader, provider wrapper, fixture tests, and loader docs merged on
    org-shared `main` in #93 (`scripts/testing/openbao-secrets.mjs`,
    `scripts/testing/openbao-provider-wrapper.mjs`, tests/fixtures,
    `docs/testing/OPENBAO-CI-SECRETS.md`).
  - OpenBao platform gate is met per PR #88 and live verification: `https://openbao.podcastdj.com/v1/sys/health`
    returns HTTP 200 (`initialized:true`, `sealed:false`, version `2.7.4`);
    `secret/ci/podverse/providers/browserstack` is populated at version 1 with keys
    `username` and `access_key`; live GitHub Actions OIDC allow/deny/audit verification passed
    (branch-bound login 200, allowed path read 200, unapproved provider path 403,
    `podverse-ci-nightly` reading a `pr-e2e` path 403, develop-bound production role rejected
    a branch token, wrong-audience token rejected; temporary role/workflow deleted;
    production roles unchanged).
  - Verified on Podverse `develop`: `.github/workflows/nightly-e2e.yml` exists (plan 04
    merged), but `scripts/ci/device-cloud-manifest.json`, `scripts/ci/device-cloud.mjs`,
    `scripts/ci/providers/browserstack.mjs`, `scripts/ci/with-device-cloud-secrets.*`, and
    `.github/workflows/pr-e2e.yml` do not exist yet (plan 05 Phase C and plan 08b not
    started). GitHub environments for `podverse/podverse` are empty (`total_count: 0`), so no
    migrated GitHub environment secrets are present to remove today.
- **Next agent work:**
  - Wait for plan 05 Phase C and plan 08b to merge, then rebase this branch and implement
    Phase 2: add `scripts/ci/with-device-cloud-secrets.*`, the
    `scripts/ci/device-cloud-manifest.json` BrowserStack provider entry (`secretPath`
    `secret/ci/podverse/providers/browserstack`, credentials `username` ->
    `BROWSERSTACK_USERNAME`, `access_key` -> `BROWSERSTACK_ACCESS_KEY`), wire
    `pr-e2e.yml` and `nightly-e2e.yml` through the shared loader/wrapper with
    `id-token: write` and non-secret `OPENBAO_ADDR`/role config, and update
    `docs/testing/PR-E2E.md` and `docs/testing/DEVICE-CLOUD.md` (refresh
    `docs/testing/OPENBAO-CI-SECRETS.md` if its current-state note is stale). Keep GitHub
    environment secret fallback transition-only, fail closed when OpenBao is configured but
    unavailable, and keep provider env names out of core workflow logic.
  - Do not edit plan 05 Phase C or plan 08b files before they merge, and do not add
    placeholder workflows.
- **Operator decisions:**
  - None open. BrowserStack OSS plan (no re-application or purchase), KV path/key convention
    `secret/ci/podverse/providers/browserstack` (`username`, `access_key`), vendor-neutral
    provider mapping, fail-closed behavior, and transition-only GitHub environment fallback
    are settled.
- **Operator actions:**
  - None required for the OpenBao gate; it is met.
  - After Phase 2 lands, run the real/staging BrowserStack verification through OpenBao OIDC
    with production workflow roles on `develop`, inspect logs/artifacts for clean redaction
    and no fallback use, then remove any migrated BrowserStack values from GitHub environment
    secrets (`pr-e2e`, `nightly-e2e`). There are currently no GitHub environments/secrets to
    remove; if transition secrets are provisioned before verification, remove them only after
    the successful run.
  - Keep OpenBao credentials/keys out of chat, commits, issues, docs, and artifacts; local
    runs continue via a short-lived `bao login -no-print`.
- **Open questions and blockers:**
  - Phase 2 is blocked on plan 05 Phase C and plan 08b merging, then rebasing and wiring the
    manifest/workflows; plan-only PRs remain draft and unmerged.
  - Completion is blocked on a real or staging BrowserStack run through OpenBao OIDC with
    clean logs/artifacts and removal of migrated GitHub environment secrets after
    verification.
  - No other open questions; the OpenBao live/available/functional gate is met. Mock, sealed,
    local-only, or fallback-only behavior still does not satisfy completion.
