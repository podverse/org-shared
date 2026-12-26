# 05 — Adopt the confirmed BrowserStack device/browser cloud behind a provider adapter

**Repo:** org-shared (decision/doc) + podverse (spike and adapter) · **Covers:** R2, R5, R6, R9, R11, R15 · **Depends on:** 04 for Phase C (plan 01 is merged), plus OpenBao live, available, and functional for plan completion (`.llm/plans/completed/openbao-platform/` and `.llm/plans/completed/openbao-browserstack/`). **Status: complete (2026-12-26).** Phase A/B docs and spike passed; Phase C implementation merged in Podverse #1085/#1090/#1097 (issue #1082); OpenBao-backed setup-check run `51904268627` loaded BrowserStack (2 keys) and Expo (1 key) through OIDC with provider APIs HTTP 200; OpenBao-backed mobile PR E2E run `51904339862` passed `mobile ios hello-world` on `iPhone 17 Pro-26` (1/1, ~167s) with clean logs/artifacts and no transition fallback; `pr-e2e` and `nightly-e2e` have zero secrets.

**Status detail (2026-12-25):** Phase A was documented and the Phase B Android spike ran
2026-12-24 with no-go at `tab-more` (APK #30 on `Google Pixel 10 Pro-16.0`, iOS build not
spent). A bounded follow-up was approved: Android first reusing APK #30 (one
flow/tunnel/parallel), conditional at most one EAS-managed `.next` internal iOS build and one
`hello-world` run on `iPhone 17 Pro-26` only if Android passes; no beta/production, full suite,
or paid capacity. **Follow-up Android result: passed** (build
`3bf2a1c658255ab5a4b2e1ef2df470e1c5ee0e1f`, session `a53f57c4c00921b755ecf89275cd9c317c23950e`,
49s test) after starting the mobile E2E API and test-assets through the tunnel and pointing both
API base URLs at `http://bs-local.com:4230/api/v2`. Root cause of the original `tab-more`
failure: the startup `/config` failure logged an error and showed the dev LogBox toast over the
bottom tab bar, so the first tap hit/dismissed the toast instead of the tab. **Follow-up iOS
result: passed** on 2026-12-25 with EAS internal build #43 (`podverse-next-5.6.0-43-internal-ios.ipa`,
EAS `8da8ced5-9bda-4aef-a59e-92d1736f0226`) after two resolved blockers: (1) cleartext HTTP ATS
for `http://bs-local.com:8081`, fixed by the internal-only `bs-local.com` exception in Podverse
PR #1077 plus the shared onboarding/URL-field flow fixes; and (2) the debug dev client's
`ws://bs-local.com:8081` HMR/network-inspector WebSockets are ATS-blocked, so a later lazy
chunk's `HMRClient.registerBundle` called `DevSettings.reload('Bundle Splitting – Metro
disconnected')` in a loop, while the cold ~26 MB bundle exceeded the 20s `TIMEOUT_SLOWEST`.
Starting Metro with `EXPO_NO_METRO_LAZY=1` and setting BrowserStack Maestro `TIMEOUT_SLOWEST`
to `120000` passed `hello-world` in 86.2s test / 121s session (BrowserStack build
`9b41cc8fe1afd6e15df04ba394879dde278ac8d9`, session
`a48b597e7ca18fab2d4ad02bd1d3c3033b22e254`, full flow + API health ok). **Phase B returned go**
and Phase C/08b proceeded in order. **Phase C implementation (2026-12-26):** merged in Podverse
#1085/#1090/#1097 (issue #1082) — provider-neutral
`device-cloud.mjs`, BrowserStack provider, manifest, nightly cloud mobile jobs with
busy/concurrency guards, cached internal EAS app resolution, and the weekly/manual internal EAS
build guard workflow; fixture/unit tests passed. Live verification passed via setup-check
`51904268627` and mobile PR E2E `51904339862` (clean logs/artifacts, no fallback); the earlier
full nightly run `51900976906` was cancelled and not rerun. Plan 08b remains active only for
the explicit local web dispatch fix in podverse #1102 under #1099.

## Issue

- Podverse implementation: https://github.com/podverse/podverse/issues/1082
- Plan/docs tracking: https://github.com/podverse/org-shared/issues/91

## Goal

Use Podverse's **already-confirmed BrowserStack open-source plan** to answer one question with
evidence: can BrowserStack simplify unattended mobile E2E enough to replace local/self-hosted
runs? Record the answer and, if the spike succeeds, implement a provider-neutral adapter with
BrowserStack as its first provider (App Automate for mobile and Automate for optional web
cloud sessions). Cloud runs are change-gated: never call BrowserStack for unchanged,
docs-only, or web-only scheduled mobile runs; PR/on-demand use is gated by plans 08a/08b.

Do not apply to the OSS program again, do not buy a paid plan, and do not rewrite the mobile
suite before the spike passes. The remaining vendor work is configuring API credentials,
confirming the plan's limits, and validating backend reachability from real devices.

## Files

- `docs/testing/DEVICE-CLOUD.md` (new — comparison, active OSS-plan instructions, credential
  names, verified plan limits, cost guardrails, provider-neutral interface and path rules)
- `scripts/ci/device-cloud.mjs` (new in podverse — provider-neutral CLI/interface for planning,
  running, cancelling, fetching artifacts, and normalizing results; Phase C)
- `scripts/ci/device-cloud.test.mjs` (new — argument/capability validation and normalized
  report conversion tests; Phase C)
- `scripts/ci/providers/browserstack.mjs` (new — BrowserStack REST/CLI adapter for App Automate
  and Automate; Phase C)
- `scripts/ci/providers/browserstack.test.mjs` (new — fixture tests for response/failure
  parsing and report/artifact conversion; no network calls; Phase C)
- `scripts/ci/device-cloud-manifest.json` (new — single source of truth for provider-neutral
  suites, platforms, devices/browsers, spec/flow references, provider capabilities, and
  selection caps; plan 08a references these device/browser IDs instead of duplicating them)
- `.github/workflows/nightly-e2e.yml` (edit in Phase C only, after 04 is merged — optional
  cloud mobile jobs on `ubuntu-latest` when provider is enabled and the plan 04 mobile change
  gate says mobile-relevant paths changed; fail fast as `cloud-busy` if another CI cloud run is
  active; do not alter 04's report/gate logic beyond the mobile job seam)
- `.github/workflows/mobile-internal-build.yml` (new in Phase C only, after the spike returns
  go — weekly scheduled + manual `workflow_dispatch` EAS `internal` dev-client build workflow
  only, using `EXPO_TOKEN` via OpenBao, gated by native fingerprint, pre-build static checks,
  1-attempt cap, and 7-day per-platform cooldown unless `force=true`; `beta`/`production` store
  builds remain strictly manual-only)
- `.github/workflows/smoke-mobile.yml` (new in Phase C only, after the spike and a stable cloud
  job — mobile smoke flows; do not edit plan 03's `ci.yml`)
- `scripts/mobile/e2e-device.sh` / `apps/mobile/e2e/shared/connect-dev-client.yaml` (edit only
  if the spike proves a small, shared flow/config change is needed; do not fork the suite)

Phase ownership: Phase A/B edits only `docs/testing/DEVICE-CLOUD.md` (and local spike notes,
not product workflows or adapter scripts). Keep the branch as a draft PR until Phase C is
unblocked. Phase C runs on the same branch after 04 merges and Phase B returns go; rebase onto
the merged 04 branch and use the plan 02 report contract. Do not edit plan 03's smoke/publish
files, plan 08a's selector files, or the OpenBao loader files.

## Phase A — document and proceed with the existing plan (org-shared)

Write `docs/testing/DEVICE-CLOUD.md` with the comparison and the active-plan instructions:

- Use GitHub-hosted Linux for web/API smoke + nightly; no device cloud needed there.
- **BrowserStack OSS plan is already confirmed for Podverse.** Do not submit another
  application or start a trial. Plan 05's remaining setup is:
  1. Operator obtains/stores `BROWSERSTACK_USERNAME` and `BROWSERSTACK_ACCESS_KEY` in GitHub
     environment secrets (`nightly-e2e`, `pr-e2e`) and in the operator's local Hermes
     environment for the spike as temporary bootstrap. Before plan completion, populate
     `secret/ci/podverse/providers/browserstack` and load the credentials through OpenBao OIDC.
     Never commit keys or paste them into chat/PRs.
  2. Confirm the current OSS plan's limits/entitlement (parallel sessions, allowed device
     minutes or unlimited usage, attribution/logo requirements, whether org-shared/Podverse is
     the registered project). Record the verified limits in the doc without guessing; use
     BrowserStack's account/API or ask the operator for the current plan details. Confirm
     whether Automate browser sessions are usable under the same plan for plans 08a/08b's
     optional web-cloud path; do not block the mobile spike on that answer.
  3. Choose one parallel/session for CI and keep usage bounded to measured nightly/smoke/pr runs.
     Scheduled cloud runs must use the plan 04 mobile change gate: compare against the last
     commit where mobile jobs actually ran, skip unchanged/docs-only/web-only nights before any
     BrowserStack API call, and let manual dispatch be the explicit override. Plan 08's manual
     PR workflow reuses the same provider and tunnel with its own selector gate.
  4. **OpenBao completion gate:** this plan is not complete until OpenBao is live, available,
     and functional and the BrowserStack credentials load through OpenBao OIDC in the
     implemented workflow/local path. GitHub environment secrets and local files are
     transition-only fallback; mocked or deferred OpenBao does not satisfy completion.
- Record the fallback: if the existing plan's credentials or limits block the spike, keep
  local/self-hosted Maestro, pause, and do not purchase a paid plan without measured need.
- Keep the comparison table for context (AWS Device Farm $0.17/device-minute or ~$250/mo per
  slot with no first-class Maestro; Maestro Cloud ~$250/device/mo; Sauce Labs ~$149–$199/mo per
  parallel; TestMu AI / LambdaTest and TestingBot lower entry tiers). Re-check prices only if
  the OSS plan later becomes unavailable; never hard-code a stale purchase decision.

## Phase B — spike one smoke flow (podverse branch, no committed secrets)

Run a time-boxed spike with one or two simple flows (`hello-world`, then `api-health`):

1. Build the smallest usable app binary (dev-client build or standalone E2E build) for iOS and
   Android. Document which path works with `EXPO_PUBLIC_MOBILE_E2E=1` and what build secrets/EAS
   profiles are required. Prefer reusing the existing EAS setup over inventing a new native
   pipeline.
2. Establish backend reachability from a cloud device: test BrowserStack Local tunnel (or an
   equivalent secure tunnel) to a CI-hosted API + Metro + test-assets stack, or a standalone E2E
   build pointed at a reachable test endpoint. Check `EXPO_PUBLIC_MOBILE_API_BASE_URL_IOS/ANDROID`
   and the `connect-dev-client` Metro URL flow; fix only the minimal config needed for a remote
   host.
3. Run the flow through BrowserStack's API/CLI using the existing OSS plan's credentials with a
   temporary local env; verify reports, screenshots/video, and logs can be downloaded by API
   without opening the dashboard. No new application, trial, or purchase is needed. Temporary
   local credentials are bootstrap only; plan completion still requires the OpenBao path.
4. Record wall clock, failure clarity, flake rate, and whether local API/fixtures/test-assets data
   behaves the same on real devices. Write findings and any flow changes needed in
   `docs/testing/DEVICE-CLOUD.md`. Also record whether a simple web spec can run through the same
   tunnel/provider for plans 08a/08b's optional web-cloud selector.

If the spike cannot run reliably without a large rewrite (e.g., dev client/tunnel fails for a
core flow), stop and keep nightly mobile on the self-hosted runner path; report the blocker.

### Approved follow-up (2026-12-25)

- Reuse APK #30 (no EAS build) for one bounded Android `tab-more` diagnosis on
  `Google Pixel 10 Pro-16.0`: one flow, one `BrowserStackLocal` tunnel, one parallel, artifact
  download by API, cancel on failure.
- If Android passes, spend at most one EAS-managed `.next` `internal` iOS build and run
  `hello-world` on `iPhone 17 Pro-26` under the same one-flow/one-tunnel/one-parallel limits.
  The operator approved EAS-managed `.next` internal iOS provisioning profiles for
  `PodverseNext` and `ImageNotification` on 2026-12-25 (reuse the existing distribution
  certificate; stop before a new certificate unless separately approved) and approved
  registering **one** real device UDID in the Podverse LLC Apple team (EAS requires one before
  creating an ad-hoc profile; register the UDID only, do not install the EAS build on it;
  BrowserStack re-signs uploaded `.ipa` files, so its UDIDs are not needed). `beta`/`production`
  remain manual-only; never buy capacity or run the full suite.
- Use a short-lived local OpenBao token with `bao login -no-print` (never print/paste token
  values); load BrowserStack credentials through the OpenBao loader/wrapper. Revoke/delete any
  token that was displayed and re-login before live calls. If the operator has not completed
  that login, stop at that operator-only step.
- Fix/verify the BrowserStack artifact endpoint paths for `commands_log`/`crash_logs` (404) and
  `network_log` (400) before Phase C adapter work. Record the follow-up outcome (go/no-go) in
  `docs/testing/DEVICE-CLOUD.md` and PR #94.
- Follow-up runbook correction: even `hello-world` calls `GET /config` at startup. Start
  `npm run mobile:e2e:api:bg` and `npm run mobile:e2e:test-assets:bg` alongside Metro, and set
  `EXPO_PUBLIC_MOBILE_API_BASE_URL_IOS`/`..._ANDROID` to `http://bs-local.com:4230/api/v2`
  before `npm run mobile:dev:e2e`; otherwise the API error logs and the dev LogBox toast covers
  the bottom tab bar, swallowing the first tab tap.
- Follow-up outcome (2026-12-25): Android `hello-world` passed after that runbook correction
  (BrowserStack build `3bf2a1c658255ab5a4b2e1ef2df470e1c5ee0e1f`, session
  `a53f57c4c00921b755ecf89275cd9c317c23950e`, test 49s). It was a harness/config gap, not a
  product navigation bug. EAS internal iOS build #42 (`488ef4e51`) first hit HTTP ATS blocking
  `http://bs-local.com:8081`; Podverse PR #1077 added the internal-only `bs-local.com` ATS
  exception plus optional first-launch onboarding handling and the URL-field point correction
  (`50%,42%` on 402×874). Build #43 (`podverse-next-5.6.0-43-internal-ios.ipa`, EAS
  `8da8ced5-9bda-4aef-a59e-92d1736f0226`) fetched over the tunnel but looped reloading the ~24
  MB bundle: `ws://bs-local.com:8081` HMR/inspector WebSockets fail under ATS, and Expo
  Router's lazy chunk `HMRClient.registerBundle` then calls `DevSettings.reload('Bundle
  Splitting – Metro disconnected')`; the cold bundle also exceeded the 20s timeout. Starting
  Metro with `EXPO_NO_METRO_LAZY=1` and setting `TIMEOUT_SLOWEST=120000` made build #43 pass
  `hello-world` in 86.2s test / 121s session (BrowserStack build
  `9b41cc8fe1afd6e15df04ba394879dde278ac8d9`, session
  `a48b597e7ca18fab2d4ad02bd1d3c3033b22e254`; screenshot shows API base URL
  `http://bs-local.com:4230/api/v2`, API health ok). **Phase B returned go.** Phase C/08b are
  unblocked after plan 04 merges and in plan order; operator-only steps remain for
  `EXPO_TOKEN`, the `pr-e2e` environment, and real/staging OpenBao OIDC verification.

## Phase C — adapter and workflow integration (only if spike succeeds)

- Implement `scripts/ci/device-cloud.mjs` and `scripts/ci/providers/browserstack.mjs` behind a
  provider-neutral interface: inputs suite/selectors, platform/device/browser, app/build or
  URL/tunnel config, and output normalized result + report/failure fragments plus downloaded
  screenshots/video/logs. Core orchestration must not import vendor-specific details; only
  `providers/browserstack.mjs` knows BrowserStack env names/API shapes. Future vendors replace
  the provider module and manifest capabilities, not policy/workflows. Provider credentials
  must load through the OpenBao wrapper/path (`secret/ci/podverse/providers/browserstack`) for
  plan completion; GitHub environment secrets remain transition-only fallback.
- **Execution topology & concurrency:**
  - Cloud mobile CI jobs run on GitHub-hosted `ubuntu-latest` with a per-run disposable stack
    (Postgres, seeded API, test-assets, Metro) and per-run `BrowserStackLocal` tunnel with a
    unique `localIdentifier`, always torn down on `always()`. Never depend on the operator's
    workstation or alpha/beta/prod.
  - Enforce **max 1 active CI cloud E2E run** across `nightly-e2e.yml` and `pr-e2e.yml`:
    pre-flight check via GitHub Actions API before starting any stack or BrowserStack call,
    plus a workflow concurrency guard against simultaneous race triggers. CI fails fast instead
    of queueing (`nightly-e2e.yml` skips as `cloud-busy` in the job summary; `pr-e2e.yml`
    updates the PR sticky comment with a link to the active run), making zero BrowserStack
    calls when busy.
  - Reserve at least 1 of the 5 BrowserStack parallels for opt-in local runs. In local opt-in
    mode, the adapter checks BrowserStack plan/parallel availability and waits/retries politely
    up to 2–3 minutes before failing clearly if busy.
- **`internal` EAS binary lifecycle (budget-safe):**
  - `beta` and `production` store builds remain 100% manual-only; update
    `mobile-store-builds-on-demand.mdc` only for the `internal` CI dev-client workflow below.
  - Add `.github/workflows/mobile-internal-build.yml` (weekly schedule + manual
    `workflow_dispatch`) using `EXPO_TOKEN` loaded through OpenBao
    `secret/ci/podverse/providers/expo` with logical key `token` mapped to `EXPO_TOKEN`, with
    four hard anti-runaway guards: (1) native fingerprint gate — skip with 0 EAS builds if the
    current fingerprint matches the newest finished `internal` build on EAS; (2) pre-build
    static checks (lint, type-check, mobile unit tests, `check-eas-mobile-packages.mjs`); (3)
    single attempt only (`max-attempts: 1`, single concurrency, no retries); (4) 7-day
    per-platform cooldown via EAS `build:list` unless the operator passes `force=true` on
    manual dispatch.
  - Operator action deferred until Phase B returns go: store `EXPO_TOKEN` at
    `secret/ci/podverse/providers/expo` key `token` using secure input, verify only the key
    name, and verify OpenBao OIDC read access when Phase C wires the workflow.
  - Nightly and manual PR E2E cloud runs reuse the cached `internal` dev-client binaries
    (re-uploading from EAS to BrowserStack only when BrowserStack's 30-day upload expires) and
    serve live JS from the commit/PR via Metro. If the commit's native fingerprint does not
    match the cached `internal` build, report the mismatch clearly instead of silently testing
    stale native code.
- Add unit tests for argument validation, capability checks, API response/failure parsing,
  concurrency/busy gating, fingerprint matching, and report conversion using fixture JSON (no
  network calls in tests).
- In `nightly-e2e.yml`, let the mobile matrix choose the cloud adapter on `ubuntu-latest` when
  repo variables/secrets are configured and the plan 04 mobile change gate says mobile-relevant
  paths changed since the last mobile run; otherwise skip without calling BrowserStack. Keep
  the self-hosted runner path as fallback. Upload the same report artifacts and summary.
  Scheduled nightly stays on `develop` only; manual `workflow_dispatch` may target any ref.
- Decision: after at least one week of stable cloud mobile smoke runs, add mobile smoke to the
  deploy gate through the cloud job; keep the current Linux gate (unit/API/web/management-web)
  unchanged until then. A cloud outage must produce an infra handoff, not a false product bug.
- Cloud artifact retention follows the shared split: nightly 30 days; smoke, PR, and cloud demo
  artifacts 14 days.
- Add a short local-debug note: local dev and coding agents default to local simulators/emulators
  for fast iteration; local BrowserStack is available on explicit opt-in against a local
  ephemeral test stack.
- PR E2E integration is manual `workflow_dispatch` only (no `/e2e` comment trigger); see plan
  08b for authorization and sticky-PR report details.

## Verification

From org-shared and podverse worktrees:

```bash
# org-shared
node agent-tools/guidance-inventory/check.mjs
# podverse
node --test scripts/ci/nightly-change-gate.test.mjs scripts/ci/device-cloud.test.mjs scripts/ci/providers/browserstack.test.mjs
```

Operator after merge: confirm OpenBao is live, available, and functional; populate
`secret/ci/podverse/providers/browserstack` with `BROWSERSTACK_USERNAME` and
`BROWSERSTACK_ACCESS_KEY` from the confirmed OSS plan (GitHub environment secrets
`nightly-e2e` and `pr-e2e` are transition-only fallback), set `OPENBAO_ADDR`,
`OPENBAO_ROLE`, and `PODVERSE_MOBILE_E2E_CLOUD_ENABLED=true`, then dispatch
`gh workflow run mobile-internal-build.yml` once to seed the finished internal build and
`gh workflow run nightly-e2e.yml --ref develop` and inspect the downloaded `nightly-report`
artifact. Confirm the provider/tunnel credentials load through OpenBao OIDC with no secret
values in logs or artifacts. Never paste the keys in chat or commit them. Use a short-lived
local `bao login -no-print` token for operator/agent runs and never pipe the Podverse devshell
banner into JSON parsers. Store `EXPO_TOKEN` at `secret/ci/podverse/providers/expo` key `token`
(Phase B returned go; Phase C uses it in the internal build and cloud app resolution); verify
key names only and OpenBao OIDC read access. **Live result (2026-12-26):** setup-check run
`51904268627` passed (OpenBao OIDC loaded BrowserStack 2 keys + Expo 1 key; provider APIs HTTP
200; transition env empty), and mobile PR E2E run `51904339862` passed `mobile ios hello-world`
on `iPhone 17 Pro-26` (1/1, ~167s, clean artifacts, no fallback). `pr-e2e` and `nightly-e2e`
still have zero secrets.

## Done when

- The comparison and active-plan setup instructions are documented in org-shared.
- No re-application or purchase is needed; the existing BrowserStack OSS plan is used via API
  keys loaded through OpenBao for completion.
- OpenBao is live, available, and functional; BrowserStack credentials load through OpenBao
  with short-lived OIDC tokens, and fallback-only deployment is not marked complete.
- BrowserStack is called only for mobile-relevant changes since the last mobile run (or
  explicit manual dispatch/deploy-gate runs); unchanged, docs-only, and web-only scheduled runs
  make no cloud API calls.
- The spike result is recorded with a go/no-go decision.
- If go: the adapter runs the same Maestro flows through API keys, produces normalized reports,
  keeps BrowserStack details behind the provider module (so another vendor can replace it),
  and the nightly workflow can run mobile in the cloud without manual dashboard steps.
- The adapter contract is documented with web/browser capability for plans 08a/08b's optional
  cloud web selector; no vendor assumptions leak into policy or orchestration.
- If no-go: the doc records why, the blocker is reported, and local/self-hosted remains the
  documented path without buying a plan.
- The follow-up scope/outcome is recorded (Phase B returned go 2026-12-25: Android and iOS
  passed); Phase C is merged in Podverse #1085/#1090/#1097 (issue #1082) and live-verified via
  setup-check `51904268627` and mobile PR E2E `51904339862` (clean logs/artifacts, no fallback,
  zero environment secrets). Plan archived as completed 2026-12-26.
