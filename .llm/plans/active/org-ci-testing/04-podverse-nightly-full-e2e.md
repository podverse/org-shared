# 04 — Podverse nightly full E2E suite

**Repo:** podverse · **Covers:** R1, R2, R4, R7, R9 · **Depends on:** 02 (plan 01 is merged).
Can run concurrently with 03 and 08a after 02 merges; see file ownership below.

## Goal

Run the complete Podverse automated suite at 04:00 U.S. Central time on the current `develop`
state, only when relevant changes landed since the last tested commit (and on demand for any
ref), without blocking deploys. Upload a machine-readable summary and human reports that the
Hermes triage job can consume.

## Files

- `.github/workflows/nightly-e2e.yml` (new)
- `scripts/ci/nightly-change-gate.mjs` (new — computes scheduled run/skip from last tested SHA
  and changed paths, with per-suite mobile gating)
- `scripts/ci/nightly-change-gate.test.mjs` (new — fixture tests for unchanged, docs-only,
  code/config, unknown-path, and mobile-only changes)
- `scripts/ci/run-nightly-web-api.sh` (new)
- `scripts/ci/run-nightly-mobile.sh` (new — local/self-hosted orchestration initially)
- `scripts/ci/cleanup-nightly-services.sh` (new — process/container cleanup trap)
- `scripts/e2e-html-steps-reporter.ts` (edit — emit JSON sidecar summary or accept a JSON
  reporter alongside the HTML reporter)
- `docs/testing/NIGHTLY-E2E.md` (new)

Ownership boundary: this plan owns `.github/workflows/nightly-e2e.yml`, nightly scripts,
`scripts/e2e-html-steps-reporter.ts`, and `docs/testing/NIGHTLY-E2E.md`. Do not edit
`.github/workflows/ci.yml`, publish workflows, `package.json`,
`scripts/testing/smoke-suite.json`, `scripts/ci/run-smoke.sh`, or publish helper scripts
(plan 03 owns those). Keep the `org-shared` submodule pointer at the merged commit containing
plan 02 and use its normalizer rather than duplicating report logic.

## Schedule and triggers

- `schedule`: two crons, `0 9 * * *` and `0 10 * * *` UTC. A guard job checks
  `TZ=America/Chicago date +%H` equals `04` and runs the suite only then, giving 04:00 Central
  year-round across DST.
- `workflow_dispatch`: accepts `ref` (default `develop`) so an operator or agent can run any
  branch/tag without waiting for the schedule. Manual dispatch always runs and bypasses the
  scheduled change gate.
- **Change gate (scheduled runs only):** never run the full suite on a schedule just because the
  clock advanced.
  - Find the last commit that actually ran the nightly suite on the same branch from completed
    workflow runs (success or failure; ignore cancelled, out-of-window, and change-gate-skipped
    runs). If there is no prior tested commit, or the diff fails because history was rewritten,
    run.
  - If `HEAD` equals the last tested commit, skip with reason `no-changes`.
  - Diff the last tested commit to `HEAD`. If every changed path is documentation/non-code
    (`docs/**`, `**/*.md`, `.llm/**`, `.agents/**`, `.cursor/**`, `release-notes/**`,
    `LICENSE`), skip with reason `docs-only`. Any code, config, workflow, script, lockfile, or
    unknown path runs; fail closed when uncertain.
  - **Mobile suite gate:** compare against the last commit where mobile jobs actually ran (not
    skipped) and run them only when changed paths include mobile-relevant files
    (`apps/mobile/**`, `apps/api/**`, shared `packages/**`, `scripts/mobile/**`, mobile/E2E
    config, root package/lockfiles, and the nightly workflow). Docs-only or web-only changes
    skip mobile jobs without starting the self-hosted runner or calling BrowserStack. Unknown
    or shared paths run mobile.
  - A skipped run writes a short job summary with reason, current SHA, and last tested SHA. It
    uploads no test summary artifact and must not mark prior failures recovered.
- `concurrency`: one run per ref, `cancel-in-progress: false`.
- Scheduled ref is `develop`; failures never change required PR statuses.

## Jobs

1. **`guard`** — runs the 04:00 Central check, applies the change gate for scheduled runs,
   and exposes `ref`, `sha`, `run_suite`, `run_mobile`, and `skip_reason` outputs. On skip it
   writes the concise skip summary and downstream jobs do not start.

2. **`web-api`** (ubuntu-latest, free public-repo runner), only when `run_suite` is true:
   - Checkout with org-shared submodule; Node 26; npm cache; install root deps; build packages.
   - Run root `npm run test:unit`, mobile Vitest (`npm --prefix apps/mobile run test`), then
     `make test_deps` and the full web/management/API report target (`make e2e_test_report` with
     `CI=true`, no browser-open side effects) or the exact commands from
     `docs/testing/FULL-REPO-VERIFICATION-COMMANDS.md`.
   - Use Playwright JSON reporter/current custom reporter sidecar + Vitest JSON output so the
     normalizer can consume actual results, not parsed HTML.
   - Upload per-suite HTML/JSON reports and logs as artifacts; keep logs free of env/secrets.
   - Always write a short job summary; do not fail the workflow just because the report upload
     step is skipped.

3. **`mobile-ios`** and **`mobile-android`** (matrix, platform), only when `run_suite` and
   `run_mobile` are true:
   - Start with a self-hosted runner label `podverse-mobile-e2e` on the operator Mac, gated by
     repo variable `PODVERSE_MOBILE_E2E_ENABLED == 'true'`; otherwise emit a clear skipped notice
     and let web/API still run. Plan 05 can replace the runner with a BrowserStack adapter while
     keeping the same report contract. Change-gate skips must happen before any runner or
     BrowserStack API call.
   - `run-nightly-mobile.sh` starts the required services in the background (API, test-assets,
     Metro E2E), waits on health checks, ensures the target device/simulator, installs the E2E
     build if needed, runs `npm run mobile:e2e:test:all -- --platform <platform>`, captures
     `failures.json`/reports/logs, and always tears services down.
   - Upload mobile HTML report + `failures.json` as artifacts with 30-day retention.
   - Budget: allow the full iOS and Android phone suites to take their existing local wall clock;
     do not add the tablet/opt-in suites to nightly yet.

4. **`report`** (`if: always() && needs.guard.outputs.run_suite == 'true'`, needs all suite
   jobs):
   - Download artifacts from all jobs.
   - Run the org-shared report normalizer (`org-shared/scripts/testing/test-report/normalize.mjs`)
     with adapters to produce `test-run-summary.json` and `test-run-summary.md`.
   - Upload `nightly-report` artifact (30-day retention) including the normalized summary and a
     small manifest listing artifact names/paths.
   - Append the Markdown summary to `$GITHUB_STEP_SUMMARY` and fail the report job only if report
     generation itself failed (not merely because tests failed). The workflow conclusion should
     reflect test failures so operators can see a red run, while triage can read the summary.

## Reporting and handoff

- GitHub Actions artifacts + step summary are canonical. Do not commit reports.
- Hermes test triage (plan 06) runs after this workflow (or is triggered manually) and fetches
  `nightly-report` through the GitHub App's Actions read token.
- Document manual dispatch, the change gate and its skip reasons, local reproduction of a
  failing suite, artifact retention, and the difference between a red nightly (not
  deploy-blocking) and red smoke (deploy-blocking).
- Document the path rules and last-tested baseline in `docs/testing/NIGHTLY-E2E.md` so a future
  path change knows what triggers or skips each suite.

## Do not

- Do not move full Playwright or Maestro into the existing `/test` workflow; that erodes the
  smoke budget.
- Do not add a required status/check for nightly results.
- Do not include PayPal sandbox, tablet flows, or any credential-dependent opt-in suite in
  nightly by default.
- Do not let plan 08b on-demand PR runs replace or satisfy nightly; they reuse the provider
  adapter and report contract but are not the scheduled full suite.

## Verification

Operator commands from the Podverse root:

```bash
gh workflow run nightly-e2e.yml --ref develop
node --test scripts/ci/nightly-change-gate.test.mjs
make test_deps
npm run test:unit
npm --prefix apps/mobile run test
make e2e_test_report
# On the mobile runner as documented:
npm run mobile:e2e:test:all -- --platform ios
npm run mobile:e2e:test:all -- --platform android
```

After the workflow run, download `nightly-report` and verify `test-run-summary.json` contains
suite counts and fingerprints, and `test-run-summary.md` is in the run summary.

## Done when

- The workflow runs at 04:00 America/Chicago on `develop`, can be dispatched for any ref, is
  change-gated (no unchanged, docs-only, or mobile-irrelevant cloud runs), and is non-blocking.
- Web/API jobs run unattended on GitHub-hosted Linux; mobile jobs run on an enabled runner or
  clearly skip until plan 05.
- Reports and normalized summary are uploaded and documented; skipped runs record only the
  change-gate summary.
