# Execution order

One agent per plan, one branch/worktree per plan, PRs into the target repo trunk. Run plans
concurrently only when their file sets are disjoint. Merge each PR into its trunk before
starting plans that depend on it; then rebase dependent branches onto the updated trunk.

Plan 01 is already implemented on org-shared `main` (PR #82: `docs/testing/TEST-TIERS.md`,
`docs/testing/TEST-REPORTING.md`, and the `ci-test-bot` / `flaky-test` labels). Do not rerun it.
Plan 02 (org-shared #95), plan 03 (podverse #1046), plan 04 (podverse #1043), plan 05
(podverse #1085/#1090/#1097, live-verified), plan 06 (org-shared #130, podverse-bots #8), and
plan 08a (org-shared #96, podverse #1031) are also implemented; their plan files are archived
under `completed/org-ci-testing/`. Plan 06's podverse-bots PR #8 merged. Do not rerun them. Plan
08b (podverse #1096) is also complete and archived after live verification passed for
plan/no-test/rejection/busy, OpenBao-backed mobile, and the post-fix local web run `51907163488`
(2/2 local Playwright, clean artifacts). Plan 07 is complete in org-shared #143 (rollout docs
and shared guidance merged; guidance inventory and 17/17 report/selector tests passed), so all
plans in this set are complete and archived.

Podverse branches that consume org-shared files set the `org-shared` submodule pointer to the
same merged org-shared commit that contains plan 02 (and plan 08a selector files where needed).
Do not edit org-shared files from a podverse-only branch.

## Lane 1 — start now

1. [`02-shared-test-report-contract.md`](02-shared-test-report-contract.md)
   (completed — org-shared #95): org-shared `docs/testing/TEST-REPORT-SCHEMA.md` and
   `scripts/testing/test-report/**`. Do not rerun.
2. [`05-mobile-device-cloud.md`](05-mobile-device-cloud.md)
   (completed — podverse #1085/#1090/#1097, live-verified): Phase A/B docs and BrowserStack
   spike passed; Phase C adapter/workflows merged and live-verified via setup-check
   `51904268627` (OpenBao OIDC loaded BrowserStack 2 keys + Expo 1 key; provider APIs HTTP 200)
   and mobile PR E2E `51904339862` (`mobile ios hello-world`, `iPhone 17 Pro-26`, 1/1, ~167s;
   clean artifacts, no fallback). `pr-e2e` and `nightly-e2e` have zero secrets. Do not rerun.
3. [`08a-pr-e2e-selector-and-policy.md`](08a-pr-e2e-selector-and-policy.md)
   (completed — org-shared #96, podverse #1031): org-shared `docs/testing/PR-ON-DEMAND-E2E.md` +
   `scripts/testing/e2e-select.*`; podverse `scripts/testing/e2e-manifest.json`,
   `scripts/ci/pr-e2e-command.*`, and local selector docs. No workflow or provider call.
   Files were disjoint from 02, 05 Phase A/B, and the OpenBao loader docs/scripts; merged before
   08b. Do not rerun. The 2026-12-25 trigger decision retires the `/e2e` PR-comment trigger and
   comment-auth parser path; the selector manifest/CLI continues to power local and manual
   dispatch runs.

The separate OpenBao plan sets are complete: `.llm/plans/completed/openbao-platform/` and
`.llm/plans/completed/openbao-browserstack/`. Live OIDC loading passed in setup-check
`51904268627` and mobile PR E2E `51904339862`, with zero transition secrets in `pr-e2e` and
`nightly-e2e`. Any plan or PR in this set with a secret/credential step was not completed
without that live verification; bootstrap GitHub environment secrets/local files did not
satisfy completion.

## Lane 2 — after 02 merges (parallel; disjoint files)

Each podverse branch sets the `org-shared` submodule pointer to the same merged org-shared
main commit containing plan 02; none edits org-shared files from a podverse-only branch.

4. [`03-podverse-smoke-deploy-gate.md`](03-podverse-smoke-deploy-gate.md)
   (completed — podverse #1046): podverse `ci.yml`, `publish-staging.yml`, `publish-main.yml`,
   `scripts/testing/smoke-suite.json`, `scripts/ci/run-smoke.sh`, `package.json`, publish helper
   scripts, `docs/testing/SMOKE-GATE.md`. Do not rerun.
5. [`04-podverse-nightly-full-e2e.md`](04-podverse-nightly-full-e2e.md)
   (completed — podverse #1043): podverse new `nightly-e2e.yml`, nightly scripts,
   `scripts/e2e-html-steps-reporter.ts`, `docs/testing/NIGHTLY-E2E.md`. Must not edit
   `ci.yml`, publish workflows, `package.json`, or smoke scripts; plan 03 owns those. Ran
   concurrently with 03. Do not rerun.

## Lane 3 — after 04 merges (parallel; coordinate only where noted)

6. [`06-test-triage-hermes-job.md`](06-test-triage-hermes-job.md)
   (completed — org-shared #130, podverse-bots #8 merged): podverse-bots + org-shared
   `TEST-REPORTING.md` edit; reads smoke/nightly reports. Do not rerun.
7. [`05-mobile-device-cloud.md`](05-mobile-device-cloud.md)
   (completed — podverse #1085/#1090/#1097, live-verified): provider adapter/manifest, nightly
   cloud mobile jobs, weekly/manual internal EAS build guard workflow, tests/docs merged; live
   OpenBao verification passed via runs `51904268627` and `51904339862`. Do not rerun.
8. [`08b-pr-e2e-workflow-and-demo.md`](08b-pr-e2e-workflow-and-demo.md)
   (completed — podverse #1096, live-verified): manual-dispatch `pr-e2e.yml`, ephemeral
   environment runner, sticky PR report/demo, selector integration. Live checks passed for
   plan/no-test/rejection/busy, setup-check `51904268627`, OpenBao mobile run `51904339862`,
   and post-fix local web run `51907163488` (2/2 passed locally with cloud gate skipped, clean
   artifacts; #1102 merged `2604339`, #1099 closed). Do not rerun.

## Lane 4 — rollout

9. [`07-org-shared-rollout.md`](07-org-shared-rollout.md) (completed — org-shared #143,
   docs/guidance merged): `docs/testing/ADOPTION.md`, updated `TEST-TIERS.md` and
   `ci-test-command` skill, and README testing pointer; guidance inventory passed with 0
   failures and report/selector tests passed 17/17. Do not rerun.

## Related plan sets (completed)

- `.llm/plans/completed/openbao-platform/` — OpenBao server, TLS, storage, audit, operator
  access, and GitHub OIDC auth/policies; completed.
- `.llm/plans/completed/openbao-browserstack/` — required loader/integration for BrowserStack
  API keys through OpenBao; completed and live-verified via runs `51904268627` and
  `51904339862`.

## Operator-only checkpoints

- Labels from plan 01 are on org-shared main; apply/sync them if not already on GitHub:
  `./labels/sync-labels.sh --apply`.
- For 05 Phase A/B: confirm the OSS plan limits and provide BrowserStack API credentials to the
  spike environment without pasting keys. Bootstrap secrets may live in GitHub environment
  secrets (`pr-e2e`, `nightly-e2e`) or local Hermes only until OpenBao is live, available, and
  functional; populate `secret/ci/podverse/providers/browserstack`, verify OpenBao OIDC loading,
  and require OpenBao live/available/functional before marking plan 05/related PRs complete.
- OpenBao live/available/functional gate verified (PR #88; live setup-check `51904268627` and
  mobile PR E2E `51904339862`); `pr-e2e` and `nightly-e2e` have zero secrets, logs/artifacts
  are clean, and no fallback was used. Secret-bearing plans 05/06/07/08b were not completed on
  mock/sealed/deferred OpenBao.
- Plan 08b manual `workflow_dispatch` authorization (`admin`, `maintain`, or `write`;
  same-repo refs only) and `pr-e2e` restriction to `develop` are verified; no `/e2e`
  PR-comment trigger exists, and sticky reporting applies only with a PR number input. Local
  web dispatch passed after podverse #1102 merged (`51907163488`: 2/2 local Playwright, cloud
  gate skipped, clean artifacts); #1099 is closed.
- For local OpenBao/provider spike runs, use a short-lived `bao login -no-print` token kept out
  of the repo; never print or paste token values. The Podverse `with-env` banner must not be
  piped into JSON parsers.
- Store any authenticated short-lived demo/report publisher credentials in OpenBao; otherwise
  PR reports link to Actions artifacts and job summaries.
- Create/install the CI triage GitHub App, store its key and Hermes profile secrets in
  OpenBao, and create the Element room/profile after plan 06 is ready; verify OpenBao loading
  on the Hermes computer before completion.
- Update branch protection/rulesets only for required check names already produced by a green
  workflow; verify with `gh api repos/<owner>/<repo>/rules/branches/<branch>`.
