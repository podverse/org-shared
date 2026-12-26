# 01 — On-demand E2E cutover and verification

Status: completed 2026-12-26. Use this order so the live `pr-e2e` workflow and OpenBao role keep
working until the replacement is ready.

## Prerequisites

- Operator has reviewed the three draft PRs:
  - [podverse #1104](https://github.com/podverse/podverse/pull/1104)
  - [org-shared #141](https://github.com/podverse/org-shared/pull/141)
  - [k.podcastdj.com #54](https://github.com/mitchdowney/k.podcastdj.com/pull/54)
- Tailscale/OpenBao cutover prerequisites from the completed #51 work are still healthy; never
  paste secret values into chat or git.

## Progress — 2026-12-26

- Operator confirmed cutover order/timing: apply the new OpenBao role/policy from the
  k.podcastdj.com #54 branch and verify it first, then create/verify the protected `on-demand-e2e`
  GitHub environment/role variable; keep old `pr-e2e` names live and all three PRs draft until the
  next merge/cleanup prompt.
- Step 2 applied and verified: `configure.sh` and `verify.sh` passed from the k.podcastdj.com #54
  branch over Tailscale; `podverse-ci-on-demand-e2e` policy/role exist and the JWT role is bound to
  `podverse/podverse/.github/workflows/on-demand-e2e.yml@refs/heads/develop` with repository/ref
  `podverse/podverse` / `refs/heads/develop`, 120s TTL/max TTL, and 1 use; old
  `podverse-ci-pr-e2e` policy/role remain.
- Step 3 applied and verified: protected environment `on-demand-e2e` in `podverse/podverse` has a
  custom deployment branch policy for `develop` only and environment variable
  `OPENBAO_ROLE=podverse-ci-on-demand-e2e`; old `pr-e2e` environment/variable and repo variable
  `OPENBAO_PR_E2E_ROLE` remain untouched.
- Completed: rebased not needed (all three PRs matched their trunk heads); narrow checks passed;
  merged k.podcastdj.com #54, org-shared #141, and podverse #1104 in order.
- Dispatch verification: `gh workflow run on-demand-e2e.yml --ref develop -f ref=develop -f selector="mobile ios hello-world"`
  succeeded as https://github.com/podverse/podverse/actions/runs/51990752788 (`mobile-ios`,
  `iPhone 17 Pro-26`, 1/1 passed). Logs show environment role `podverse-ci-on-demand-e2e`, 2
  BrowserStack credentials loaded via `oidc auth`, no fallback-secret path, `on-demand-e2e-*`
  artifacts, and no old `pr-e2e` names; the new sticky marker
  `<!-- podverse-on-demand-e2e-sticky -->` renders.
- Cleanup completed after verification: deleted old `pr-e2e` GitHub environment and
  `OPENBAO_PR_E2E_ROLE` repo variable; removed old `podverse-ci-pr-e2e` OpenBao role and policy
  and verified both absent; `scripts/openbao/verify.sh` passes.
- Issues podverse #1103, org-shared #140, and k.podcastdj.com #53 were closed with verification
  notes. Plan set archived to `.llm/plans/completed/on-demand-e2e-rename/`; plan-only draft PR
  #150 stays draft and is never merged.

## Steps

1. **Merge the OpenBao role/policy PR:** review and merge k.podcastdj.com #54. It only changes
   policy/role templates, `verify.sh`, and docs; it does not cut off the old role.
2. **Apply and verify OpenBao config over Tailscale:** from the k.podcastdj.com checkout:
   - `bash ./scripts/openbao/configure.sh`
   - `bash ./scripts/openbao/verify.sh`
     Confirm `podverse-ci-on-demand-e2e` policy/role exist with `workflow_ref`
     `podverse/podverse/.github/workflows/on-demand-e2e.yml@refs/heads/develop` and 2-minute/1-use
     TTL; keep `podverse-ci-pr-e2e` intact until verification completes.
3. **Create the new GitHub environment/variable:** create protected environment `on-demand-e2e`
   in `podverse/podverse` restricted to `develop` with `OPENBAO_ROLE=podverse-ci-on-demand-e2e`
   (or set repository variable `OPENBAO_ON_DEMAND_E2E_ROLE=podverse-ci-on-demand-e2e`). Do not
   delete `pr-e2e` or `OPENBAO_PR_E2E_ROLE` yet.
4. **Merge the docs and workflow PRs:** merge org-shared #141 and podverse #1104 (rebase first
   if either is behind its trunk). The automatic org-shared submodule sync will update Podverse's
   pointer to the merged org-shared docs.
5. **Verify one narrow dispatch:** in `podverse/podverse` on `develop`, dispatch
   `gh workflow run on-demand-e2e.yml --ref develop -f ref=develop -f selector="mobile ios hello-world"`.
   Confirm:
   - `on-demand-e2e` environment is used and OIDC loads BrowserStack/Expo through
     `podverse-ci-on-demand-e2e`;
   - logs/artifacts are clean with no fallback secrets;
   - artifacts are named `on-demand-e2e-*` and the new sticky marker is used for PR-number
     dispatches;
   - no stale `pr-e2e` workflow/role is required.
6. **Clean up old names:** delete the old `pr-e2e` GitHub environment and
   `OPENBAO_PR_E2E_ROLE` variable, remove the old `podverse-ci-pr-e2e` OpenBao policy/role after
   confirming no old workflow uses it, and optionally remove old `pr-e2e` sticky comments from
   PRs (the new hidden marker creates a new comment).
7. **Close issues and archive this plan:** close podverse #1103, org-shared #140, and
   k.podcastdj.com #53 with verification notes; move this plan set to
   `.llm/plans/completed/on-demand-e2e-rename/`. Keep the plan-only draft PR #150 open as a draft
   and never merge it.

## Verification

- `node --test scripts/ci/on-demand-e2e-command.test.mjs scripts/ci/on-demand-e2e-comment.test.mjs scripts/ci/on-demand-e2e-context.test.mjs scripts/ci/publish-on-demand-demo.test.mjs scripts/ci/device-cloud.test.mjs` in Podverse.
- `node --test scripts/testing/e2e-select.test.mjs scripts/testing/openbao-secrets.test.mjs scripts/testing/openbao-provider-wrapper.test.mjs scripts/testing/test-report/report.test.mjs` in org-shared.
- `bash -n scripts/ci/run-on-demand-e2e.sh` and `bash -n scripts/openbao/verify.sh`.
- One narrow `on-demand-e2e.yml` dispatch succeeds on `develop` with clean OIDC logs/artifacts.
