# 05 — Evaluate and adopt a mobile device cloud (BrowserStack first)

**Repo:** org-shared (decision/doc) + podverse (spike and adapter) · **Covers:** R2, R5, R6, R9, R11 · **Depends on:** 01, 04

## Goal

Answer two questions with evidence instead of vendor marketing:

1. Is BrowserStack the best rate-and-compatibility option for Podverse's Maestro flows, given
   the open-source program?
2. Can a cloud device provider simplify the mobile E2E process enough to replace unattended
   local/self-hosted runs — and what has to change because our flows currently expect Metro,
   local API, and local test-assets?

Do not buy anything or rewrite the mobile suite before the spike passes.

## Files

- `docs/testing/DEVICE-CLOUD.md` (new — comparison, recommendation, operator application steps,
  secrets names, cost guardrails)
- `scripts/ci/run-mobile-cloud.sh` (new in podverse — provider CLI/REST adapter)
- `scripts/ci/run-mobile-cloud.test.mjs` (new — parse/report conversion tests)
- `scripts/ci/mobile-cloud-manifest.json` (new — flow list/platform config)
- `.github/workflows/nightly-e2e.yml` (edit in podverse — optional cloud mobile jobs when
  adapter is enabled)
- `.github/workflows/smoke-mobile.yml` or `.github/workflows/ci.yml` (edit in podverse — add
  mobile smoke only after the spike and only when the cloud job is stable)
- `scripts/mobile/e2e-device.sh` / `apps/mobile/e2e/shared/connect-dev-client.yaml` (edit only
  if the spike proves a small, shared flow/config change is needed; do not fork the suite)

## Phase A — document and decide (org-shared)

Write `docs/testing/DEVICE-CLOUD.md` with the cost/feature table and a clear recommendation:

- Use GitHub-hosted Linux for web/API smoke + nightly; no device cloud needed there.
- Apply to **BrowserStack's open-source program** for Podverse. If approved, it is the lowest
  cost for compatible real-device testing because BrowserStack supports Maestro flows and has
  REST APIs for app upload, test execution, and report downloads. Approximate list pricing if
  not approved: BrowserStack App Automate around $175–$199/mo per parallel (annual, verify at
  quote); AWS Device Farm $0.17/device-minute or ~$250/mo per slot with no first-class Maestro;
  Maestro Cloud ~$250/device/mo; Sauce Labs ~$149–$199/mo per parallel; TestMu AI / LambdaTest
  and TestingBot lower entry tiers but less proven for our flows. Re-check prices when the plan
  runs; never hard-code a purchase decision from stale numbers.
- Include the one operator-only step: submitting the BrowserStack OSS application (a website
  form). Keep credentials in GitHub secrets (`BROWSERSTACK_USERNAME`, `BROWSERSTACK_ACCESS_KEY`)
  and the operator's Hermes environment; never commit keys. All later runs use REST/API keys.
- State the decision gate: if the OSS application is declined, do not buy a plan until the
  nightly mobile job has measured need; if purchased, cap at one parallel and compare with
  self-hosted Mac cost.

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
3. Run the flow through BrowserStack's API/CLI with a temporary local env; verify reports,
   screenshots/video, and logs can be downloaded by API without opening the dashboard.
4. Record wall clock, failure clarity, flake rate, and whether local API/fixtures/test-assets data
   behaves the same on real devices. Write findings and any flow changes needed in
   `docs/testing/DEVICE-CLOUD.md`.

If the spike cannot run reliably without a large rewrite (e.g., dev client/tunnel fails for a
core flow), stop and keep nightly mobile on the self-hosted runner path; report the blocker.

## Phase C — adapter and workflow integration (only if spike succeeds)

- Implement `scripts/ci/run-mobile-cloud.sh` as a provider adapter: inputs platform, flow list,
  app artifact, and backend URL/tunnel config; outputs normalized result + `failures.json` and
  raw provider report files. All network calls use `BROWSERSTACK_*` env keys.
- Add unit tests for argument validation, API response/failure parsing, and report conversion
  using fixture JSON (no network calls in tests).
- In `nightly-e2e.yml`, let the mobile matrix choose the cloud adapter when repo variables/secrets
  are configured; keep the self-hosted runner path as fallback. Upload the same report artifacts
  and summary.
- After at least a week of stable mobile smoke runs, add mobile smoke to the deploy gate through
  the cloud job. A cloud outage must produce an infra handoff, not a false product bug.
- Add a short local-debug note: developers still run Maestro locally against simulators; the
  cloud is for unattended CI coverage and real-device confidence.

## Verification

From org-shared and podverse worktrees:

```bash
# org-shared
node agent-tools/guidance-inventory/check.mjs
# podverse
node --test scripts/ci/run-mobile-cloud.test.mjs
```

Operator after merge: set `BROWSERSTACK_USERNAME` and `BROWSERSTACK_ACCESS_KEY` as GitHub
Actions secrets (or org secrets restricted to Podverse), then dispatch
`gh workflow run nightly-e2e.yml --ref develop` and inspect the downloaded `nightly-report`
artifact. Never paste the keys in chat or commit them.

## Done when

- The comparison and recommendation are documented in org-shared.
- The spike result is recorded with a go/no-go decision.
- If go: the adapter runs the same Maestro flows through API keys, produces normalized reports,
  and the nightly workflow can run mobile in the cloud without manual dashboard steps.
- If no-go: the doc records why, and local/self-hosted remains the documented path with no
  purchase.
