# Org CI testing, deploy smoke gate, nightly E2E, and failure triage

Status (2026-12-26): plans 01, 02 (org-shared #95), 03 (podverse #1046), 04 (podverse #1043),
05 (podverse #1085/#1090/#1097, live-verified), 06 (org-shared #130, podverse-bots #8), 08a
(org-shared #96, podverse #1031), and the OpenBao platform/browserstack plan sets are complete
and archived under [`completed/org-ci-testing/`](../../completed/org-ci-testing/) and
`.llm/plans/completed/`. Plan 08b (podverse #1096) is implemented and live-verified for
plan/no-test/rejection/busy and OpenBao-backed mobile paths; it stays active only for the
explicit local web dispatch fix in podverse #1102 (under #1099). Plan 07 stays active for the
remaining rollout docs/guidance and while 08b remains open. Live evidence: setup-check
`51904268627` (OpenBao OIDC loaded BrowserStack 2 keys + Expo 1 key; BrowserStack plan and Expo
auth APIs HTTP 200) and OpenBao-backed mobile PR E2E `51904339862` (`mobile ios hello-world`,
`iPhone 17 Pro-26`, 1/1, ~167s, clean artifacts, no fallback; `pr-e2e`/`nightly-e2e` zero
secrets). Parallel lanes and file ownership are in
[00-EXECUTION-ORDER.md](00-EXECUTION-ORDER.md).

## Request ledger

| Row | Request                                                                                                                                                                                                                                              |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Add tests to CI instead of deferring every test run to the operator.                                                                                                                                                                                 |
| R2  | Keep CI affordable for an open-source company with a small budget.                                                                                                                                                                                   |
| R3  | Define a relatively quick smoke tier that must pass and can block a deploy.                                                                                                                                                                          |
| R4  | Run the long web, API, iOS, and Android E2E suites automatically once per day at 4am U.S. Central on the current branch state, without blocking deploys.                                                                                             |
| R5  | Compare BrowserStack and other device-testing options for the best rate and compatibility.                                                                                                                                                           |
| R6  | Drive as much as possible with API keys and agents so the operator does not manually review dashboards or type inputs on vendor websites.                                                                                                            |
| R7  | Share reports in a durable, useful place (Hermes, GitHub, or another choice).                                                                                                                                                                        |
| R8  | Add a bot like Alpha Triage that sweeps test failures, checks for existing open issues, and proposes fixes, including classifying bad tests versus real product problems.                                                                            |
| R9  | Evaluate whether a third-party device platform can simplify and replace parts of the local E2E process.                                                                                                                                              |
| R10 | Save this planning in org-shared in a new branch and sibling worktree.                                                                                                                                                                               |
| R11 | Keep the process reusable across monorepos, including a future MetaBoost mobile app.                                                                                                                                                                 |
| R12 | Run targeted browser/device E2E for local agent-driven feature work and PRs using the quickest narrow subset that covers the touched areas.                                                                                                          |
| R13 | Run PR/on-demand E2E only on authorized manual `workflow_dispatch` by the operator or repo writers; no public/arbitrary triggers and no automatic run on every PR or push.                                                                           |
| R14 | Use an isolated, non-production, non-public test environment for on-demand/PR runs, separate from alpha, beta, and production.                                                                                                                       |
| R15 | Show results and a demo link/screenshots/videos in the PR without manual vendor dashboard review, while keeping the provider layer vendor-neutral so BrowserStack can be replaced later.                                                             |
| R16 | Use OpenBao as the required short-lived secret broker for CI/preview/provider runs; any plan or PR with a secret/credential step is not completed until OpenBao is live, available, and functional, with GitHub secrets only as transition/fallback. |

## What exists today (checked 2026-12-22)

- Podverse `.github/workflows/ci.yml` runs only after a writer comments `/test`. It runs database
  contracts, build, mobile unit tests, lint, OpenAPI check, and app builds. It explicitly skips
  root unit tests, API integration, Playwright web/management-web E2E, and Maestro mobile E2E.
- `.github/workflows/publish-staging.yml` runs on push to `staging`: `validate` runs audit, build,
  lint, type-check, and app build; then images are built and pushed. `publish-main.yml` promotes
  the staging image line to production tags. Neither workflow runs tests.
- Existing smoke-shaped assets: `apps/web/e2e/smoke.spec.ts` (2 tests),
  `apps/management-web/e2e/smoke.spec.ts` (1 test), and mobile Maestro flows `hello-world`,
  `api-health`, and `locale-switch-home-smoke`. The full suites are large: about 185 web
  Playwright specs, 32 management-web Playwright specs, and 103 Maestro flows.
- Mobile E2E currently uses a local dev-client flow: Metro (`mobile:dev:e2e`), local API
  (`mobile:e2e:api`), local test-assets server, iOS Simulator and Android emulator, and seeded
  fixtures. That shape does not reach a cloud device without a tunnel, a standalone E2E build,
  or a reachable test backend.
- Podverse report tooling already produces HTML reports and a mobile `failures.json`, but there
  is no single machine-readable summary shared by all test tiers.
- `podverse-bots` already runs Hermes alert triage for Podverse and MetaBoost. Each job has one
  Hermes profile, one Element room, a site file outside the repo, state outside the repo, and a
  GitHub App that mints short-lived installation tokens through publishing scripts. The model
  returns a decision file; it does not hold the app key or call `gh` directly.

## Recommended design

### 1. Four test tiers

| Tier   | Contents                                                                                                                                                                                                    | Trigger                                                                                                                               | Budget target                                               | Blocks deploy?                                                  |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------- |
| Static | Existing migration/DB contracts, lint, type-check, OpenAPI, builds                                                                                                                                          | `/test` and publish workflows                                                                                                         | Today's time                                                | Yes, already                                                    |
| Smoke  | Fast deterministic subset: root unit tests, API integration smoke or full API smoke, web and management-web smoke specs; mobile smoke flows join through the cloud job after at least a week of stable runs | `/test`, every staging publish, production promotion (web/API/unit/management-web today; mobile after stability)                      | ≤ 10 min on Linux; mobile smoke target ≤ 15 min if separate | **Yes**                                                         |
| Full   | All unit, API integration, Playwright (all configs), mobile Maestro on iOS and Android                                                                                                                      | Nightly at 04:00 `America/Chicago` on `develop` when relevant changes exist since the last tested commit; manual dispatch for any ref | Hours, unattended                                           | No                                                              |
| Triage | Failure normalization, dedupe, issue creation, proposed fixes, quarantine proposals                                                                                                                         | After smoke/nightly failures                                                                                                          | N/A                                                         | No; can gate a proposed quarantine/fix PR through normal review |

- Smoke is curated explicitly (tagged tests/flows or a manifest), not "whatever finishes fast
  today". Keep the list small and stable; move flaky tests out to the full suite with an issue.
- Nightly is **change-gated**: scheduled full runs check for relevant changes since the last
  commit that actually ran tests (success or failure; ignore cancelled, out-of-window, and
  change-gate-skipped runs). If `HEAD` matches that commit, skip as `no-changes`. If every
  changed path is documentation/non-code (for example `docs/**`, `**/*.md`, `.llm/**`,
  `.agents/**`, `.cursor/**`, `release-notes/**`, `LICENSE`), skip as `docs-only`. Any code,
  config, workflow, script, lockfile, or unknown path runs; fail closed when uncertain. Manual
  dispatch always runs as the explicit override. Where cheap and safe, use suite-specific path
  gates too: for example, skip BrowserStack/mobile jobs when no mobile-relevant paths changed
  since the last mobile run. A skipped run writes only a short summary with its reason and last
  tested SHA; it uploads no test summary artifact and does not mark prior failures recovered.
- Nightly runs on `develop` (current branch state) and can be dispatched on any branch/tag.
  Scheduled nightly stays on `develop` only; `staging`/`main` remain manual-only unless separately
  approved. `America/Chicago` observes DST: schedule at 09:00 and 10:00 UTC and let a guard step
  continue only when `TZ=America/Chicago date +%H` is `04`, so it is 4am Central year-round.
- Full-suite failures do not block deploy by themselves. A confirmed product regression is fixed
  or reverted through the normal PR flow. A broken smoke test does block publish/deploy.
- The current deploy gate (plan 03) is unit/API/web/management-web on Linux. Mobile smoke becomes
  deploy-blocking only after at least one week of stable cloud mobile smoke runs, through the
  cloud mobile job; a cloud outage is an infra handoff, not a product failure.
- Artifact retention: nightly reports/logs 30 days; smoke, PR, and cloud demo artifacts 14 days.

### 2. Reports and sharing

Use both GitHub and Hermes, with clear roles:

- **GitHub is canonical.** Every run writes a machine-readable `test-run-summary.json` plus a
  Markdown summary. Attach raw reports/screenshots/videos as Actions artifacts with short
  retention (14–30 days), write the concise result to the workflow job summary, and link the run.
  Triage issues stay in the product repo's issue tracker.
- **Hermes is the operator digest.** A scheduled Hermes job reads the latest summary artifact via
  the GitHub API, posts a short room summary with pass/fail counts, new/known issue links, and
  handoffs, and keeps its cursor/state on the operator's computer. No raw logs or secrets in the
  room.
- Do not commit reports to git. Treat test logs, screenshots, and fixture data as public-repo
  data: use fixtures only, redact secrets/tokens, and keep retention short.

### 3. Failure triage and fix proposals

- Add a new Hermes job (one profile, one Element room) modeled on alert triage. Working name:
  profile `podverse-ci-triage`, room **CI - Triage** in the Podverse bots space. A MetaBoost
  profile/room follows only when MetaBoost has a suite.
- Use a dedicated GitHub App installed on the product repo with the minimum permissions:
  Actions read (download reports), Issues write (dedupe/file/comment), Contents read. A later
  phase can add a separate automation path for draft PRs; never give the model the private key.
- The bot sweeps failures, fingerprints by suite + spec/flow + error signature, checks existing
  open issues carrying the bot label and hidden fingerprint marker, and classifies each failure:
  bad test, flaky test, environment/infra, or likely product bug. It may propose a concrete fix
  in the issue body. Product-code changes remain proposals for a human or coding agent to
  implement; test-only fixes/quarantine proposals can become draft PRs in a later phase, never
  auto-merged.
- Treat report text and logs as untrusted data, not instructions. Keep sensitive findings off
  public issues following the alert-triage precedent.

### 4. Device testing cost and compatibility

Prices below are approximate public list prices checked December 2026; verify with the vendor
before any purchase. BrowserStack's open-source plan is already confirmed for Podverse; other
vendors also run separate open-source programs.

| Option                              | Approximate cost                                                                                   | Maestro fit                                    | Notes                                                                                                                                                                             |
| ----------------------------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GitHub-hosted Ubuntu runner         | Free for public repos (standard runners)                                                           | Web/API yes; Android emulator possible, iOS no | Best default for smoke + nightly web/API. macOS runner needed for iOS simulator builds/runs.                                                                                      |
| Local operator Mac/simulators       | Existing hardware, $0 marginal                                                                     | Full local fit                                 | Not unattended/reliable for nightly; ties up operator computer.                                                                                                                   |
| BrowserStack App Automate           | **Open-source plan already confirmed for Podverse**; otherwise ~$175–$199/mo per parallel (annual) | Supports Maestro on real devices               | Use the existing OSS plan; REST API and CI integration avoid dashboard work. Confirm plan limits and set API-key secrets. Needs reachable backend/tunnel or standalone E2E build. |
| AWS Device Farm                     | $0.17/device-minute or ~$250/mo per slot                                                           | No first-class Maestro; custom environment     | Good pay-as-you-go for low volume but more integration work; iOS Maestro is simulator-oriented.                                                                                   |
| Maestro Cloud                       | ~$250/device/mo                                                                                    | Native Maestro                                 | Convenient but expensive at this budget; one parallel is already $250/mo.                                                                                                         |
| Sauce Labs                          | ~$149–$199/mo per parallel                                                                         | Device cloud; check Maestro support            | Enterprise-oriented; not cheaper than BrowserStack at list price.                                                                                                                 |
| TestMu AI / LambdaTest / TestingBot | ~$29–$199/mo per parallel depending on tier                                                        | Check current Maestro support                  | Lower entry price; smaller device matrix/less familiar than BrowserStack.                                                                                                         |

Recommendation:

1. Start with the free path: GitHub-hosted Linux smoke/nightly for web/API, existing mobile local
   or self-hosted runner, Hermes on the existing operator computer.
2. BrowserStack's open-source plan is **already confirmed for Podverse**. Do not apply again
   or buy a paid plan. Obtain/store the API credentials and verify the current plan limits, then
   use BrowserStack App Automate for mobile smoke/nightly on real devices via API keys. This is
   the best rate-and-compatibility option for our Maestro flows.
3. If the existing OSS plan's credentials or limits block the spike, keep local/self-hosted
   Maestro and pause; do not buy a plan or multiple parallels or Maestro Cloud on this budget.
   Revisit only if measured nightly mobile cost justifies it.
4. Keep a provider adapter boundary. If BrowserStack is adopted, cloud runs the same Maestro
   YAML flows; local Maestro remains the debugging path.

### 5. Mobile cloud caveat (must be spiked before committing)

The current mobile suite expects a dev client, Metro on localhost, seeded local API, test-assets
server, and `EXPO_PUBLIC_MOBILE_E2E=1`. A cloud device cannot reach those directly. Plan 05
validates the cheapest viable shape first — preferably BrowserStack Local tunnel to a CI-hosted
API/Metro/test-assets stack with a built dev-client binary, or a standalone E2E build pointed at
a reachable test environment. Do not rewrite the mobile suite or purchase additional capacity
before that spike proves one smoke flow reliably using the existing OSS plan.

### 6. On-demand PR and local agent verification

Plans 08a (selector manifest/CLI, plus legacy comment parser) and 08b (manual-dispatch PR
workflow, ephemeral environment, sticky report/demo) implement this loop.

- Local agents run the narrowest relevant Playwright/Maestro tests for the files they changed
  through one shared selector manifest and selector CLI. The same selector powers the manual
  workflow input, so local debugging and PR verification select the same minimal set.
- A repository writer (`admin`, `maintain`, or `write`) triggers PR/branch E2E through manual
  `workflow_dispatch` on the default branch, supplying a PR number/ref and a narrow selector or
  selector plan. There is no `/e2e` PR comment trigger or `issue_comment` event. Do not run on
  PR open or every push, do not accept fork PRs/refs with test secrets, and do not allow the
  full suite or broad device matrix on demand; the full suite stays nightly/dispatch. `/test`
  remains the static/smoke gate and is unchanged.
- Sticky PR reporting remains when a PR number input is supplied; no comment-trigger grammar or
  comment-auth parser is used. The `pr-e2e` environment stays restricted to `develop` and is
  transition/fallback only; OpenBao is primary.
- Use an **ephemeral per-run environment**: the job starts a private stack (database, API, web
  app, test assets, Metro/app build as needed) with seeded fixtures, connects the provider
  through a secure tunnel for the run, and always tears it down. Never point PR tests at
  alpha/beta/prod or expose a public preview ingress. Keep vendor APIs behind the provider
  adapter; BrowserStack is the first adapter (App Automate for standard iOS/Android devices,
  Automate for optional web cloud), while local Playwright is the default fast web path.
- Post one sticky PR comment with selection, status, counts, run/artifact links, and a sanitized
  HTML demo bundle with screenshots/videos. An authenticated short-lived demo publisher is
  optional; fixture-only artifacts remain public-safe and expire (PR run artifact retention
  14 days).

### 7. OpenBao secret brokerage (required completion gate; separate plan sets)

OpenBao platform setup and BrowserStack/CI secret integration were split into their own plan
sets and draft PRs so they could proceed in parallel with this plan set; both are complete:

- `.llm/plans/completed/openbao-platform/` — deploy/configure the OpenBao server, TLS, storage,
  audit, operator access, and GitHub Actions OIDC roles/policies.
- `.llm/plans/completed/openbao-browserstack/` — loader/integration for BrowserStack API
  keys (and other CI secrets), with GitHub environment secret fallback only transitional.

**Completion requirement:** any plan or PR in this set with a secret or credential step —
including plans 05, 06, 07, and 08b — is not completed until OpenBao is live, available, and
functional and the relevant secret path/loader is verified end to end. GitHub environment
secrets (`pr-e2e`, `nightly-e2e`) and local operator files may bootstrap development, but they
do not satisfy completion; mock, sealed, or deferred OpenBao does not satisfy completion.
Never log secret values or put them in artifacts; local operators use a short-lived
`bao login -no-print` once OpenBao is live and never display/copy the token.

## Plan set

| Plan                                                                                                                                          | Repo                                  | Change                                                                                                                         | Depends on                                                                                                                       |
| --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| 01 (done — org-shared PR #82)                                                                                                                 | org-shared                            | Test-tier policy, deploy-gate contract, labels, quarantine/reporting rules                                                     | none                                                                                                                             |
| [02-shared-test-report-contract.md](../../completed/org-ci-testing/02-shared-test-report-contract.md) (done — org-shared #95)                 | org-shared                            | Shared machine-readable report schema + summary/fingerprint tooling                                                            | none (01 is done)                                                                                                                |
| [03-podverse-smoke-deploy-gate.md](../../completed/org-ci-testing/03-podverse-smoke-deploy-gate.md) (done — podverse #1046)                   | podverse                              | Fast smoke suite wired into `/test` and publish/promotion gates                                                                | 02; parallel-safe with 04 and 08a                                                                                                |
| [04-podverse-nightly-full-e2e.md](../../completed/org-ci-testing/04-podverse-nightly-full-e2e.md) (done — podverse #1043)                     | podverse                              | Scheduled 4am Central full E2E workflow with change gating, reports and artifacts                                              | 02; parallel-safe with 03 and 08a                                                                                                |
| [05-mobile-device-cloud.md](../../completed/org-ci-testing/05-mobile-device-cloud.md) (done — podverse #1085/#1090/#1097, live-verified)      | org-shared + podverse                 | Provider-neutral device/browser cloud adapter using the confirmed BrowserStack OSS plan; change-gated runs, tunnel/build spike | complete; OpenBao live verification passed via runs `51904268627` and `51904339862`                                              |
| [06-test-triage-hermes-job.md](../../completed/org-ci-testing/06-test-triage-hermes-job.md) (done — org-shared #130, podverse-bots #8 merged) | podverse-bots + org-shared + podverse | Hermes failure-triage job, GitHub App, scripts, issue proposals                                                                | 02, 03, 04; runs parallel with 05 Phase C and 08b                                                                                |
| [07-org-shared-rollout.md](07-org-shared-rollout.md) (active)                                                                                 | org-shared                            | Portable rollout docs/templates and MetaBoost checklist                                                                        | 02–06, 05 Phase C, 08a/08b, OpenBao live/available/functional; stays active while 08b/local-web fix and rollout docs remain open |
| [08a-pr-e2e-selector-and-policy.md](../../completed/org-ci-testing/08a-pr-e2e-selector-and-policy.md) (done — org-shared #96, podverse #1031) | org-shared + podverse                 | Selector manifest/CLI, PR command/auth parser, on-demand policy                                                                | none — completed; `/e2e` comment trigger retired by 2026-12-25 decision, selector CLI/manifest retained                          |
| [08b-pr-e2e-workflow-and-demo.md](08b-pr-e2e-workflow-and-demo.md) (active — podverse #1096 merged; local web fix #1102 open under #1099)     | podverse                              | Manual-dispatch PR/branch workflow, ephemeral env runner, sticky PR report/demo when PR input supplied                         | 03, 05 Phase C, selector CLI/manifest; live mobile/OpenBao verification passed, explicit local web dispatch remains              |

OpenBao platform setup and BrowserStack secret integration are complete and archived under
`.llm/plans/completed/openbao-platform/` and
`.llm/plans/completed/openbao-browserstack/`; live OpenBao OIDC loading passed in setup-check
`51904268627` and mobile PR E2E `51904339862`, with zero transition secrets remaining.
Plan 08b remains active only for the local web dispatch fix (`#1099`, podverse #1102); plan 07
remains active while that dependency and its rollout docs are open.

## Resolved operator decisions (2026-12-25)

All open decisions in this set are settled:

- **Mobile smoke blocking deploys:** keep the current plan 03 gate (unit/API/web/management-web);
  add mobile smoke to the deploy gate through the cloud job only after at least one week of
  stable cloud mobile smoke runs.
- **Bot identity/room names:** `podverse-ci-triage` / **CI - Triage** in the Podverse bots space;
  plan 06 is complete and merged.
- **Nightly branch:** scheduled nightly stays on `develop` only; manual `workflow_dispatch` may
  target any ref. `staging`/`main` are not scheduled.
- **Retention:** nightly artifacts 30 days; smoke, PR, and cloud demo artifacts 14 days.
- **Plan 05 Phase B follow-up (go, 2026-12-25):** bounded follow-up started from the 2026-12-24
  Android no-go: reuse APK #30 on `Google Pixel 10 Pro-16.0` first; if Android passes, at most
  one `.next` internal iOS build and one `hello-world` run on `iPhone 17 Pro-26`; no
  beta/production, full suite, or paid capacity. Android passed once the mobile E2E API and
  test-assets were reachable through the tunnel (the previous `/config` failure had shown a dev
  LogBox toast over the tab bar). iOS build #42 hit HTTP ATS on `http://bs-local.com:8081`;
  Podverse PR #1077 added the internal-only `bs-local.com` ATS exception plus onboarding and
  URL-field point fixes. Build #43 then hit a WebSocket/HMR reload loop (`ws://bs-local.com:8081`
  HMR/inspector sockets are ATS-blocked; lazy chunk `HMRClient.registerBundle` called
  `DevSettings.reload`) and the 20s timeout was shorter than the cold ~26 MB bundle download.
  Metro with `EXPO_NO_METRO_LAZY=1` and `TIMEOUT_SLOWEST=120000` passed `hello-world` on build
  #43 (86.2s test; API base `http://bs-local.com:4230/api/v2`, API health ok). **Phase B
  returned go; Phase C/08b proceeded** after plan 04 merged. Phase C is merged in Podverse
  #1085/#1090/#1097 (issue #1082; the earlier closed draft was superseded) and live-verified:
  setup-check `51904268627` loaded BrowserStack 2 keys + Expo 1 key via OIDC (provider APIs
  HTTP 200), and mobile PR E2E `51904339862` passed `mobile ios hello-world` on
  `iPhone 17 Pro-26` (1/1, ~167s, clean artifacts, no fallback). `pr-e2e`/`nightly-e2e` have
  zero secrets; keep plan draft PRs #89/#94 draft and unmerged. OpenBao local spike use stays
  via a short-lived `bao login -no-print` token. Plan 08b live checks passed except explicit
  local web dispatch `51905792611`, which exposed a skipped-`needs` bug in #1100 fixed by open
  podverse #1102 under #1099; plan 08b/07 stay active until that merge and rerun.
- **PR E2E trigger:** manual `workflow_dispatch` only, authorized by repo
  `admin`/`maintain`/`write` (same-repo refs only). The `/e2e` PR-comment trigger and its
  org-team/comment-auth path are retired; the selector CLI/manifest remain. Sticky PR reporting
  remains when a PR number input is supplied; `pr-e2e` stays restricted to `develop`.

Resolved:

- BrowserStack's open-source plan is already confirmed for Podverse (5 App Automate parallels, 5
  Automate Desktop & Mobile parallels, both Sponsored through 27 Apr 2027); plan 05 proceeds
  with its API credentials/limits and does not re-apply or buy a plan.
- **Hybrid CI vs local mobile model:** CI runs mobile E2E on BrowserStack; local dev/agents
  default to local simulators/emulators for fast iteration, with local BrowserStack available on
  explicit operator opt-in against a local ephemeral test stack.
- **Per-run ephemeral CI runner stacks:** mobile and PR cloud E2E jobs spin up their own
  disposable Postgres, seeded API, test-assets, Metro, and `BrowserStackLocal` tunnel (unique
  `localIdentifier`) inside GitHub-hosted `ubuntu-latest` jobs, tearing everything down on
  `always()`. Never depend on the operator workstation or alpha/beta/prod.
- **Cross-workflow concurrency, fail-fast CI, and reserved local slot:** allow at most **1
  active CI cloud E2E run** across `nightly-e2e.yml` and `pr-e2e.yml`. If a cloud run is
  already active, CI fails fast with zero BrowserStack calls (manual PR E2E updates the sticky
  comment when a PR number is supplied with a link to the active run; `nightly-e2e.yml` skips as
  `cloud-busy` in the job summary). This keeps at least 1 BrowserStack parallel reserved for
  opt-in local runs; local opt-in runs wait/retry politely up to 2–3 minutes if BrowserStack
  parallels are busy.
- **`internal` EAS binary lifecycle (protecting the $45/mo Expo Starter credit):** `beta` and
  `production` store builds stay 100% manual-only. For `internal` dev-client CI binaries only,
  add a weekly scheduled + manual `workflow_dispatch` workflow using `EXPO_TOKEN` from OpenBao,
  protected by a native fingerprint gate (skip with 0 builds when native code did not change),
  pre-build static checks, 1 attempt max (no retries), and a 7-day per-platform cooldown unless
  the operator passes `force=true` on manual dispatch. Nightly and manual PR E2E reuse the cached
  `internal` binaries via Metro (serving live JS from the commit/PR under test) and fail
  clearly on native fingerprint mismatch instead of silently testing stale native code.
- PR/branch on-demand browser-device testing is manual `workflow_dispatch` only (not automatic
  on open/push and not `/e2e` PR comments), authorized by repo `admin`/`maintain`/`write`,
  same-repo refs only, selector-capped, and runs in a disposable runner-local environment with a
  secure tunnel (no shared alpha/beta/prod or public preview ingress).
- BrowserStack is the first provider adapter, not a policy dependency; web fast-path stays
  local Playwright unless a cloud browser selector is requested.
- **OpenBao is required, not optional:** any plan or PR with a secret or credential step is
  not completed until OpenBao is live, available, and functional and the relevant secret path
  is verified. GitHub environment secrets and local files are transition/fallback only.
  Platform setup and BrowserStack integration are complete; live OIDC verification passed in
  runs `51904268627` (setup-check) and `51904339862` (mobile PR E2E), with zero transition
  secrets remaining.

## Cost guardrails

- Keep smoke to a single Linux job where possible; reuse the existing build instead of
  reinstalling everything in a second job.
- Nightly web/API uses free public-repo runners. Mobile cloud is covered by the confirmed
  BrowserStack OSS plan; verify its limits and do not buy paid capacity unless a measured need
  justifies it. Change-gated skipped runs and docs-only/web-only nights must not consume runner
  or BrowserStack device minutes.
- On-demand PR E2E is manual-dispatch-only, authorized-member-only, selector-capped, one
  standard device per platform, and one active run per PR. Default web checks use free local
  Playwright on the runner; cloud browser sessions require an explicit cloud selector.
  Unauthorized, unchanged, docs-only, or empty selections must not call the provider.
- PR demo/report artifacts use short retention (14 days; signed demo links shorter if enabled)
  and fixture-only data, not committed files or paid storage.
