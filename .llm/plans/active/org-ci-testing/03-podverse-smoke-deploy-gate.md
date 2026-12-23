# 03 — Podverse deploy-blocking smoke gate

**Repo:** podverse · **Covers:** R1, R2, R3, R6, R7 · **Depends on:** 01, 02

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
output and Playwright browser caching. Add `--reporter` output to JSON files as needed by the
shared normalizer in plan 02.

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

Plan 03 ships the manifest entries and the separate job shape only. Do not make a mobile job
required until plan 05 provides a reliable runner (BrowserStack or self-hosted). When available,
add `.github/workflows/smoke-mobile.yml` or a job that runs the three smoke flows on iOS and
Android and add it to the publish gate with the same report contract.

Plan 08's on-demand `/e2e` PR command is separate from `/test` and never satisfies the deploy
smoke gate; smoke remains the only blocking automated test tier beyond static checks.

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
