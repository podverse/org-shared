# BrowserStack API secrets through OpenBao

Status: **complete**. Phase 1 merged in org-shared #93; Phase 2 wiring merged on Podverse
`develop` (#1085/#1090/#1097/#1096). Live verification passed: setup-check run `51904268627`
loaded BrowserStack (2 keys) and Expo (1 key) through OpenBao OIDC and both provider APIs
returned HTTP 200; OpenBao-backed mobile PR E2E run `51904339862` passed `mobile ios
hello-world` on `iPhone 17 Pro-26` (1/1, ~167s) with clean logs/artifacts and no transition
fallback. GitHub environments `pr-e2e` and `nightly-e2e` still have zero secrets, and
`podverse/podverse` has no BrowserStack/Expo repo secrets. Split from the org CI testing plan
set so this loader/integration could be developed and tested in parallel with the OpenBao
platform deployment (`.llm/plans/completed/openbao-platform/`), org-shared plan 02, and the
BrowserStack provider adapter in plan 05 Phase C / plan 08b. **Completion gate:** OpenBao is
live, available, and functional; the BrowserStack credential path is verified end to end with
a successful run; no migrated GitHub environment secrets remain. GitHub environment secrets
remain transition/fallback only; a mock, sealed, or deferred OpenBao does not satisfy
completion.

Execution lanes: Phase 1 (shared loader, provider wrapper, mock tests, and loader docs) merged
in org-shared #93. Phase 2 (provider manifest mapping, workflow wrapper wiring, and docs)
merged on Podverse `develop` (#1085/#1090/#1097/#1096). The shared
`org-shared/scripts/testing/openbao-provider-wrapper.mjs` is invoked directly from Podverse
scripts/workflows; no separate `scripts/ci/with-device-cloud-secrets.*` file exists. Live
verification and cleanup checks are complete.

## Requests

| Row | Request                                                                                                                                                                                                                                                                 |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1  | Make BrowserStack API credentials (`BROWSERSTACK_USERNAME`, `BROWSERSTACK_ACCESS_KEY`) available to CI/provider execution through OpenBao short-lived OIDC tokens rather than long-lived GitHub secrets.                                                                |
| B2  | Keep the secret delivery vendor-neutral behind the provider adapter so future providers can use the same loader/path convention.                                                                                                                                        |
| B3  | Keep a GitHub environment secret fallback only during transition, fail closed on a configured-but-broken OpenBao path, and never expose credentials in logs, reports, PR comments, or test artifacts. Plan completion requires OpenBao live, available, and functional. |
| B4  | Support local operator/agent cloud runs with a short-lived OpenBao login when available, without committing tokens or keys.                                                                                                                                             |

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
- **Done — Phase 2 successful run verification and cleanup:** setup-check run `51904268627`
  (2026-12-26, `mode=setup`, `develop`) passed: OpenBao OIDC loaded 2 BrowserStack keys and 1
  Expo key, BrowserStack plan API and Expo auth API both returned HTTP 200, and transition
  env vars were empty. OpenBao-backed mobile PR E2E run `51904339862` (2026-12-26, `ref=develop`,
  `mobile ios hello-world`, `iPhone 17 Pro-26`) passed 1/1 in ~167s; `pr-e2e-run` /
  `pr-e2e-report` artifacts are clean, logs show `via oidc auth` and no fallback use, and no
  secret values appear. Both GitHub environments `pr-e2e` and `nightly-e2e` still have zero
  secrets, and `podverse/podverse` has no `BROWSERSTACK_USERNAME`, `BROWSERSTACK_ACCESS_KEY`,
  or `EXPO_TOKEN` repo secrets, so there are no migrated secrets to remove. Never paste keys
  into chat, commits, issues, or plan docs.

## Done when

- OpenBao is live, available, and functional; `bao status` and the provider secret path verify.
  (Met — PR #88 and live health check re-verified 2026-12-26.)
- The shared loader and tests pass with mock OIDC/OpenBao responses, including denied/missing
  secret failure and no secret-value logging. (Met — merged in org-shared #93.)
- Provider credential mapping and workflow wrapper load BrowserStack credentials through
  OpenBao OIDC; BrowserStack remains behind the provider adapter. GitHub environment secrets
  are transition/fallback only and do not satisfy completion. (Met — wiring present on Podverse
  `develop`; live OIDC loading verified by setup-check run `51904268627` and mobile run
  `51904339862`.)
- A real or staging BrowserStack run succeeds through OpenBao with short-lived OIDC
  credentials and clean logs/artifacts; local operator flow and rotation/fallback docs are
  complete. (Met — run `51904339862` passed with clean artifacts; setup-check run
  `51904268627` verified BrowserStack/Expo OIDC loading and API auth.)
- A deferred, declined, mocked, sealed, or local-only OpenBao does not mark this plan or
  dependent secret-bearing plans complete.

## Handoff

- **Done:**
  - Phase 1 shared loader, provider wrapper, fixture tests, and loader docs merged on
    org-shared `main` in #93; Phase 2 wiring merged on Podverse `develop` in #1085/#1090/#1097
    and #1096.
  - OpenBao platform gate met per PR #88 and live health check
    (`https://openbao.podcastdj.com/v1/sys/health`, HTTP 200, `initialized:true`,
    `sealed:false`, version `2.7.4`); `secret/ci/podverse/providers/browserstack` holds
    `username`/`access_key` and `secret/ci/podverse/providers/expo` holds `token` (names only,
    never values); live OIDC allow/deny/audit verification passed.
  - Live setup-check run `51904268627` (`nightly-e2e.yml`, `mode=setup`, `develop`) succeeded:
    BrowserStack (2 keys) and Expo (1 key) loaded via OpenBao OIDC; BrowserStack plan API and
    Expo auth API returned HTTP 200; transition env vars were empty and no fallback was used.
  - Live OpenBao-backed mobile PR E2E run `51904339862` (`pr-e2e.yml`, `ref=develop`,
    `mobile ios hello-world`) succeeded on `iPhone 17 Pro-26` (1/1 passed, ~167s,
    device-cloud duration 167s, result artifact `pr-e2e-report` clean). Logs show
    `openbao-provider-wrapper: loaded 2 credential(s) for provider browserstack ... via oidc
auth` and `loaded 1 credential(s) for provider expo ... via oidc auth`; `pr-e2e` and
    `nightly-e2e` environments still have zero secrets and no secret values appear in logs or
    artifacts.
  - Plan-only PR #87 updated, plans archived under
    `.llm/plans/completed/openbao-browserstack/`, and the completed draft PR closed without
    merging.
- **Next agent work:** none.
- **Operator decisions:** none open.
- **Operator actions:** none.
- **Open questions and blockers:** none. Completion gate satisfied.
