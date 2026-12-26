# Execution order

One agent per plan, one branch/worktree per plan, PRs into the target repo trunk. Run plans
concurrently only when their file sets are disjoint. Merge each PR into its trunk before
starting plans that depend on it; then rebase dependent branches onto the updated trunk.

Plan 01 is already implemented on org-shared `main` (PR #82: `docs/testing/TEST-TIERS.md`,
`docs/testing/TEST-REPORTING.md`, and the `ci-test-bot` / `flaky-test` labels). Do not rerun it.
Plan 02 (org-shared #95), plan 03 (podverse #1046), plan 04 (podverse #1043), plan 06
(org-shared #130, podverse-bots #8), and plan 08a (org-shared #96, podverse #1031) are also
implemented; their plan files are archived under
[`completed/org-ci-testing/`](../../completed/org-ci-testing/). Plan 06's podverse-bots PR #8
merged. Do not rerun them.

Podverse branches that consume org-shared files set the `org-shared` submodule pointer to the
same merged org-shared commit that contains plan 02 (and plan 08a selector files where needed).
Do not edit org-shared files from a podverse-only branch.

## Lane 1 — start now

1. [`02-shared-test-report-contract.md`](../../completed/org-ci-testing/02-shared-test-report-contract.md)
   (completed — org-shared #95): org-shared `docs/testing/TEST-REPORT-SCHEMA.md` and
   `scripts/testing/test-report/**`. Do not rerun.
2. `05-mobile-device-cloud.md` Phase A/B only (org-shared `docs/testing/DEVICE-CLOUD.md` plus
   the operator-assisted BrowserStack spike in Podverse). Phase A docs/spike prep can start
   immediately; Phase B needs operator credentials/limits; no product adapter or workflow edit
   until Phase C. Disjoint from 02 and can run as a separate draft PR in parallel with 02.
   Status: Phase B ran 2026-12-24 and returned no-go at `tab-more` on Android; a bounded
   follow-up (Android first reusing APK #30, conditional one iOS internal build/run after
   Android passes) was approved. Follow-up Android passed 2026-12-25 once the mobile E2E API and
   test-assets were reachable through the tunnel (`/config` failure had shown a dev LogBox toast
   over the tab bar). iOS build #42 hit HTTP ATS (`http://bs-local.com:8081`), fixed by the
   internal-only `bs-local.com` exception in Podverse PR #1077 plus onboarding/URL-field flow
   fixes. Build #43 then hit ATS-blocked `ws://bs-local.com:8081` HMR/inspector WebSockets: lazy
   chunk `HMRClient.registerBundle` called `DevSettings.reload`, looping ~24 MB bundle downloads,
   and the cold bundle exceeded the 20s timeout. Metro with `EXPO_NO_METRO_LAZY=1` and
   `TIMEOUT_SLOWEST=120000` passed `hello-world` (86.2s test; API health ok). **Phase B returned
   go; Phase C/08b are unblocked** after plan 04 merges. Phase C is implemented in Podverse
   draft PR #1084 (issue #1082) pending live BrowserStack/OpenBao/EAS verification. Operator
   steps remain: store `EXPO_TOKEN` (OpenBao `secret/ci/podverse/providers/expo` key `token`),
   create the `develop`-restricted `pr-e2e` environment, verify real/staging OpenBao OIDC; keep
   plan draft PRs #89/#94 draft and unmerged.
3. [`08a-pr-e2e-selector-and-policy.md`](../../completed/org-ci-testing/08a-pr-e2e-selector-and-policy.md)
   (completed — org-shared #96, podverse #1031): org-shared `docs/testing/PR-ON-DEMAND-E2E.md` +
   `scripts/testing/e2e-select.*`; podverse `scripts/testing/e2e-manifest.json`,
   `scripts/ci/pr-e2e-command.*`, and local selector docs. No workflow or provider call.
   Files were disjoint from 02, 05 Phase A/B, and the OpenBao loader docs/scripts; merged before
   08b. Do not rerun. The 2026-12-25 trigger decision retires the `/e2e` PR-comment trigger and
   comment-auth parser path; the selector manifest/CLI continues to power local and manual
   dispatch runs.

The separate OpenBao plan sets can also proceed now: `openbao-platform` edits the cluster repo
and `openbao-browserstack` edits `scripts/testing/openbao-secrets.*` (disjoint from 02's
`scripts/testing/test-report/**`). Their workflow integration waits for 05 Phase C and 08b.
Any plan or PR in this set with a secret/credential step is not completed until OpenBao is
live, available, and functional; bootstrap GitHub environment secrets/local files do not
satisfy completion.

## Lane 2 — after 02 merges (parallel; disjoint files)

Each podverse branch sets the `org-shared` submodule pointer to the same merged org-shared
main commit containing plan 02; none edits org-shared files from a podverse-only branch.

4. [`03-podverse-smoke-deploy-gate.md`](../../completed/org-ci-testing/03-podverse-smoke-deploy-gate.md)
   (completed — podverse #1046): podverse `ci.yml`, `publish-staging.yml`, `publish-main.yml`,
   `scripts/testing/smoke-suite.json`, `scripts/ci/run-smoke.sh`, `package.json`, publish helper
   scripts, `docs/testing/SMOKE-GATE.md`. Do not rerun.
5. [`04-podverse-nightly-full-e2e.md`](../../completed/org-ci-testing/04-podverse-nightly-full-e2e.md)
   (completed — podverse #1043): podverse new `nightly-e2e.yml`, nightly scripts,
   `scripts/e2e-html-steps-reporter.ts`, `docs/testing/NIGHTLY-E2E.md`. Must not edit
   `ci.yml`, publish workflows, `package.json`, or smoke scripts; plan 03 owns those. Ran
   concurrently with 03. Do not rerun.

## Lane 3 — after 04 merges (parallel; coordinate only where noted)

6. [`06-test-triage-hermes-job.md`](../../completed/org-ci-testing/06-test-triage-hermes-job.md)
   (completed — org-shared #130, podverse-bots #8 merged): podverse-bots + org-shared
   `TEST-REPORTING.md` edit; reads smoke/nightly reports. Do not rerun.
7. `05-mobile-device-cloud.md` Phase C only after Phase B returns go and 04 is merged
   (provider adapter/manifest, nightly cloud mobile jobs, tests/docs). Do not edit 04-owned
   change-gate/report logic except the mobile job seam; do not edit 03-owned workflow files.
   Status: implemented in Podverse draft PR #1084 (issue #1082) pending live
   BrowserStack/OpenBao/EAS verification and merge before 08b.
8. `08b-pr-e2e-workflow-and-demo.md` after 03, 05 Phase C, and 08a (new `pr-e2e.yml` on manual
   `workflow_dispatch` only, ephemeral environment runner, sticky PR report/demo when PR number
   input supplied, `PR-E2E.md` workflow sections; `/e2e` comment trigger retired). Can run
   concurrently with 06.

## Lane 4 — rollout

9. `07-org-shared-rollout.md` (org-shared; after 02–06, 05 Phase C, 08a/08b, and OpenBao live,
   available, and functional with `openbao-platform` + `openbao-browserstack` merged and
   verified; no defer satisfies completion).

## Related plan sets (separate branches/PRs)

- `.llm/plans/active/openbao-platform/` — OpenBao server, TLS, storage, audit, operator access,
  and GitHub OIDC auth/policies; must be live, available, and functional before completion.
- `.llm/plans/active/openbao-browserstack/` — required loader/integration for BrowserStack API
  keys through OpenBao, with GitHub environment secret fallback only transitional.

## Operator-only checkpoints

- Labels from plan 01 are on org-shared main; apply/sync them if not already on GitHub:
  `./labels/sync-labels.sh --apply`.
- For 05 Phase A/B: confirm the OSS plan limits and provide BrowserStack API credentials to the
  spike environment without pasting keys. Bootstrap secrets may live in GitHub environment
  secrets (`pr-e2e`, `nightly-e2e`) or local Hermes only until OpenBao is live, available, and
  functional; populate `secret/ci/podverse/providers/browserstack`, verify OpenBao OIDC loading,
  and require OpenBao live/available/functional before marking plan 05/related PRs complete.
- Confirm OpenBao is live, available, and functional before merging/completing secret-bearing
  plans 05, 06, 07, 08b or their PRs; verify `bao status`, KV paths, OIDC role/policy, and
  redacted logs/artifacts. A mock, sealed, or deferred OpenBao does not satisfy completion.
- Confirm plan 08b's manual `workflow_dispatch` authorization (`admin`, `maintain`, or `write`
  repo permission; same-repo refs only) and `pr-e2e` environment restriction to `develop` before
  merging plan 08b. No `/e2e` PR-comment trigger or org-team comment-auth parser; sticky PR
  reporting applies only when a PR number input is supplied. Forks get no test secrets.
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
