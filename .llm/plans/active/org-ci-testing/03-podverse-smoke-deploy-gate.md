# 03 — Podverse deploy-blocking smoke gate

**Repo:** podverse · **Covers:** R1, R2, R3, R6, R7 · **Depends on:** 02 (plan 01 is merged).
Can run concurrently with 04 and 08a after 02 merges; see file ownership below.

## Goal

Make a fast, deterministic smoke suite run on `/test` and automatically on every staging publish
and production promotion. A smoke failure blocks publishing/promoting images. No paid device
cloud is required for this plan; mobile smoke becomes a second job once plan 05 wires a runner.

## Files

- `scripts/testing/smoke-suite.json` (new — explicit list of smoke commands/specs/flows)
- `scripts/ci/run-smoke.sh` (new — executes the manifest and writes normalized report)
- `.github/workflows/ci.yml` (edit — run smoke inside `validate`, upload report artifact)
- `.github/workflows/publish-staging.yml` (edit — run smoke in `validate` before publish jobs)
- `.github/workflows/publish-main.yml` (edit — require successful staging publish/smoke for the
  promoted SHA before promote)
- `scripts/publish/preflight-rtm-promote.sh` and `scripts/publish/sync-staging-to-main.sh`
  (edit — fail fast with the same check)
- `docs/testing/SMOKE-GATE.md` (new — local commands, what blocks deploy, how to add a test)
- `package.json` (edit — `test:smoke` convenience script if not fully hidden in shell script)

Ownership boundary: this plan owns `.github/workflows/ci.yml`, `publish-staging.yml`,
`publish-main.yml`, `package.json`, `scripts/testing/smoke-suite.json`, `scripts/ci/run-smoke.sh`,
publish helper scripts, and `docs/testing/SMOKE-GATE.md`. Do not edit
`.github/workflows/nightly-e2e.yml`, nightly scripts, or `scripts/e2e-html-steps-reporter.ts`
(plan 04),
`scripts/testing/e2e-manifest.json` or `scripts/ci/pr-e2e-command.*` (plan 08a), or provider
adapter files (plan 05). Keep the `org-shared` submodule pointer at the merged commit containing
plan 02.

## Smoke manifest (initial)

`scripts/testing/smoke-suite.json` is the single list; `run-smoke.sh` reads it and does not
silently add tests.

- Root unit tests: `npm run test:unit`
- API integration: `npm run test:e2e:api` (if measured above budget, split an explicit smoke
  subset and keep the rest in full nightly; do not omit the API tier)
- Web: `apps/web/e2e/smoke.spec.ts`
- Management-web: `apps/management-web/e2e/smoke.spec.ts`
- Mobile smoke flows (for the separate mobile job): `hello-world`, `api-health`,
  `locale-switch-home-smoke`

Budget target: Linux smoke job ≤ 10–15 minutes after dependencies/build; use existing build
output and Playwright browser caching. Emit Playwright JSON for the shared normalizer in plan 02
(for example with Playwright's built-in `json` reporter via `--add-reporter=json` and
`PLAYWRIGHT_JSON_OUTPUT_NAME`, or an equivalent runner-local command flag) without editing
`scripts/e2e-html-steps-reporter.ts` (plan 04 owns that reporter sidecar).

## Workflow changes

1. Update checkouts that need shared tooling to fetch the org-shared submodule
   (`submodules: recursive`) and run `node org-shared/scripts/testing/test-report/*` for the
   normalized summary.
2. `ci.yml` `validate`: after build, run `make test_deps` (or the exact minimal deps the smoke
   script needs), run `bash scripts/ci/run-smoke.sh`, upload `test-run-summary.json` + reports
   as artifact `smoke-report` (14-day retention), write the Markdown summary to
   `$GITHUB_STEP_SUMMARY`. Keep the existing required status `validate`; smoke failure makes it
   fail.
3. `publish-staging.yml` `validate`: run the same smoke steps before `publish-base-images` and
   `publish-docker` start (they already need `validate`). Add report upload and job summary.
   Do not run smoke again in every matrix image job.
4. `publish-main.yml`: add a `require-smoke` job that checks GitHub Actions for a successful
   `Publish (staging)` run on the exact SHA being promoted (and/or the `smoke` report/status if
   we add a distinct context). `promote` needs it. This prevents promoting a commit that never
   passed smoke.
5. Update publish scripts used by the operator (`preflight-rtm-promote.sh`,
   `sync-staging-to-main.sh`) to perform the same check with `gh run list --commit "$SHA"
   --workflow publish-staging.yml --json ...` so failure is obvious before the push.
6. Do not add a new GitHub ruleset/required-check change unless the repo currently lacks the
   `validate` gate on `develop`; document any operator branch-protection step in
   `docs/testing/SMOKE-GATE.md`.

## Mobile smoke

Plan 03 ships the manifest entries only. Do not create `.github/workflows/smoke-mobile.yml` yet
and do not make a mobile job required until plan 05 Phase C provides a reliable runner
(BrowserStack or self-hosted) after the spike. Plan 05 Phase C owns the new mobile smoke
workflow and its report integration once the cloud job is stable.

Plans 08a/08b's on-demand `/e2e` PR command is separate from `/test` and never satisfies the
deploy smoke gate; smoke remains the only blocking automated test tier beyond static checks.

## Verification

Operator after merge, from the Podverse root:

```bash
npm run test:unit
make test_deps
npm run test:e2e:api
make e2e_test_web_report_spec SPEC=apps/web/e2e/smoke.spec.ts
make e2e_test_management_web_report_spec SPEC=apps/management-web/e2e/smoke.spec.ts
```

Then comment `/test` on a scratch PR and confirm `validate` runs smoke and uploads
`smoke-report`. Push a staging commit only after confirming the workflow gate. Do not weaken a
failing smoke test to get a release out; fix it or use the quarantine process with an issue.

## Done when

- Smoke runs in `/test` and automatically before staging image publish.
- Production promotion refuses a commit without a successful staging publish/smoke.
- The smoke manifest and local commands are documented, and reports are normalized per plan 02.
