# Device and browser cloud testing

This document covers the device-cloud decision for Podverse and org-wide adopters: the vendor
comparison, the active BrowserStack open-source plan setup, cost and call guardrails, the
provider-neutral adapter contract, and the prepared Phase B spike runbook.

Status:

- **Phase A (this document):** complete.
- **BrowserStack OSS plan:** already confirmed for Podverse. Do not submit another application,
  start a trial, or buy a paid plan.
- **Phase B spike:** ran 2026-12-24 on Android against `Podverse Next` build 30; result
  **no-go (pause)**. Dev-client launch through the Local Testing tunnel and artifact downloads
  worked, but the single `hello-world` flow failed 3/3 attempts after the stale local Metro was
  fixed: tapping `tab-more` did not navigate to `more-screen` on `Google Pixel 10 Pro-16.0`
  (Maestro 1.39.13 twice and 2.12.0 once). The iOS build was not spent. Keep local/self-hosted
  Maestro; see [Spike record to fill](#5-spike-record-to-fill).
- **Follow-up spike (2026-12-25):** bounded Android diagnosis first, reusing APK #30 (no EAS
  build) on `Google Pixel 10 Pro-16.0` with one flow, one tunnel, and one parallel. If Android
  passes, at most one EAS-managed `.next` `internal` iOS build and one `hello-world` run on
  `iPhone 17 Pro-26` under the same limits. The operator approved EAS-managed `.next` internal
  iOS provisioning profiles on 2026-12-25 (reuse the existing distribution certificate; no
  beta/production or store submission) and approved registering **one** real device UDID in the
  Podverse LLC Apple team because EAS requires at least one registered device before creating an
  ad-hoc profile. Register the device only; do not install the EAS build on it (BrowserStack
  re-signs the uploaded `.ipa` for its own devices; its UDID is not needed). Stop before
  registering additional devices or creating a new distribution certificate. No
  beta/production builds, full suite, or paid capacity. **Android result: passed** once the
  mobile E2E API and test-assets were reachable through the tunnel (root cause below).
  **iOS result: passed** on 2026-12-25 with EAS internal build #43
  (`podverse-next-5.6.0-43-internal-ios.ipa`, EAS build
  `8da8ced5-9bda-4aef-a59e-92d1736f0226`) once Metro ran with `EXPO_NO_METRO_LAZY=1` and the
  BrowserStack Maestro env raised `TIMEOUT_SLOWEST` to `120000` (root cause and workaround
  below). **Phase B returns go**: Phase C/08b proceeded after plan 04 merged and in plan order.
  Operator gates (Expo token, `develop`-restricted `on-demand-e2e` environment, OpenBao OIDC setup)
  were completed before the live verification runs. See
  [Follow-up result (2026-12-25)](#follow-up-result-2026-12-25).
- **OpenBao completion gate:** this plan and related secret-bearing plans/PRs are not complete
  until OpenBao is live, available, and functional and BrowserStack credentials load through
  OpenBao. A mock, sealed, local-only, or deferred OpenBao does not satisfy completion.
- **Phase C adapter and workflow integration:** complete. Implemented and merged in Podverse
  PRs #1085/#1090/#1097 (issue #1082) and #1096 (plan 08b). Local fixture/type/lint checks,
  OpenBao OIDC loading, and `PODVERSE_MOBILE_E2E_CLOUD_ENABLED` repo setup are verified.
  Live verification passed: setup-check run `51904268627` loaded BrowserStack (2 keys) and Expo
  (1 key) via OpenBao OIDC with BrowserStack plan API and Expo auth API HTTP 200; OpenBao-backed
  mobile On-demand E2E run `51904339862` passed `mobile ios hello-world` on `iPhone 17 Pro-26`
  (1/1, ~167s) with clean artifacts and no fallback. The pre-fix explicit local web dispatch
  `51905792611` exposed a skipped-`needs` bug in #1100; podverse #1102 added `always()` and
  merged at `2604339`, and post-fix local web run `51907163488` (`ref=develop`,
  `web apps/web/e2e/smoke.spec.ts`) passed 2/2 on local Playwright Chromium with the cloud gate
  skipped and clean artifacts. **Plans 05 and 08b are complete**, and `on-demand-e2e`/`nightly-e2e`
  still have zero environment secrets. The earlier full nightly run `51900976906` was cancelled
  and was not rerun; setup-check, the mobile On-demand E2E run, and the local web run verified the
  paths.

GitHub-hosted Linux runners remain the default for web and API smoke and nightly jobs; no device
cloud is needed for those. Local Maestro remains the developer debugging path. The cloud is for
unattended CI coverage and real-device confidence.

## Vendor comparison

Approximate public list prices checked December 2026; re-check them only if the existing
BrowserStack OSS plan later becomes unavailable. Never treat this table as a purchase decision
or hard-code a stale price into automation.

| Option                              | Approximate cost                                                                                | Maestro fit                                    | Notes                                                                                                                                                                           |
| ----------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GitHub-hosted Ubuntu runner         | Free for public repositories on standard runners                                                | Web/API yes; Android emulator possible; iOS no | Default for web and API smoke and nightly. macOS runner needed for iOS simulator builds/runs.                                                                                   |
| Local operator Mac/simulators       | Existing hardware, $0 marginal                                                                  | Full local fit                                 | Not unattended or reliable for nightly; ties up the operator computer.                                                                                                          |
| BrowserStack App Automate           | **OSS plan already confirmed for Podverse**; otherwise about $175–$199/mo per parallel (annual) | Supports Maestro on real devices               | Use the existing OSS plan. REST API and CI integration avoid dashboard work. Confirm plan limits and set API-key secrets. Needs a reachable backend/tunnel or standalone build. |
| AWS Device Farm                     | About $0.17/device-minute or about $250/mo per slot                                             | No first-class Maestro; custom environment     | Pay-as-you-go is useful at low volume, but integration work is heavier and iOS Maestro is simulator-oriented.                                                                   |
| Maestro Cloud                       | About $250/device/mo                                                                            | Native Maestro                                 | Convenient, but one parallel already costs about $250/mo.                                                                                                                       |
| Sauce Labs                          | About $149–$199/mo per parallel                                                                 | Device cloud; verify current Maestro support   | Enterprise-oriented; not cheaper than BrowserStack at list price.                                                                                                               |
| TestMu AI / LambdaTest / TestingBot | About $29–$199/mo per parallel depending on tier                                                | Verify current Maestro support                 | Lower entry price; smaller device matrix or less familiarity than BrowserStack.                                                                                                 |

The fallback is local or self-hosted Maestro. If the existing OSS plan's credentials or limits
block the spike, pause and keep self-hosted nightly mobile; do not purchase paid capacity
without measured need.

## Active BrowserStack OSS plan

The BrowserStack open-source plan is already confirmed for Podverse. Credentials, plan limits,
the Phase B spike, Phase C adapter, OpenBao-backed live verification, and the post-fix local web
On-demand E2E run (`51907163488`, 2/2) are complete; plans 05 and 08b are complete.

### Credentials and storage

Use only these names in docs, scripts, and workflow references. Never commit values, paste them
into chat or pull requests, echo them in logs, or include them in reports or artifacts.

| Name                            | Purpose and locations                                                                                                                                                                                                                                                             |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BROWSERSTACK_USERNAME`         | BrowserStack account username from the confirmed OSS plan. Stored in OpenBao KV `secret/ci/podverse/providers/browserstack` key `username` (key name verified 2026-12-24); local Hermes env and GitHub environment secrets `nightly-e2e`/`on-demand-e2e` are transition fallback. |
| `BROWSERSTACK_ACCESS_KEY`       | BrowserStack access key from the confirmed OSS plan. Stored in OpenBao KV `secret/ci/podverse/providers/browserstack` key `access_key` (key name verified 2026-12-24); local Hermes env and GitHub environment secrets `nightly-e2e`/`on-demand-e2e` are transition fallback.     |
| `BROWSERSTACK_LOCAL_IDENTIFIER` | Non-secret tunnel identifier used only to match a Local Testing connection to a build; optional for the spike.                                                                                                                                                                    |

The OpenBao path is `secret/ci/podverse/providers/browserstack` (KV v2 API path
`/v1/secret/data/ci/podverse/providers/browserstack`) with logical keys `username` and
`access_key`; both key names were verified present on 2026-12-24. OpenBao is live, available,
and functional, and the credential path was verified end to end through OIDC by setup-check run
`51904268627` and mobile On-demand E2E run `51904339862`; `on-demand-e2e` and `nightly-e2e` have zero
environment secrets. GitHub environment secrets and local Hermes files remain
bootstrap/transition fallback only. Only the provider module owns BrowserStack environment
variable names and credential mapping.

EAS login and app signing stay in EAS for the `internal` profile: the operator signs in to the
Podverse Expo account and uses the existing iOS certificate/provisioning profile and Android
keystore. Do not put those credentials in the repository or the BrowserStack variables.

### Plan limits to confirm

Values below were confirmed from the Podverse BrowserStack account on 2026-12-24. The active
plan is Sponsored / open-source, account organization `Podverse`, role Owner. Both Sponsored
subscriptions expire 27 Apr 2027, and the open-source program advertises lifetime access for
eligible projects, so confirm renewal terms with BrowserStack before relying on them beyond
that date. Re-check these values only if the plan changes or lapses; do not guess a value or
copy a limit from another account.

| Limit or entitlement                              | Verified value                                                                                                                                         | Verification note                                                                                                                                 |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Parallel App Automate sessions                    | `5`                                                                                                                                                    | Account Plan Details: App Automate (Sponsored), 5 parallel tests, expires 27 Apr 2027.                                                            |
| Included device minutes or usage allowance        | Unlimited usage, subject to 5 concurrent sessions per product                                                                                          | BrowserStack open-source program docs and account Plan Details; no minute cap shown. Fair-use terms may still apply; keep runs bounded.           |
| OSS attribution or logo requirements              | BrowserStack logo, link, and acknowledgment in README/docs of repos using BrowserStack; not inside the app UI                                          | Operator accepted this attribution. Exact vendor wording was not confirmed with support; keep acknowledgment visible on repos using BrowserStack. |
| Registered project/org for the OSS plan           | `Podverse` / `podverse`                                                                                                                                | Account Plan Details organization and operator confirmed project name.                                                                            |
| Maestro framework support and version constraints | Supported on App Automate for real Android and iOS. Pin `maestroVersion` `2.12.0` (latest documented); default is `1.39.13`; Rhino removed in `2.6.1`. | BrowserStack Maestro docs; operator confirmed. Do not rely on Rhino in flows run on `2.6.1` or newer.                                             |
| Local Testing tunnel allowance                    | Included with App Automate/Maestro; use one tunnel (`podverse-spike`) and tear down after the spike                                                    | BrowserStack docs and account Plan Details; separate concurrent tunnel limit not published. No separate usage charge expected.                    |
| Automate browser sessions under the same plan     | Included via Automate Desktop & Mobile (Sponsored): `5` parallel tests, expires 27 Apr 2027                                                            | Account Plan Details; separate entitlement pool from App Automate.                                                                                |

### Usage rules and call guards

- **Hybrid CI vs local model:** CI runs mobile E2E on BrowserStack; local developers and coding
  agents default to local simulators/emulators for fast iteration, with local BrowserStack
  available on explicit opt-in against a local ephemeral test stack.
- **Per-run ephemeral CI runner stacks:** mobile and PR cloud jobs start their own disposable
  Postgres, seeded API, test-assets, Metro, and `BrowserStackLocal` tunnel (with a unique
  `localIdentifier`) inside GitHub-hosted `ubuntu-latest` jobs and tear everything down on
  `always()`. Never depend on the operator workstation or alpha/beta/prod.
- **Max 1 active CI cloud run + fail-fast + reserved local slot:** allow at most 1 active CI
  cloud E2E run across `nightly-e2e.yml` and `on-demand-e2e.yml`, checked via the GitHub Actions API
  before starting any stack or BrowserStack call (plus a workflow concurrency guard against
  race triggers). When busy, CI fails fast with zero BrowserStack calls (manual On-demand E2E updates
  its sticky PR comment when a PR number is input; `nightly-e2e.yml` skips as `cloud-busy` in
  the summary). This reserves at least 1 of the 5 App Automate parallels for opt-in local runs;
  local opt-in runs wait/retry politely up to 2–3 minutes if BrowserStack parallels are busy.
- **`internal` EAS dev-client binary lifecycle:** `beta` and `production` store builds stay
  100% manual-only. For Phase C `internal` CI binaries, use a weekly scheduled + manual
  `workflow_dispatch` workflow with `EXPO_TOKEN` loaded from OpenBao
  (`secret/ci/podverse/providers/expo`, logical key `token` mapped to `EXPO_TOKEN`) with four
  hard anti-runaway guards: (1) native fingerprint gate — skip with 0 EAS builds if unchanged;
  (2) pre-build static checks (lint, type-check, mobile unit tests,
  `check-eas-mobile-packages.mjs`); (3) single attempt max (no retries); (4) 7-day per-platform
  cooldown unless the operator passes `force=true` on manual dispatch. Nightly and manual PR
  E2E reuse the cached `internal` binaries via Metro (re-uploading to BrowserStack only when
  its 30-day upload expires) and report native fingerprint mismatches clearly instead of
  silently testing stale native code. `EXPO_TOKEN` storage is deferred until the follow-up
  spike returns go; never paste token values or print them with `bao login` (use `-no-print`).
- Scheduled cloud runs must use the plan 04 mobile change gate: compare against the last commit
  where mobile jobs actually ran, and skip unchanged, docs-only, or web-only nights before any
  BrowserStack API call. Manual dispatch is the explicit override. Scheduled nightly stays on
  `develop` only; manual `workflow_dispatch` may target any ref.
- Mobile smoke joins the deploy gate only after at least one week of stable cloud mobile smoke
  runs; keep the current Linux gate (unit/API/web/management-web) unchanged until then. A cloud
  outage must produce an infra handoff, not a false product bug.
- PR/on-demand cloud runs are manual `workflow_dispatch` only from the default branch by repo
  `admin`, `maintain`, or `write` users: supply a PR number/ref and narrow selector/plan; no
  `/e2e` PR-comment trigger or `issue_comment` event. Same-repo refs only, checked server-side
  before checkout/secrets; unauthorized, fork, unchanged, docs-only, or empty selections make
  zero provider calls. Update one sticky PR report only when a PR number input is supplied;
  otherwise write the job summary/artifacts. Keep the `on-demand-e2e` environment restricted to
  `develop` and transition/fallback only.
- Confirm the gate, credentials, selector caps, and required operator approval before uploading
  an app, starting a tunnel, or calling any BrowserStack endpoint.
- Always tear down Local Testing tunnels after a run. Upload only fixture data; redact logs and
  artifacts according to [TEST-REPORTING.md](TEST-REPORTING.md). Retention: nightly reports/logs
  30 days; smoke, PR, and cloud demo artifacts 14 days.
- For local operator/agent runs, use a short-lived `bao login -no-print` token and load
  credentials through the OpenBao loader/wrapper; never display or paste token values. Never
  pipe Podverse `./scripts/nix/with-env` output into JSON parsers (the devshell banner precedes
  stdout); use an active devshell or add/consume the quiet wrapper mode.
- Before marking this plan complete, confirm OpenBao is live, available, and functional,
  populate `secret/ci/podverse/providers/browserstack`, and verify a real/staging cloud run
  loads credentials through OpenBao OIDC with clean logs/artifacts. (Met — runs `51904268627`
  and `51904339862`.) GitHub environment secrets and local Hermes files are transition-only
  fallback.
- A BrowserStack outage or API failure is an infrastructure handoff, not a product bug.

### Fallback

If the existing plan's credentials or limits block the spike, keep local or self-hosted Maestro,
pause BrowserStack automation, and report the blocker. Do not re-apply, start a trial, or
purchase a paid plan. This operational fallback does not waive the OpenBao completion gate:
the plan remains incomplete until OpenBao is live, available, and functional and the credential
path is verified.

## Provider-neutral interface (Phase C contract)

Phase C adds these files in Podverse; this document defines the boundary they must keep:

- `scripts/ci/device-cloud.mjs` — provider-neutral CLI and orchestration.
- `scripts/ci/device-cloud-manifest.json` — single source of truth for suites, platforms,
  devices/browsers, spec/flow references, provider capabilities, and selection caps. Plan 08a
  references the target IDs from this manifest instead of duplicating vendor details.
- `scripts/ci/providers/browserstack.mjs` — the first provider adapter for App Automate
  (mobile) and Automate (optional web).
- Colocated unit tests using fixture JSON only; no network calls.

### CLI contract

The provider-neutral CLI should expose these operations and accept JSON for automation:

| Command     | Inputs                                                                      | Output and behavior                                                                                                                                              |
| ----------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `plan`      | Suite, platform, selector(s), optional target ID                            | Validates manifest capabilities and selection caps and prints the planned runs/call count. Makes no network call. Fail closed on unknown or over-cap selections. |
| `run`       | A plan or equivalent suite/selector/target arguments, plus output directory | Checks gates and credentials, invokes the selected provider, and writes the normalized result and downloaded artifacts.                                          |
| `cancel`    | Provider-neutral run ID                                                     | Asks the selected provider to stop the build/session.                                                                                                            |
| `fetch`     | Provider-neutral run ID and output directory                                | Downloads screenshots, video, and logs by API without dashboard interaction.                                                                                     |
| `normalize` | Raw provider response fixture and context                                   | Converts provider output into the shared report contract; used by fixture tests and by `run`.                                                                    |

Normalized results use the shared report contract in [TEST-REPORTING.md](TEST-REPORTING.md):
suite, platform, selector, status, counts, duration, provider-neutral run reference, failure
fragments/fingerprints where available, and local artifact paths. Provider-specific response
shapes, status names, and artifact URLs stay inside the provider module.

### Provider contract and path rules

Phase C provider execution must use the OpenBao-loaded credential path for completion; GitHub
environment secrets are transition-only fallback. The provider module exports a common adapter
shape. Names may follow repository style, but the responsibility split is fixed:

- **Capabilities and credentials:** capabilities declare mobile App Automate and optional web
  Automate support; the provider declares its own credential environment names and maps logical
  keys (`username`, `access_key`) for optional secret loading.
- **Run lifecycle:** validate target/device references, start/upload build inputs, start a run,
  poll status, cancel, and fetch artifacts.
- **Result conversion:** normalize provider statuses and test results, classify provider/infra
  failures separately from test failures, and return artifact file paths.
- **Core isolation:** `device-cloud.mjs`, report conversion, manifest policy, and workflows
  must not import vendor URLs, env names, or response fields. Only
  `scripts/ci/providers/browserstack.mjs` knows BrowserStack details.
- **Additive vendors:** a future provider adds `scripts/ci/providers/<vendor>.mjs`, fixture
  tests, a manifest capability/target entry, and (optionally) the OpenBao path
  `secret/ci/podverse/providers/<provider>`; policy, gates, and workflow structure do not
  change.
- **Shared flows, no fork:** cloud automation runs the existing Maestro YAML under
  `apps/mobile/e2e/` and existing Playwright specs. Do not fork the mobile suite. Any small
  shared flow/config change proven necessary by the spike is made once in the suite.
- **Web capability:** the manifest and adapter expose optional `web`/browser targets for plans
  08a/08b's cloud web selector. Local Playwright on the runner remains the default fast web
  path; cloud browser sessions require an explicit cloud selector.

### Phase C implementation (2026-12-26)

Podverse PR #1085 (issue #1082) implements the provider-neutral contract:

- `scripts/ci/device-cloud-manifest.json` defines provider credential/capability metadata
  (`browserstack` plus the `expo` EAS token provider path), standard devices
  (`ios-standard` = `iPhone 17 Pro-26`, `android-standard` = `Google Pixel 10 Pro-16.0`),
  `chromium-desktop` browser capability, mobile flow exclusions/app defaults, and caps aligned
  with `scripts/testing/e2e-manifest.json`.
- `scripts/ci/device-cloud.mjs` exposes `plan`, `run`, `cancel`, `fetch`, `normalize`, and
  `check-busy`. `run` prepares a cloud copy of `apps/mobile/e2e/` with the tunnel host rewritten
  into `shared/connect-dev-client-launcher.yaml`, starts the provider tunnel, uploads app/suite,
  polls/cancels, downloads provider artifacts, and writes `device-cloud-result.json`, a
  minimal HTML summary, `reports/mobile/failures.json` (the existing `mobile-failures`
  normalizer adapter), and `manifest.json`. Core orchestration never knows BrowserStack
  credential names or payload fields.
- `scripts/ci/providers/browserstack.mjs` is the only BrowserStack-aware module: API
  uploads/builds/session normalization, status mapping, artifact downloads, Local tunnel
  startup/teardown, and sanitized errors without response bodies.
- `scripts/ci/run-nightly-mobile-cloud.sh` starts the disposable API/test-assets/Metro stack,
  reuses the cached BrowserStack app upload for the current native fingerprint or downloads
  the matching finished EAS `internal` artifact, runs `device-cloud.mjs` through the shared
  OpenBao provider wrapper, writes the app-upload cache, and always tears down services plus a
  fallback report fragment.
- `.github/workflows/nightly-e2e.yml` adds `mobile-cloud` matrix jobs on `ubuntu-latest` when
  `vars.PODVERSE_MOBILE_E2E_CLOUD_ENABLED == 'true'`: OpenBao OIDC (`vars.OPENBAO_ADDR`,
  `vars.OPENBAO_ROLE`) or transition-only environment secrets, preflight max-one-active CI
  cloud run check across `nightly-e2e.yml`/`on-demand-e2e.yml`, shared cloud job concurrency,
  `EXPO_NO_METRO_LAZY=1`, `TIMEOUT_SLOWEST=120000`, 30-day artifacts, and the existing report
  contract. The self-hosted `mobile` job remains the fallback when cloud mode is disabled.
- `.github/workflows/mobile-internal-build.yml` is the weekly/manual internal EAS dev-client
  workflow with `EXPO_TOKEN` from OpenBao `secret/ci/podverse/providers/expo` key `token`,
  static checks, native fingerprint matching, single-attempt concurrency, and a 7-day
  per-platform cooldown unless `force=true`. Guard/cache logic is in
  `scripts/ci/mobile-internal-build.mjs`.
- Fixture tests in `scripts/ci/device-cloud.test.mjs` and
  `scripts/ci/providers/browserstack.test.mjs` cover manifest/capability validation, planning,
  busy gating, provider parsing/error privacy, tunnel args, artifact/report conversion,
  fingerprint/cooldown guards, and upload-cache expiry.

Local debugging note: local simulators/emulators remain the default fast path for developers
and coding agents. Local BrowserStack runs are explicit opt-in against a local ephemeral test
stack through the same adapter; never use alpha/beta/production as a test dependency. Live
OpenBao/BrowserStack/EAS verification passed via setup-check run `51904268627` and OpenBao-backed
mobile On-demand E2E run `51904339862` (clean logs/artifacts, no fallback). Explicit local web dispatch
`51905792611` exposed a skipped-`needs` bug fixed by podverse #1102 (merged `2604339`); post-fix
run `51907163488` passed 2/2 on local Playwright Chromium with the cloud gate skipped and clean
artifacts. The full nightly run `51900976906` was cancelled and not rerun.

OpenBao/wiring operational notes (see [OPENBAO-CI-SECRETS.md](OPENBAO-CI-SECRETS.md)):

- The `podverse-ci-nightly` OIDC role is bound to `refs/heads/develop`; live OIDC verification
  must run there after the workflow lands. Its `workflow_ref` bound-claims list currently needs
  both `podverse/podverse/.github/workflows/nightly-e2e.yml@refs/heads/develop` and
  `podverse/podverse/.github/workflows/mobile-internal-build.yml@refs/heads/develop`, with exact
  policy reads for the `browserstack` and `expo` provider paths (plus `nightly/*`). Write a
  role's map/list fields as a JSON stdin document (`bao write auth/jwt/role/<name> -`) because
  `key=value` sends `bound_claims` as a string and OpenBao rejects it.
- `PODVERSE_MOBILE_E2E_CLOUD_ENABLED=true`, `OPENBAO_ADDR`, and `OPENBAO_ROLE` are repository
  variables. Store the Expo token at `secret/ci/podverse/providers/expo` key `token`
  (`EXPO_TOKEN` in the workflow) via silent stdin (`bao kv put ... token=-`); local token mode
  can verify it with the loader, while CI uses OIDC. The package wrapper requires
  `--manifest`/`--provider`; the lower-level loader accepts `--path`/`--map`.
- The internal build gate distinguishes `fingerprint-match` (the newest finished internal build
  already matches), `cooldown-active` (no matching build and a build finished within 7 days),
  and `needs-build`/`force-cooldown-bypass`. A `cooldown-active` skip means nightly cloud will
  fail its exact-fingerprint app check and refuse to test stale native code; use manual
  `force=true` to bypass only the cooldown when new matching binaries are needed.
- OpenBao wrapper status lines report provider path and auth mode only (never values), so
  workflow logs can show whether OIDC or the transition fallback was used.
- BrowserStack Maestro request limits observed in live nightly runs: the test-suite upload
  returns HTTP 422 when the zip includes markdown docs, `shared/timeouts.env`, or unselected
  flows, so pack only selected root flow YAML, `shared/*.yaml`, and `scripts/*.js`; and the
  build request rejects `[execute]` payloads of 1000 characters or more with
  `[BROWSERSTACK_INVALID_SYNTAX]`. Omit `execute` when the packed suite already contains
  exactly the selected flows (BrowserStack runs all root flows), and keep explicit `execute`
  for short/capped subsets. Provider errors surface only the sanitized BrowserStack message
  and `[BROWSERSTACK_*]` code, with credentials redacted and response bodies never logged.

## Phase B spike runbook (ran 2026-12-24, no-go)

**Operator gate — cleared 2026-12-24 for the bounded Phase B spike.** This runbook covers one
smoke flow only: `hello-world`. The operator confirmed all of the following; keep the scope
limits below unless the operator approves a new gate.

1. `BROWSERSTACK_USERNAME` and `BROWSERSTACK_ACCESS_KEY` are in OpenBao at
   `secret/ci/podverse/providers/browserstack` (key names `username` and `access_key` verified;
   never print values). Credentials were validated with a read-only `devices.json` request.
   Never paste values into chat, a PR, commit, or shell output.
2. Every row in [Plan limits to confirm](#plan-limits-to-confirm) is confirmed.
3. Confirmed target device IDs: iOS `iPhone 17 Pro-26`, Android `Google Pixel 10 Pro-16.0`.
4. Operator is signed in to EAS as `podverse` (Owner) and approved using EAS-managed `.next`
   `internal`-profile signing credentials for manual dev-client builds. Keep the app identity on
   `Podverse Next` (`.next`); production convergence gate `4.25` is separate. Stay on the
   `Podverse Next` app identity until production convergence gate `4.25` is explicitly approved.
   Reuse an existing finished `internal` build for the current commit when available. Never run
   automatic EAS builds, never create new signing credentials (superseded 2026-12-25 for `.next`
   internal iOS: the operator approved EAS-managed internal-distribution provisioning profiles
   for `PodverseNext` and `ImageNotification`, reusing the existing distribution certificate;
   stop before creating a new certificate unless separately approved). The operator also
   approved registering **one** real device UDID in the Podverse LLC Apple team (2026-12-25;
   required by EAS for ad-hoc profiles). Register the UDID only, do not install this EAS build on
   that device, do not register additional devices without approval, and note BrowserStack
   re-signs the uploaded `.ipa` for its own devices (no BrowserStack UDID registration needed;
   re-signing drops certain entitlements such as push/App Groups/Apple Pay). Do not publish to
   beta or any store track.
5. Operator approved the time-boxed live calls: one flow (`hello-world`), one device per
   platform, one tunnel (`podverse-spike`), one parallel/session at a time, artifact download
   by API, and cancellation of a stuck build.

Phase B used temporary local Hermes credentials or OpenBao-loaded credentials for the spike.
OpenBao is live, available, and functional; the BrowserStack credential path was verified
through OpenBao in a real/staging cloud run (setup-check run `51904268627` and mobile On-demand E2E run
`51904339862`). Local OpenBao use must be a short-lived `bao login -no-print` token (never
print/paste token values; revoke/delete any token that was displayed and re-login before live
calls); load credentials only into the provider/tunnel command through the OpenBao loader/wrapper.
Never pipe `./scripts/nix/with-env` banner output into `jq`/JSON parsing. Scope and time-box:
one flow (`hello-world`) on one device per platform, one tunnel, one parallel. Do not run the
full mobile suite or add paid capacity during the spike.
Record wall clock, failure clarity, flake rate, whether local API/fixtures/test-assets behave the
same on real devices, whether a simple web spec can use the same tunnel/provider, and a
go/no-go decision in this document. If the dev-client/tunnel path fails for this core flow or
needs a large rewrite, stop and report the blocker; keep self-hosted Maestro.

### Approved follow-up scope (2026-12-25)

- Reuse APK #30 (`bs://75bad6d595b5e46ae2055455c640acbf9e53f0e6`; EAS build
  `ec4d29c9-723b-4afe-b75d-15d58258efaa`) for one bounded Android `tab-more` diagnosis on
  `Google Pixel 10 Pro-16.0`: one flow, one `BrowserStackLocal` tunnel, one parallel, artifact
  download by API, cancel on failure. No EAS build cost.
- If Android passes, spend at most one EAS-managed `.next` `internal` iOS build and one
  `hello-world` run on `iPhone 17 Pro-26` under the same limits. The operator approved
  EAS-managed `.next` internal iOS provisioning profiles for `PodverseNext` and
  `ImageNotification` on 2026-12-25 (reuse the existing distribution certificate; stop before a
  new certificate if not explicitly covered) and approved registering **one** real device UDID
  in the Podverse LLC Apple team so EAS can create the ad-hoc profile. Register the UDID only;
  do not install the EAS build on that device; BrowserStack re-signs the uploaded `.ipa` for its
  own devices (no BrowserStack UDID needed). `beta`/`production` stay manual-only; no full
  suite or paid capacity.
- Before Phase C adapter work, fix/verify BrowserStack artifact endpoint paths for
  `commands_log`/`crash_logs` (404) and `network_log` (400).

### Follow-up result (2026-12-25)

- **Android passed:** BrowserStack build `3bf2a1c658255ab5a4b2e1ef2df470e1c5ee0e1f` (session
  `a53f57c4c00921b755ecf89275cd9c317c23950e`, `hello-world`, `Google Pixel 10 Pro-16.0`,
  APK #30 app reference) with the tunnel, Metro, mobile E2E API (:4230), and test-assets (:2111)
  running; test duration 49s, session 103s, build 121s. The flow reached `hello-world-screen`.
- **Root cause of the `tab-more` no-go:** the app makes a startup `GET /config` request. A
  UI-only cloud run without the API left `EXPO_PUBLIC_MOBILE_API_BASE_URL_ANDROID` at `10.0.2.2`,
  the request failed/canceled, and `console.error('API request error: ...')` triggered the React
  Native dev LogBox error toast at the bottom of the screen over the tab bar. The first
  `tapOn tab-more` hit/dismissed the LogBox toast instead of the tab (a diagnostic build with a
  normal Browse button tap navigated correctly while the toast was present; no tab `onPress`
  fired). This was a harness/runbook gap, not a product navigation bug.
- **Runbook correction:** start the mobile E2E API and test-assets before launching Metro and
  set `EXPO_PUBLIC_MOBILE_API_BASE_URL_IOS` and `..._ANDROID` to
  `http://bs-local.com:4230/api/v2` (through the same `podverse-spike` tunnel). Do not assume
  `hello-world` is UI-only enough to skip the API/config endpoint.
- **iOS:** build #42 completed (`podverse-next-5.6.0-42-internal-ios.ipa`, commit `488ef4e51`,
  EAS `internal`, `.next`, existing distribution certificate reused, one registered device,
  internal profiles for `PodverseNext`/`ImageNotification` created). The operator did not use
  the local install QR; the `.ipa` was uploaded to BrowserStack (`bs://11779f5ef46dfbe22c599059bb262a305ea175e4`)
  and installed/launched on `iPhone 17 Pro-26`. BrowserStack runs uncovered two shared flow gaps
  and one native blocker:
  1. Fresh-install iOS Dev Launcher onboarding shows “Finding Dev Servers” → Next → Done before
     the server list; add optional onboarding handling to the shared launcher flow.
  2. After entering URL manually on `iPhone 17 Pro-26` (402×874 points), the URL field center is
     at `50%,42%` (not `50%,34%`); Connect enables and taps after that correction.
  3. **First iOS blocker — HTTP ATS:** with Connect working, CFNetwork rejected the bundle URL
     `http://bs-local.com:8081` with `NSURLErrorDomain -1022` because `app.config.ts` only had
     `NSAllowsLocalNetworking: true`; cleartext `http://bs-local.com:8081` was not allowed.
     BrowserStack re-signs the app, so its UDID is not needed; re-signing drops certain
     entitlements (push/App Groups/Associated Domains/Keychain groups/Apple Pay) to note for
     later tests. **Operator approved option 1 on 2026-12-25:** add a `bs-local.com` ATS
     exception gated to `EAS_BUILD_PROFILE=internal` in `app.config.ts` (beta/production
     unchanged), plus the shared onboarding and URL-field fixes. Merged in Podverse PR #1077;
     the operator-triggered internal build #43 completed as
     `podverse-next-5.6.0-43-internal-ios.ipa` (EAS build
     `8da8ced5-9bda-4aef-a59e-92d1736f0226`) with the exception present in the IPA.
  4. **Second iOS blocker — WebSocket/HMR reload loop and cold-bundle timeout:** BrowserStack
     with build #43 fetched the manifest and bundle, but the app stayed on `Downloading X%...`
     and repeatedly fetched the ~24 MB bundle. Root cause: the internal debug dev client opens
     WebSockets to `ws://bs-local.com:8081/hot` (HMR) and
     `ws://bs-local.com:8081/inspector/network` (network inspector); ATS blocks cleartext
     `ws://` with -1022 (and the tunnel PAC proxy does not proxy those sockets). `HMRClient`
     records the HMR connection error; a later Expo Router lazy-chunk load calls
     `HMRClient.registerBundle`, which calls
     `DevSettings.reload('Bundle Splitting – Metro disconnected')` and loops. The cold bundle
     download (~24 MB) over BrowserStack Local also takes ~14–45s, longer than the 20s
     `TIMEOUT_SLOWEST` default.
  5. **Workaround (validated, no new EAS build):** start Metro with `EXPO_NO_METRO_LAZY=1`
     (full initial bundle, 3992 modules / 26,043,503 bytes, so no lazy `registerBundle` call)
     and set BrowserStack Maestro `setEnvVariables.TIMEOUT_SLOWEST` to `120000`. Build #43
     then passed BrowserStack build `9b41cc8fe1afd6e15df04ba394879dde278ac8d9`, session
     `a48b597e7ca18fab2d4ad02bd1d3c3033b22e254`, test
     `a48b597e7ca18fab2d4ad02bd1d3c3033b22e254bc8ce2dc` on `iPhone 17 Pro-26` (session reports
     iPhone 17 Pro / iOS 26.6): `hello-world` passed in 86.2s test / 121s session / 138s
     build, reaching `home-screen` and the full More → E2E → Smoke screen. The screenshot
     shows `Hello World Testing 123`, API base URL `http://bs-local.com:4230/api/v2`, and
     `API health: ok`; the device log has one bundle GET (26,044,398 bytes) and no reload loop.
     The remaining 18 ATS `ws://` failures from the debug inspector/HMR are non-blocking noise.
     **Phase B returns go; Phase C/08b are unblocked.**
- **Artifact endpoint corrections:** session JSON `commands_log` is `/commandslogs` (not
  `commandlogs`); `maestro_commands` is `/commandlogs`; `network_log` 400 is
  `BROWSERSTACK_NETWORK_LOGS_NOT_CAPTURED` (app not configured), not a bad path; request
  `crash_logs` only when `crash_logs_count > 0` and a metadata URL is present.

### 1. Build candidate binaries

Use the existing EAS `internal` profile: it is a development-client, internal-distribution build
for real devices (Android APK, iOS device build). `eas.json` has no dedicated standalone E2E
profile; do not invent one or use store profiles as test binaries. For this dev-client path,
`EXPO_PUBLIC_MOBILE_E2E=1` is supplied at JS-bundle time by `npm run mobile:dev:e2e` when Metro
serves the bundle. A standalone E2E build would need that flag baked in at build time; revisit
that only if the dev-client/tunnel path fails and a small shared change is proven necessary.

EAS builds are operator-triggered only. Never add a workflow or other automatic trigger that runs
`eas build` for this spike or Phase C. Keep the app identity on `Podverse Next` (`.next`);
production convergence gate `4.25` is separate and not part of this runbook. The only approved
signing-credential changes for this follow-up are EAS-managed `.next` internal iOS provisioning
profiles (2026-12-25; reuse the existing distribution certificate, no new certificate unless
separately approved, no store credentials) plus registering **one** real device UDID in the
Podverse LLC Apple team so EAS can create the ad-hoc profile. Register the UDID only; do not
install the EAS build on that device. Before building, check for an existing
finished `internal` build for the current commit and reuse/download it when present. EAS build
numbers auto-increment remotely, so never rebuild a version that has already been built; build
only the missing platform, one manual build per platform, and record its build ID and commit in
the spike record.

From the Podverse worktree root, sign in if needed, check existing builds, and build/download
the missing platform (build commands are interactive and use existing EAS credentials; outputs
land in `.artifacts/mobile-builds/`):

```bash
make mobile_eas_login
bash scripts/mobile/eas-store.sh list --platform ios --profile internal
# Reuse if a matching finished internal build exists; otherwise build only the missing platform:
bash scripts/mobile/eas-store.sh download --platform ios --profile internal
bash scripts/mobile/eas-store.sh build --platform ios --profile internal
bash scripts/mobile/eas-store.sh list --platform android --profile internal
bash scripts/mobile/eas-store.sh download --platform android --profile internal
bash scripts/mobile/eas-store.sh build --platform android --profile internal
```

Confirm the build profile uses EAS environment `development` and that any required non-secret
`EXPO_PUBLIC_*` values exist in that EAS environment. Never add signing files or keys to the
repository.

### 2. Establish Metro reachability through a tunnel

`hello-world` still calls `GET /config` at startup. Run the mobile E2E API (:4230) and
test-assets (:2111) alongside Metro, and point both mobile API base URLs at the tunnel host so
the app does not fail config and show the dev LogBox toast over the tab bar. Start Metro with
`EXPO_NO_METRO_LAZY=1` for cloud runs: ATS blocks the debug dev client's cleartext WebSockets
(`ws://bs-local.com:8081`), and lazy chunk registration would otherwise call
`DevSettings.reload('Bundle Splitting – Metro disconnected')` in a loop. Start the services and
E2E Metro server on the host and leave them running:

```bash
npm run mobile:e2e:api:bg
npm run mobile:e2e:test-assets:bg
EXPO_NO_METRO_LAZY=1 \
EXPO_PUBLIC_MOBILE_API_BASE_URL_IOS=http://bs-local.com:4230/api/v2 \
EXPO_PUBLIC_MOBILE_API_BASE_URL_ANDROID=http://bs-local.com:4230/api/v2 \
npm run mobile:dev:e2e
```

Check `curl http://localhost:4230/api/v2/health` returns OK before starting the BrowserStack
build. The same `podverse-spike` tunnel exposes Metro (:8081), the API (:4230), and test-assets
(:2111) to the device.

Download the BrowserStack Local binary from BrowserStack's official releases, keep it out of the
repository, and start one tunnel with the tunnel identifier used by the build request:

```bash
./BrowserStackLocal --key "$BROWSERSTACK_ACCESS_KEY" --local-identifier podverse-spike
```

Do not echo the key or run this with logging that prints it. On a BrowserStack device,
`localhost` and `127.0.0.1` resolve to the device itself. Use `bs-local.com` with the same port
to reach the host through the tunnel (`http://bs-local.com:8081` for Metro,
`http://bs-local.com:4230/api/v2` for the API, `http://bs-local.com:2111` for test-assets). The
existing `apps/mobile/e2e/shared/connect-dev-client-launcher.yaml` hardcodes `localhost:8081`
for iOS and `10.0.2.2:8081` for Android, so the spike needs the smallest spike-only change to
point the dev-client connection at `http://bs-local.com:8081` (for example via a temporary
env-driven Metro URL in that shared flow; keep the change local and uncommitted until the spike
proves it is a small shared change worth keeping). Check that the app permits cleartext traffic
to `bs-local.com`; Android's base network config allows cleartext, while iOS transport security
must be verified on the real build. If this needs a broad native change, stop and report it.

Those local values must not use `localhost` or `10.0.2.2` on cloud devices. If the API is not
reachable, the startup `/config` failure logs an error and the dev LogBox toast covers the
bottom tab bar; a tab tap can dismiss the toast instead of navigating. Run the API/test-assets
stack and confirm `/config` succeeds rather than dismissing the toast as a flow workaround.

### 3. Prepare and upload the single-flow test suite

BrowserStack expects a zip with one parent folder; flow paths in `execute` are relative to that
parent folder. From the Podverse worktree root:

```bash
mkdir -p .artifacts/spike/maestro-suite
cp apps/mobile/e2e/hello-world.yaml .artifacts/spike/maestro-suite/
cp -R apps/mobile/e2e/shared .artifacts/spike/maestro-suite/shared
cd .artifacts/spike
zip -r maestro-suite.zip maestro-suite
cd ../..
```

Upload the app binaries and suite with API credentials from the environment. Save only the
returned `bs://...` references; do not print credentials.

```bash
curl -sS -u "$BROWSERSTACK_USERNAME:$BROWSERSTACK_ACCESS_KEY" \
  -X POST "https://api-cloud.browserstack.com/app-automate/maestro/v2/app" \
  -F "file=@.artifacts/mobile-builds/<internal-ios-build>.ipa"

curl -sS -u "$BROWSERSTACK_USERNAME:$BROWSERSTACK_ACCESS_KEY" \
  -X POST "https://api-cloud.browserstack.com/app-automate/maestro/v2/app" \
  -F "file=@.artifacts/mobile-builds/<internal-android-build>.apk"

curl -sS -u "$BROWSERSTACK_USERNAME:$BROWSERSTACK_ACCESS_KEY" \
  -X POST "https://api-cloud.browserstack.com/app-automate/maestro/v2/test-suite" \
  -F "file=@.artifacts/spike/maestro-suite.zip"
```

### 4. Start the smoke build and collect artifacts by API

Start one build per platform with the saved app and suite references. Set the timeout
variables from `apps/mobile/e2e/shared/timeouts.env` through `setEnvVariables`; the flows
reference `${TIMEOUT_*}`. Raise `TIMEOUT_SLOWEST` to at least `120000` for iOS cloud runs:
the cold ~26 MB dev-client bundle download through the tunnel takes tens of seconds, longer
than the local 20s default. Use the confirmed device ID and `local: "true"` with the matching
`localIdentifier`.

```bash
curl -sS -u "$BROWSERSTACK_USERNAME:$BROWSERSTACK_ACCESS_KEY" \
  -X POST "https://api-cloud.browserstack.com/app-automate/maestro/v2/ios/build" \
  -H "Content-Type: application/json" \
  -d '{
    "app": "<IOS_APP_URL>",
    "testSuite": "<TEST_SUITE_URL>",
    "devices": ["iPhone 17 Pro-26"],
    "local": "true",
    "localIdentifier": "podverse-spike",
    "project": "podverse-device-cloud-spike",
    "execute": ["hello-world.yaml"],
    "networkLogs": true,
    "deviceLogs": true,
    "setEnvVariables": {
      "TIMEOUT_FASTEST": "2000",
      "TIMEOUT_FASTER": "3000",
      "TIMEOUT_FAST": "5000",
      "TIMEOUT_SLOW": "8000",
      "TIMEOUT_SLOWER": "12000",
      "TIMEOUT_SLOWEST": "120000"
    }
  }'
```

Repeat against
`https://api-cloud.browserstack.com/app-automate/maestro/v2/android/build` with
`<ANDROID_APP_URL>` and `Google Pixel 10 Pro-16.0`. Each response returns a `build_id`.

Poll the build without opening the dashboard:

```bash
curl -sS -u "$BROWSERSTACK_USERNAME:$BROWSERSTACK_ACCESS_KEY" \
  "https://api-cloud.browserstack.com/app-automate/maestro/v2/builds/$BUILD_ID"
```

Fetch session details and media/log URLs from
`/app-automate/maestro/v2/builds/$BUILD_ID/sessions/$SESSION_ID` (video, test cases, and test
IDs), then download artifacts under `.artifacts/device-cloud-spike/` (gitignored). Prefer the
URLs returned in the session/test JSON rather than constructing paths: `device_log` ends in
`/devicelogs`, `maestro_log` in `/maestrologs`, `maestro_commands` in `/commandlogs`,
`commands_log` in `/commandslogs`, and `screenshots` in `/maestroScreenshot`. Only request
`crash_logs` when `crash_logs_count > 0` and a metadata URL is present. `network_log`
(`/networklogs`) can return 400 `BROWSERSTACK_NETWORK_LOGS_NOT_CAPTURED` when the app is not
configured for network logs; treat that as unavailable and do not block UI-only flows on it.
Cancel a stuck build with `POST` to `/app-automate/maestro/builds/$BUILD_ID/stop`. Stop the
Local Testing tunnel when done.

### 5. Spike record to fill

| Field                                     | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Date and Podverse commit                  | `2026-12-24` initial + `2026-12-25` follow-up (go). Android from `1e20b451c`; iOS build #43 from `origin/develop` after PR #1077 (`9e8a9b60d`); iOS build #42 was `488ef4e51`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| App build references (iOS/Android)        | Android: EAS build `ec4d29c9-723b-4afe-b75d-15d58258efaa` (number 30) -> BrowserStack `bs://75bad6d595b5e46ae2055455c640acbf9e53f0e6`. iOS: EAS build `8da8ced5-9bda-4aef-a59e-92d1736f0226` (number 43) -> BrowserStack `bs://c9e95c90453b7eac464827965ce24806d5a0eeef`. Test suite `bs://e51126532fe57be15260a888d94d1e5f28935407` (`hello-world.yaml`); iOS runs used `maestroVersion` `2.12.0`, `localIdentifier` `podverse-spike`.                                                                                                                                                                                                                                                                                                                                                                                             |
| Device IDs and OS versions                | `Google Pixel 10 Pro-16.0` (Android); `iPhone 17 Pro-26` (iOS session reports iPhone 17 Pro / iOS 26.6).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Wall clock per platform                   | Android: 49s test / 103s session / 121s build on the pass. iOS: 86.2s test / 121s session / 138s build on the pass. iOS cold ~26 MB bundle download took tens of seconds through the tunnel; earlier iOS attempts failed after a 255s test (reload loop / 20s timeout).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Result and flake attempts                 | **Go.** Android: initial 0/3 (LogBox/tab) then 1/1 pass. iOS: HTTP-ATS blocker, then WS/HMR reload-loop/timeout blockers, then 1/1 pass after the no-lazy Metro + 120s timeout workaround. Both full `hello-world` flows reached `home-screen` and the Smoke screen.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Failure clarity (if any)                  | Root causes clear, no product bug: Android missing API/test-assets produced a LogBox toast over the tab bar; iOS first lacked the cleartext HTTP ATS exception for `bs-local.com`, then `ws://bs-local.com:8081` HMR/inspector WebSockets failed and lazy chunk registration called `DevSettings.reload`; cold bundle download exceeded `TIMEOUT_SLOWEST=20000`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| API/fixtures/test-assets behavior check   | Passed on both: API (:4230) and test-assets (:2111) reachable via `http://bs-local.com:...`; iOS device log shows `:4230` traffic and screenshot shows `API base URL: http://bs-local.com:4230/api/v2` and `API health: ok`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Simple web spec tunnel check              | `not run` (mobile Phase B spike only); revisit with Phase C/browser adapter.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Artifact download check (no dashboard)    | Passed for Android and iOS using session JSON URLs: `commandlogs` (commands), `devicelogs`, `maestrologs`, `maestroScreenshot`, video. `commandslog` 404 and `network_log` 400 `BROWSERSTACK_NETWORK_LOGS_NOT_CAPTURED` were metadata-path expectations; `crash_logs_count` was 0.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Go/no-go decision and flow changes needed | **Go (2026-12-25)**: Phase B follow-up passed Android + iOS; Phase C/08b proceeded after plan 04 merged. Runbook changes: start mobile E2E API + test-assets, use `bs-local.com` URLs, run Metro with `EXPO_NO_METRO_LAZY=1`, set Maestro `TIMEOUT_SLOWEST` >= `120000`; ATS `bs-local.com` exception stays internal-only. Operator gates cleared and live verification passed: setup-check `51904268627` (OpenBao OIDC loaded BrowserStack/Expo, provider APIs HTTP 200), mobile On-demand E2E `51904339862` (`hello-world`, `iPhone 17 Pro-26`, 1/1, ~167s, clean artifacts), and post-fix local web run `51907163488` (`web apps/web/e2e/smoke.spec.ts`, 2/2 local Playwright, cloud gate skipped, clean artifacts after #1102 merged `2604339`). Plans 05 and 08b are complete; plan draft PRs #89/#94 stay draft and unmerged. |
