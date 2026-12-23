# Org CI testing, deploy smoke gate, nightly E2E, and failure triage

Status: planning only. Runtime changes later span **org-shared** (policy, shared report/tooling,
rollout), **podverse** (workflows, smoke gate, nightly suite), and **podverse-bots** (Hermes
triage job). MetaBoost adopts the process later when it has tests worth gating; this set makes
the process portable from the start.

## Request ledger

| Row | Request |
| --- | --- |
| R1 | Add tests to CI instead of deferring every test run to the operator. |
| R2 | Keep CI affordable for an open-source company with a small budget. |
| R3 | Define a relatively quick smoke tier that must pass and can block a deploy. |
| R4 | Run the long web, API, iOS, and Android E2E suites automatically once per day at 4am U.S. Central on the current branch state, without blocking deploys. |
| R5 | Compare BrowserStack and other device-testing options for the best rate and compatibility. |
| R6 | Drive as much as possible with API keys and agents so the operator does not manually review dashboards or type inputs on vendor websites. |
| R7 | Share reports in a durable, useful place (Hermes, GitHub, or another choice). |
| R8 | Add a bot like Alpha Triage that sweeps test failures, checks for existing open issues, and proposes fixes, including classifying bad tests versus real product problems. |
| R9 | Evaluate whether a third-party device platform can simplify and replace parts of the local E2E process. |
| R10 | Save this planning in org-shared in a new branch and sibling worktree. |
| R11 | Keep the process reusable across monorepos, including a future MetaBoost mobile app. |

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

| Tier | Contents | Trigger | Budget target | Blocks deploy? |
| --- | --- | --- | --- | --- |
| Static | Existing migration/DB contracts, lint, type-check, OpenAPI, builds | `/test` and publish workflows | Today's time | Yes, already |
| Smoke | Fast deterministic subset: root unit tests, API integration smoke or full API smoke, web and management-web smoke specs, plus mobile smoke flows on the available runner | `/test`, every staging publish, production promotion | ≤ 10 min on Linux; mobile smoke target ≤ 15 min if separate | **Yes** |
| Full | All unit, API integration, Playwright (all configs), mobile Maestro on iOS and Android | Nightly at 04:00 `America/Chicago` on `develop` when relevant changes exist since the last tested commit; manual dispatch for any ref | Hours, unattended | No |
| Triage | Failure normalization, dedupe, issue creation, proposed fixes, quarantine proposals | After smoke/nightly failures | N/A | No; can gate a proposed quarantine/fix PR through normal review |

- Smoke is curated explicitly (tagged tests/flows or a manifest), not "whatever finishes fast
  today". Keep the list small and stable; move flaky tests out to the full suite with an issue.
- Nightly is **change-gated**: scheduled full runs check for relevant changes since the last
  commit that actually ran tests (success or failure; ignore cancelled, out-of-window, and
  change-gate-skipped runs). If `HEAD` matches that commit, skip as `no-changes`. If every
  changed path is
  documentation/non-code (for example `docs/**`, `**/*.md`, `.llm/**`, `.agents/**`,
  `.cursor/**`, `release-notes/**`, `LICENSE`), skip as `docs-only`. Any code, config,
  workflow, script, lockfile, or unknown path runs; fail closed when uncertain. Manual dispatch
  always runs as the explicit override. Where cheap and safe, use suite-specific path gates
  too: for example, skip BrowserStack/mobile jobs when no mobile-relevant paths changed since
  the last mobile run. A skipped run writes only a short summary with its reason and last
  tested SHA; it uploads no test summary artifact and does not mark prior failures recovered.
- Nightly runs on `develop` (current branch state) and can be dispatched on any branch/tag.
  `America/Chicago` observes DST: schedule at 09:00 and 10:00 UTC and let a guard step continue
  only when `TZ=America/Chicago date +%H` is `04`, so it is 4am Central year-round.
- Full-suite failures do not block deploy by themselves. A confirmed product regression is fixed
  or reverted through the normal PR flow. A broken smoke test does block publish/deploy.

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

| Option | Approximate cost | Maestro fit | Notes |
| --- | --- | --- | --- |
| GitHub-hosted Ubuntu runner | Free for public repos (standard runners) | Web/API yes; Android emulator possible, iOS no | Best default for smoke + nightly web/API. macOS runner needed for iOS simulator builds/runs. |
| Local operator Mac/simulators | Existing hardware, $0 marginal | Full local fit | Not unattended/reliable for nightly; ties up operator computer. |
| BrowserStack App Automate | **Open-source plan already confirmed for Podverse**; otherwise ~$175–$199/mo per parallel (annual) | Supports Maestro on real devices | Use the existing OSS plan; REST API and CI integration avoid dashboard work. Confirm plan limits and set API-key secrets. Needs reachable backend/tunnel or standalone E2E build. |
| AWS Device Farm | $0.17/device-minute or ~$250/mo per slot | No first-class Maestro; custom environment | Good pay-as-you-go for low volume but more integration work; iOS Maestro is simulator-oriented. |
| Maestro Cloud | ~$250/device/mo | Native Maestro | Convenient but expensive at this budget; one parallel is already $250/mo. |
| Sauce Labs | ~$149–$199/mo per parallel | Device cloud; check Maestro support | Enterprise-oriented; not cheaper than BrowserStack at list price. |
| TestMu AI / LambdaTest / TestingBot | ~$29–$199/mo per parallel depending on tier | Check current Maestro support | Lower entry price; smaller device matrix/less familiar than BrowserStack. |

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

## Plan set

| Plan | Repo | Change | Depends on |
| --- | --- | --- | --- |
| [01-define-test-tiers.md](01-define-test-tiers.md) | org-shared | Test-tier policy, deploy-gate contract, labels, quarantine/reporting rules | none |
| [02-shared-test-report-contract.md](02-shared-test-report-contract.md) | org-shared | Shared machine-readable report schema + summary/fingerprint tooling | 01 |
| [03-podverse-smoke-deploy-gate.md](03-podverse-smoke-deploy-gate.md) | podverse | Fast smoke suite wired into `/test` and publish/promotion gates | 01, 02 |
| [04-podverse-nightly-full-e2e.md](04-podverse-nightly-full-e2e.md) | podverse | Scheduled 4am Central full E2E workflow with change gating, reports and artifacts | 01, 02 |
| [05-mobile-device-cloud.md](05-mobile-device-cloud.md) | org-shared + podverse | Use confirmed BrowserStack OSS plan with change-gated mobile runs: credentials/limits, tunnel/build spike, provider adapter | 01, 04 |
| [06-test-triage-hermes-job.md](06-test-triage-hermes-job.md) | podverse-bots + org-shared + podverse | Hermes failure-triage job, GitHub App, scripts, issue proposals | 02, 04 |
| [07-org-shared-rollout.md](07-org-shared-rollout.md) | org-shared | Portable rollout docs/templates and MetaBoost checklist | 01–06 |

## Open decisions for the operator

1. **Mobile smoke blocking deploys:** confirm whether deploy-blocking smoke includes a mobile
   smoke flow immediately, or starts with web/API/unit and adds mobile after the device-cloud
   spike.
2. **Bot identity/room names:** confirm `podverse-ci-triage` / **CI - Triage** (or choose another
   room title) and whether to reuse the existing Podverse space.
3. **Nightly branch:** `develop` is assumed; add `staging`/`main` only if needed.
4. **Retention:** assume 30-day artifacts; choose shorter if report size becomes a cost concern.

Resolved: BrowserStack's open-source plan is already confirmed for Podverse; plan 05 proceeds
with its API credentials/limits and does not re-apply or buy a plan.

## Cost guardrails

- Keep smoke to a single Linux job where possible; reuse the existing build instead of
  reinstalling everything in a second job.
- Nightly web/API uses free public-repo runners. Mobile cloud is covered by the confirmed
  BrowserStack OSS plan; verify its limits and do not buy paid capacity unless a measured need
  justifies it. Change-gated skipped runs and docs-only/web-only nights must not consume runner
  or BrowserStack device minutes.
- Reports are artifacts with bounded retention, not committed files or paid storage.
