# 07 — Org rollout and reusable adoption guide

**Repo:** org-shared · **Covers:** R2, R11 · **Depends on:** 01–06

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
  nightly change gating and docs-only/no-change skips)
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
6. **Mobile provider selection** (only if the repo has a mobile app) — use the org-shared
   device-cloud comparison; BrowserStack's OSS plan is already confirmed for Podverse, so
   configure API credentials and verify plan limits instead of re-applying; run the
   tunnel/build spike before committing; apply a mobile-relevant path gate so cloud jobs are
   skipped on unchanged, docs-only, and web-only changes; keep mobile cloud usage bounded to
   measured CI runs.
7. **Triage job** — only after reports are stable, create the app-specific Hermes profile/room
   and GitHub App with least privilege, add bot scripts/site/state outside repo, and enable
   dedupe/issue filing.
8. **Cost/ownership review** — record skipped versus executed runs, runner minutes,
   BrowserStack plan status/limits, and who owns triage follow-up.

Include a **MetaBoost checklist**: no mobile-app testing yet; start with static + smoke once
test commands exist, add nightly if the suite is too slow for smoke; reuse the report contract
and triage pattern; do not create an empty mobile bot profile or buy device-cloud capacity
before a mobile app exists. If MetaBoost has existing tests, name the repo paths to verify
before implementation rather than guessing.

Include **operator-only steps** clearly separated: label sync (`./labels/sync-labels.sh
--apply`), GitHub App creation/installation, secret storage, BrowserStack API credentials for
the already-confirmed Podverse OSS plan, branch protection/ruleset updates, and Hermes
profile/room setup. Agents can prepare docs, scripts, and workflow changes up to those steps.

## Shared guidance edit

Update `llm/skills/ci-test-command/SKILL.md` to say:

- `/test` remains writer-only and not run automatically on every PR.
- Podverse `/test` includes the smoke tier once plan 03 lands; full Playwright/Maestro stay
  nightly/dispatch and non-blocking.
- Nightly full suites and cloud mobile runs are change-gated: unchanged, docs-only, and
  irrelevant-suite scheduled runs skip; manual dispatch is the explicit override.
- Do not comment `/test` after opening a PR; agents do not trigger reruns.
- MetaBoost remains `/test` static/smoke as adopted; do not claim nightly/mobile exist until they
  do.

Keep both org-shared `llm/skills/ci-test-command/SKILL.md` and any consumer pointers consistent.

## Verification

From the org-shared worktree root:

```bash
node agent-tools/guidance-inventory/check.mjs
node --test scripts/testing/test-report/report.test.mjs
```

After merge, the operator updates the org-shared submodule pointer in consumers that need the
new shared skill text, using each consumer's normal PR process. Do not push protected branches.

## Done when

- `docs/testing/ADOPTION.md` and updated `/test` guidance are on org-shared `main`.
- Podverse is named as the reference implementation with links to plans 01–06 results.
- MetaBoost has a clear no-guess checklist for future adoption.
