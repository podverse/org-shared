# Execution order

One agent per plan, one branch/worktree per plan, PRs into the target repo trunk. Do not run
plans that edit the same repo files concurrently.

## Wave 1 — org-shared policy and shared report tooling

1. `01-define-test-tiers.md` (org-shared)
2. `02-shared-test-report-contract.md` (org-shared; after 01)

## Wave 2 — Podverse smoke and nightly

Run sequentially because both edit Podverse CI/testing files:

3. `03-podverse-smoke-deploy-gate.md` (podverse; after 01, 02)
4. `04-podverse-nightly-full-e2e.md` (podverse; after 01, 02)

## Wave 3 — device cloud and triage

5. `05-mobile-device-cloud.md` (org-shared doc + podverse spike/adapter; after 01, 04)
6. `06-test-triage-hermes-job.md` (podverse-bots + org-shared edits; after 02, 04; coordinate
   with 05 if both touch org-shared docs)

## Wave 4 — rollout docs

7. `07-org-shared-rollout.md` (org-shared; after 01–06)

## Operator-only checkpoints

- Apply org-shared labels after plan 01 merges: `./labels/sync-labels.sh --apply`.
- Store BrowserStack API keys from the confirmed OSS plan as GitHub secrets only after plan
  05's spike; never paste keys. No BrowserStack application or purchase is needed.
- Create/install the CI triage GitHub App, place its private key on the Hermes computer, and
  create the Element room/profile after plan 06 is ready.
- Update branch protection/rulesets only for required check names already produced by a green
  workflow; verify with `gh api repos/<owner>/<repo>/rules/branches/<branch>`.
