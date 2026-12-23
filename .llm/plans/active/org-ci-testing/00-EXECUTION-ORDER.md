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

5. `05-mobile-device-cloud.md` (org-shared doc + podverse spike/provider adapter; after 01, 04)
6. `06-test-triage-hermes-job.md` (podverse-bots + org-shared edits; after 02, 04; coordinate
   with 05 if both touch org-shared docs)

## Wave 4 — on-demand PR E2E

7. `08-pr-on-demand-browser-e2e.md` (org-shared + podverse; after 02, 03, 05; coordinate with
   05 on the provider adapter and with 04 on report/demo conventions)

## Wave 5 — rollout docs

8. `07-org-shared-rollout.md` (org-shared; after 01–06, 08)

## Related plan sets (separate branches/PRs)

OpenBao and BrowserStack secret work is split so it can proceed in parallel with this set:

- `.llm/plans/active/openbao-platform/` — OpenBao server, TLS, storage, audit, operator access,
  and GitHub OIDC auth/policies.
- `.llm/plans/active/openbao-browserstack/` — optional BrowserStack API key loader/integration
  through OpenBao with GitHub environment secret fallback.

## Operator-only checkpoints

- Apply org-shared labels after plan 01 merges: `./labels/sync-labels.sh --apply`.
- Store BrowserStack API keys from the confirmed OSS plan as GitHub environment secrets
  (`pr-e2e`, `nightly-e2e`) only after plan 05's spike; never paste keys. No BrowserStack
  application or purchase is needed.
- Confirm the PR E2E triggering team/role and repository environment restrictions for `pr-e2e`
  before merging plan 08. Same-repo PR branches are the initial supported path; forks are not
  given test secrets.
- Optionally configure an authenticated short-lived demo/report publisher for PR E2E; otherwise
  PR comments link to Actions artifacts and job summaries.
- Create/install the CI triage GitHub App, place its private key on the Hermes computer, and
  create the Element room/profile after plan 06 is ready.
- Update branch protection/rulesets only for required check names already produced by a green
  workflow; verify with `gh api repos/<owner>/<repo>/rules/branches/<branch>`.
