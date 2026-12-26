# 07 — Org rollout and reusable adoption guide

**Repo:** org-shared · **Covers:** R2, R11 · **Depends on:** 02–06, 05 Phase C, 08a/08b, and
OpenBao live, available, and functional with `openbao-platform` and `openbao-browserstack`
verified (plan 01 is merged). **Status (2026-12-26): complete.** Plans 02/03/04/05/06/08a/08b and
the OpenBao plan sets are complete; live OIDC verification passed via setup-check `51904268627`
and mobile PR E2E `51904339862`, and post-fix local web run `51907163488` passed 2/2 with clean
artifacts. Plan 07 rollout docs/guidance merged in org-shared #143
(`docs/testing/ADOPTION.md`, `docs/testing/TEST-TIERS.md`, the `ci-test-command` skill edit, and
the README testing pointer); verification passed `node agent-tools/guidance-inventory/check.mjs`
(14 pre-existing warnings, 0 failures), `node --test scripts/testing/test-report/report.test.mjs
scripts/testing/e2e-select.test.mjs` (17/17), Prettier, and `git diff --check`. All plans in
this set are complete and archived under `completed/org-ci-testing/`.

## Goal

Package the proven Podverse setup so another monorepo can adopt the same tiers, report
contract, deploy gate, device-cloud choice, and Hermes triage without re-discovering decisions.
Update shared LLM guidance that currently says E2E stays out of CI. Do not edit MetaBoost's
product workflows until it has a suite worth gating.

## Files

- `docs/testing/ADOPTION.md` (new — step-by-step per-monorepo rollout)
- `llm/skills/ci-test-command/SKILL.md` (edit — describe the smoke tier and nightly suites once
  adopted; keep `/test` gate rules accurate)
- `docs/testing/TEST-TIERS.md` (edit — link adoption guide and Podverse reference, document
  nightly change gating, docs-only/no-change skips, on-demand PR verification boundaries, and
  the provider-neutral device/browser cloud)
- `README.md` (edit — point to the testing docs if the repo's doc index expects it)

## Adoption guide contents

Document the order a monorepo follows:

1. **Inventory** existing test commands, wall clocks, flaky history, and deploy workflows.
2. **Policy** — adopt `TEST-TIERS.md` terms and add the repo's labels if not already in the
   monorepo profile.
3. **Report contract** — wire the org-shared normalizer scripts into the repo's CI and define
   which existing reporters produce JSON/failure fragments.
4. **Smoke gate** — choose a small explicit manifest, run it in `/test`, run it before publish,
   and check it before production promotion. Record the branch-protection/required-check state.
5. **Nightly full suite** — schedule at 04:00 `America/Chicago` via the dual-UTC-cron guard,
   add change detection (run only when relevant code/config paths changed since the last tested
   commit; skip unchanged SHA and docs-only changes), make manual dispatch the explicit
   override, enable manual dispatch, upload artifacts with bounded retention, and write the
   step summary.
6. **Mobile/device cloud provider selection** (only if the repo has a mobile app or needs cloud
   browsers) — use the org-shared device-cloud comparison and provider-neutral interface;
   BrowserStack's OSS plan is already confirmed for Podverse, so configure API credentials and
   verify plan limits instead of re-applying; run the tunnel/build spike before committing;
   apply a mobile-relevant path gate so scheduled cloud jobs are skipped on unchanged,
   docs-only, and web-only changes; run per-job ephemeral stacks on `ubuntu-latest`, enforce
   max 1 active CI cloud run with fail-fast busy replies/skips (reserving at least 1 parallel
   for opt-in local runs), gate weekly/manual `internal` dev-client builds by native
   fingerprint + pre-build checks + 1-attempt cap + 7-day cooldown, and keep vendor details
   inside the provider module.
7. **Manual PR verification and local agent loop** — add a selector manifest/CLI mapping
   changed paths/areas to the narrowest web specs and mobile flows; let repo writers
   (`admin`/`maintain`/`write`) trigger only via manual `workflow_dispatch` on the default
   branch with a PR/ref and narrow selector (no `/e2e` PR-comment trigger, no auto-run on
   open/push, no fork refs); run in a disposable runner-local seeded environment with a secure
   tunnel (never alpha/beta/prod or public preview ingress); keep one sticky PR comment with
   status, run/report links, and sanitized demo screenshots/videos when a PR number is supplied
   (otherwise job summary/artifacts); optional authenticated short-lived demo publisher.
   On-demand PR failures stay on the PR, not public triage issues by default.
8. **OpenBao secret brokerage (required completion gate)** — OpenBao must be live, available,
   and functional before this rollout or any secret-bearing consumer plan/PR is completed.
   Populate provider/CI secrets through the `openbao-platform` and `openbao-browserstack`
   conventions and verify role/policy/short-lived OIDC loading; keep GitHub environment
   secrets (`pr-e2e`, `nightly-e2e`) only as transition/fallback until cutover, and never log
   secret values. Mock, sealed, or deferred OpenBao does not satisfy completion.
9. **Triage job** — only after reports are stable, create the app-specific Hermes profile/room
   and GitHub App with least privilege, add bot scripts/site/state outside repo, and enable
   dedupe/issue filing.
10. **Cost/ownership review** — record skipped versus executed runs, runner minutes,
    BrowserStack plan status/limits, on-demand selection caps, demo artifact retention, and who
    owns triage follow-up.

Include a **MetaBoost checklist**: no mobile-app testing yet; start with static + smoke once
test commands exist, add nightly if the suite is too slow for smoke; reuse the report contract,
provider-neutral adapter boundary, selector manifest, and triage pattern; do not create an
empty mobile bot profile or buy device-cloud capacity before a mobile app exists; OpenBao must
be live, available, and functional before a MetaBoost secret-using adoption plan is completed
(configure least-privilege paths/roles; GitHub environment secrets only transitional). If
MetaBoost has existing tests, name the repo paths to verify before implementation rather than
guessing.

Include **operator-only steps** clearly separated: label sync (`./labels/sync-labels.sh
--apply`), GitHub App creation/installation, OpenBao KV setup/secret storage, BrowserStack API
credentials for the already-confirmed Podverse OSS plan loaded through OpenBao (GitHub
environment secrets only as transition/fallback), optional authenticated demo/report publisher
credentials stored in OpenBao, protected GitHub environment `pr-e2e` restricted to `develop`
(no `/e2e` comment-trigger team/role; manual dispatch is gated by repo `admin`/`maintain`/
`write`), branch protection/ruleset updates, and Hermes profile/room setup. Agents
can prepare docs, scripts, and workflow changes up to those steps. Confirm OpenBao is live,
available, and functional before marking the rollout complete.

## Shared guidance edit

Update `llm/skills/ci-test-command/SKILL.md` to say:

- `/test` remains writer-only and not run automatically on every PR.
- Podverse `/test` includes the smoke tier once plan 03 lands; full Playwright/Maestro stay
  nightly/dispatch and non-blocking.
- Nightly full suites and cloud mobile runs are change-gated: unchanged, docs-only, and
  irrelevant-suite scheduled runs skip; manual dispatch is the explicit override.
- PR/branch E2E is manual `workflow_dispatch` only (not `/e2e` comments and not automatic on
  open/push): repo `admin`/`maintain`/`write` permission, same-repo refs only, explicit narrow
  selector/auto selection, disposable env + tunnel, and a sticky PR report/demo when a PR
  number is supplied. Never ask users to paste vendor secrets.
- Device/browser cloud calls go through the provider adapter; do not hardcode BrowserStack in
  policy or product workflow logic. OpenBao secret brokerage is required for completion:
  secret-bearing plans/PRs are not complete until OpenBao is live, available, and functional
  and provider/CI secrets load through it; GitHub environment secrets are transition-only
  fallback.
- Do not comment `/test` after opening a PR; agents do not trigger reruns.
- MetaBoost remains `/test` static/smoke as adopted; do not claim nightly/mobile exist until they
  do.

Keep both org-shared `llm/skills/ci-test-command/SKILL.md` and any consumer pointers consistent.

## Verification

From the org-shared worktree root:

```bash
node agent-tools/guidance-inventory/check.mjs
node --test scripts/testing/test-report/report.test.mjs scripts/testing/e2e-select.test.mjs
```

After merge, the operator updates the org-shared submodule pointer in consumers that need the
new shared skill text, using each consumer's normal PR process. Do not push protected branches.

## Done when

- `docs/testing/ADOPTION.md` and updated `/test` guidance are on org-shared `main`.
- Podverse is named as the reference implementation with links to plans 02–06, 05 Phase C,
  and 08a/08b results (plan 01 is already in the shared policy docs).
- MetaBoost has a clear no-guess checklist for future adoption, including the provider-neutral
  adapter, on-demand PR loop, and required OpenBao completion gate (live, available, and
  functional before secret-using adoption completes).
- OpenBao is live, available, and functional; secret-bearing rollout/consumer plans and PRs
  are not completed on fallback-only or deferred setup.
