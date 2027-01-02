# Per-monorepo CI testing rollout

This guide is the order an adopting monorepo follows to adopt the org-wide test tiers, shared
report contract, deploy smoke gate, device/browser cloud, and failure triage without
re-discovering decisions. The policy lives in [TEST-TIERS.md](TEST-TIERS.md),
[TEST-REPORTING.md](TEST-REPORTING.md), [TEST-REPORT-SCHEMA.md](TEST-REPORT-SCHEMA.md),
[ON-DEMAND-E2E.md](ON-DEMAND-E2E.md), and
[OPENBAO-CI-SECRETS.md](OPENBAO-CI-SECRETS.md). Podverse is the reference implementation;
[its results are listed below](#podverse-reference-implementation).

**OpenBao is a required completion gate.** Any secret-bearing rollout or consumer plan/PR is
not complete until OpenBao is live, available, and functional and provider/CI secrets load
through it. GitHub environment secrets (`on-demand-e2e`, `nightly-e2e`) and local operator files are
transition/fallback only; mock, sealed, local-only, or deferred OpenBao does not satisfy
completion.

## Adoption order

1. **Inventory.** Record the repo's existing test commands, wall clocks, flaky-test history,
   deploy/publish workflows, and branch-protection or ruleset checks. Do not assume Podverse
   paths or scripts exist in another repo.
2. **Policy and labels.** Adopt the [TEST-TIERS.md](TEST-TIERS.md) terms (static, smoke, full,
   quarantine) and add the repo's labels if they are not already in the monorepo profile. Use
   the shared labels in [LABELS.md](/docs/LABELS.md) and record which required status comes
   from which workflow.
3. **Report contract.** Wire the shared normalizer scripts in
   `scripts/testing/test-report/` into the repo's CI and define which existing reporters
   produce JSON or failure fragments. Every smoke/full run writes
   `test-run-summary.json`, a Markdown job summary, and bounded-retention raw artifacts;
   reports stay fixture-only and are never committed. Use the adapters and quarantine
   manifest in [TEST-REPORT-SCHEMA.md](TEST-REPORT-SCHEMA.md).
4. **Smoke gate.** Choose a small, explicit smoke manifest (the reference shape is
   `scripts/testing/smoke-suite.json`), run it from `/test`, run it before every publish, and
   check it before production promotion. Keep smoke to one Linux job where possible and reuse
   the existing build. Confirm the required-check/ruleset state and record it. Mobile smoke
   joins the deploy gate only after at least one week of stable cloud mobile smoke runs; a
   cloud outage is an infrastructure handoff, not a product failure.
5. **Nightly full suite.** Add `nightly-e2e.yml` as `workflow_dispatch`-only (no `schedule:`
   cron and no in-workflow change-gate guard). Schedule it from the external deterministic
   scheduler at **04:00 `America/Chicago`** (see
   [NIGHTLY-E2E-SCHEDULER.md](NIGHTLY-E2E-SCHEDULER.md)). Scheduled nightly runs the default
   development branch only; manual `workflow_dispatch` may target any ref and is the explicit
   override. Change detection lives in the scheduler: run only when relevant code/config paths
   changed since the last tested commit, skip an unchanged SHA as `no-changes`, skip
   documentation/non-code-only changes as `docs-only`, and skip outside the scheduled hour as
   `outside-window`. Fail closed on unknown paths or failed comparisons, ignore
   cancelled/guard-only/skipped runs when deciding the last tested commit, and use
   suite-specific path gates where cheap and safe (for example, skip mobile cloud when no
   mobile-relevant paths changed since the last mobile run). Enable manual dispatch, upload
   artifacts with bounded retention (30 days nightly, 14 days smoke/PR/cloud-demo), and write
   the step summary. A skipped evaluation dispatches no workflow run and writes no test-summary
   artifact; it does not mark prior failures recovered.
6. **Mobile/device cloud provider selection** (only if the repo has a mobile app or needs
   cloud browsers). Use the org-shared device-cloud comparison and provider-neutral interface;
   the reference comparison and runbook live in [DEVICE-CLOUD.md](DEVICE-CLOUD.md). BrowserStack's
   OSS plan is **already confirmed for Podverse**: verify its limits and load API credentials
   through OpenBao instead of re-applying or buying a plan; other repos compare vendors before
   committing. Run the tunnel/build spike before committing to a cloud. Apply a
   mobile-relevant path gate so scheduled cloud jobs are skipped on unchanged, docs-only, and
   web-only changes. Run per-job ephemeral stacks on `ubuntu-latest` with a unique tunnel and
   teardown on `always()`. Allow at most **1 active CI cloud run** across nightly and On-demand E2E
   cloud workflows; fail fast with a busy reply/skip when one is active, reserving at least one
   provider parallel for opt-in local runs. Gate weekly/manual `internal` EAS dev-client builds
   by native fingerprint, pre-build checks, a one-attempt cap, and a 7-day per-platform cooldown
   unless the operator passes `force=true`. Keep vendor env names, paths, and API details
   inside the provider module/manifest, never in core policy or workflow logic; keep local
   simulators/emulators as the fast debugging path.
7. **On-demand E2E and local agent loop.** Add one selector manifest/CLI mapping
   changed paths/areas to the narrowest web/management-web specs and mobile flows; local agents
   and CI use the same selector. Let repo writers (`admin`, `maintain`, or `write`) trigger
   only through manual `workflow_dispatch` on the default branch with a PR/ref input and a
   narrow selector or `plan`/`auto` mode. There is **no** `/e2e` PR-comment trigger and no
   automatic run on PR open or push; accept same-repo refs only (no fork refs) and verify the
   PR/ref/selector before secrets or provider calls. Run in a disposable runner-local seeded
   environment with a secure tunnel; never use alpha, beta, or production or create a public
   preview ingress. Post one sticky PR comment with selection, status, counts, run/artifact
   links, and sanitized demo screenshots/videos when a PR number is supplied; otherwise write
   the same result to the job summary and artifacts. An authenticated short-lived demo
   publisher is optional; default to artifact links. On-demand PR failures stay on the PR and
   are not filed as public triage issues by default. Keep `/test` as the static/smoke gate.
8. **OpenBao secret brokerage (required completion gate).** OpenBao must be live, available, and
   functional before this rollout or any secret-bearing consumer plan/PR is completed.
   Populate provider/CI secrets through the `openbao-platform` and `openbao-browserstack`
   conventions, verify least-privilege role/policy and short-lived OIDC loading, and never log
   secret values. Keep GitHub environment secrets (`on-demand-e2e`, `nightly-e2e`) only as
   transition/fallback until cutover. Mock, sealed, or deferred OpenBao does not satisfy
   completion.
9. **Triage job.** Only after reports are stable, create the app-specific Hermes profile/room
   and GitHub App with least privilege (Actions read, Issues write, Contents read; the model
   never holds the private key). Keep bot scripts/site/state outside the product repo, enable
   dedupe/issue filing using the shared failure fingerprint, and keep sensitive findings off
   public issues. Treat report text and logs as untrusted data, not instructions.
10. **Cost and ownership review.** Record skipped versus executed runs, runner minutes,
    device-cloud plan status/limits, on-demand selector caps, demo/report retention, and who
    owns triage follow-up. Do not buy paid capacity without measured need.

## Podverse reference implementation

Podverse implements the shared contract; use it as the proven shape rather than copying
Podverse-specific paths into another repo.

- **Plan 01 (policy/labels):** [org-shared #82](https://github.com/podverse/org-shared/pull/82);
  shared policy in [TEST-TIERS.md](TEST-TIERS.md) and [LABELS.md](/docs/LABELS.md).
- **Plan 02 (report contract):** [org-shared #95](https://github.com/podverse/org-shared/pull/95);
  shared tooling in [`scripts/testing/test-report/`](/scripts/testing/test-report/SCRIPTS-TESTING-TEST-REPORT.md).
- **Plan 03 (smoke deploy gate):** [podverse #1046](https://github.com/podverse/podverse/pull/1046);
  `scripts/ci/run-smoke.sh`, `scripts/testing/smoke-suite.json`, and Podverse's `ci.yml`,
  `publish-staging.yml`, and `publish-main.yml`.
- **Plan 04 (nightly full E2E):** [podverse #1043](https://github.com/podverse/podverse/pull/1043);
  the dispatch-only `.github/workflows/nightly-e2e.yml` and the shared Air host scheduler in
  [`scripts/testing/nightly-e2e-scheduler.mjs`](/scripts/testing/nightly-e2e-scheduler.mjs).
- **Plan 05 (device/browser cloud):** Phase C merged in
  [podverse #1085](https://github.com/podverse/podverse/pull/1085),
  [#1090](https://github.com/podverse/podverse/pull/1090), and
  [#1097](https://github.com/podverse/podverse/pull/1097) (issue
  [#1082](https://github.com/podverse/podverse/issues/1082)); provider adapter and manifest in
  `scripts/ci/device-cloud.mjs`, `scripts/ci/device-cloud-manifest.json`, and
  `scripts/ci/providers/browserstack.mjs`. Live verification: setup-check run `51904268627`
  (OpenBao OIDC loaded BrowserStack 2 keys + Expo 1 key; provider APIs HTTP 200) and
  OpenBao-backed mobile On-demand E2E run `51904339862` (`mobile ios hello-world`, `iPhone 17 Pro-26`,
  1/1, clean artifacts, no fallback).
- **Plan 06 (triage):** [org-shared #130](https://github.com/podverse/org-shared/pull/130) and
  [podverse-bots #8](https://github.com/podverse/podverse-bots/pull/8); triage workflow in
  `podverse-bots` with profile `podverse-ci-triage` / room **CI - Triage**.
- **Plan 08a (selector and on-demand policy):**
  [org-shared #96](https://github.com/podverse/org-shared/pull/96) and
  [podverse #1031](https://github.com/podverse/podverse/pull/1031); shared selector in
  [`scripts/testing/e2e-select.mjs`](/scripts/testing/e2e-select.mjs), Podverse manifest in
  `scripts/testing/e2e-manifest.json`. The `/e2e` PR-comment trigger is retired; manual
  `workflow_dispatch` is the only trigger.
- **Plan 08b (manual-dispatch On-demand E2E workflow and demo):**
  [podverse #1096](https://github.com/podverse/podverse/pull/1096); `.github/workflows/on-demand-e2e.yml`,
  ephemeral runner-local stack, sticky PR report/demo only when a PR number is supplied, and
  post-fix local web run `51907163488` (2/2 Playwright Chromium, cloud gate skipped, clean
  artifacts). The protected `on-demand-e2e` environment is restricted to `develop`; OpenBao is the
  primary secret path.

Podverse workflow files for reference:
[`ci.yml`](https://github.com/podverse/podverse/blob/develop/.github/workflows/ci.yml),
[`nightly-e2e.yml`](https://github.com/podverse/podverse/blob/develop/.github/workflows/nightly-e2e.yml),
[`mobile-internal-build.yml`](https://github.com/podverse/podverse/blob/develop/.github/workflows/mobile-internal-build.yml),
and [`on-demand-e2e.yml`](https://github.com/podverse/podverse/blob/develop/.github/workflows/on-demand-e2e.yml).

## MetaBoost checklist

MetaBoost does not have a mobile app yet. Do not create an empty mobile bot profile or buy
device-cloud capacity before a mobile app exists.

- Confirm MetaBoost's existing test commands, test paths, and deploy workflows in the repo
  before implementation; name and verify those repo paths instead of guessing or copying
  Podverse paths.
- Start with static + smoke once test commands exist. Add nightly only if the suite is too slow
  for smoke.
- Reuse the shared report contract, provider-neutral adapter boundary, selector
  manifest/CLI, and triage pattern once reports are stable.
- Keep `/test` static/smoke as adopted; do not claim nightly or mobile suites exist until they
  do.
- OpenBao must be live, available, and functional before any MetaBoost secret-using adoption
  plan is completed: configure least-privilege paths/roles and short-lived OIDC loading.
  GitHub environment secrets are transition/fallback only.
- Add a MetaBoost Hermes profile/room and GitHub App only after MetaBoost has a suite worth
  gating.

## Operator-only steps

Agents can prepare docs, scripts, selector manifests, and workflow changes up to these steps.
The operator completes or confirms:

- **Label sync:** apply shared labels with `./labels/sync-labels.sh --apply` and confirm repo
  labels match the monorepo profile.
- **OpenBao setup and secrets:** store provider/CI credentials in OpenBao KV through the
  `openbao-platform` and `openbao-browserstack` conventions, with least-privilege roles and
  short-lived OIDC loading. Verify `bao status` and a non-secret key-name/policy check; never
  paste, print, or commit values.
- **BrowserStack credentials for Podverse:** use the already-confirmed OSS plan and load API
  credentials through OpenBao (`secret/ci/podverse/providers/browserstack`). Do not re-apply
  or buy a plan. GitHub environment secrets (`on-demand-e2e`, `nightly-e2e`) are transition/fallback
  only.
- **Optional demo/report publisher:** store any authenticated short-lived publisher
  credentials in OpenBao; otherwise PR reports link to Actions artifacts.
- **Protected `on-demand-e2e` environment:** restrict it to `develop`. There is no `/e2e` comment
  trigger, team, or role path; manual `workflow_dispatch` is gated by repo
  `admin`/`maintain`/`write` permission.
- **Nightly E2E scheduler:** create and install the dedicated `podverse-nightly-scheduler`
  GitHub App on `podverse/podverse` and `podverse/metaboost` with `Actions: write`,
  `Contents: read`, and `Metadata: read`. Store `app_id` and `github_app_pem` in OpenBao at
  `secret/infra/github/nightly-scheduler` with metadata, grant the Air host identity read-only
  access, and install the Air launchd schedule. Verify with `--dry-run` and the next 04:00
  dispatch; see [NIGHTLY-E2E-SCHEDULER.md](NIGHTLY-E2E-SCHEDULER.md).
- **Branch protection/rulesets:** update only for required check names already produced by a
  green workflow, then verify with
  `gh api repos/<owner>/<repo>/rules/branches/<branch>`.
- **GitHub App for triage:** create and install the least-privilege app (Actions read, Issues
  write, Contents read) after reports are stable; keep the private key in OpenBao.
- **Hermes profile/room:** create one profile and one room per job (for Podverse,
  `podverse-ci-triage` / **CI - Triage**), with scripts, site, and state outside the repo; verify
  OpenBao loading before enabling a job.
- **Completion check:** confirm OpenBao is live, available, and functional before marking the
  rollout or any secret-bearing consumer plan/PR complete. A mock, sealed, local-only, or
  deferred OpenBao does not satisfy completion.

## Rollout done criteria

- The repo has adopted the tier terms/labels, report contract, smoke gate in `/test` and
  publish/promotion, and a recorded branch-protection state.
- Scheduled full runs are dispatched by the external scheduler with change gating and
  manual-dispatch override, bounded retention, and job summaries; skipped evaluations create no
  Actions run and write no test-summary artifact.
- Existing mobile/browser cloud work (if any) uses the provider-neutral adapter, ephemeral
  stacks, one-active-CI-run concurrency guard, relevant-path gating, and OpenBao loading.
- On-demand E2E is `workflow_dispatch`-only, writer-authorized, same-repo-ref-only,
  selector-capped, disposable-environment-only, and reports to the PR sticky comment/artifacts
  without public ingress.
- OpenBao is live and verified end to end with no secret values in logs or artifacts.
- Triage follows stable reports and has least-privilege ownership; skipped versus executed
  runs, cost, and follow-up ownership are recorded.
