# On-demand E2E rename and cutover

Status: implementation drafted in three open draft PRs; OpenBao role/policy and `on-demand-e2e`
GitHub environment/role variable applied and verified; PR merges, narrow dispatch verification, and
old-name cleanup pending.

Rename the manual-dispatch E2E workflow and every related internal identifier from `PR E2E` /
`pr-e2e` to **On-demand E2E** / `on-demand-e2e`. The workflow is manual `workflow_dispatch` only,
targets a same-repo PR or branch, and never triggers an EAS build; the old name implied automatic
PR E2E and is inaccurate.

Issues: [org-shared #140](https://github.com/podverse/org-shared/issues/140),
[podverse #1103](https://github.com/podverse/podverse/issues/1103),
[k.podcastdj.com #53](https://github.com/mitchdowney/k.podcastdj.com/issues/53).

## Requirement ledger

- **R1** "correct naming conventions" — Rename display, workflow file, scripts, docs, environment, artifacts, env vars, sticky marker, cache/local identifiers, and role references from `pr-e2e` to `on-demand-e2e`.
- **R2** "Also rename internals" — Rename OpenBao JWT role/policy, workflow_ref, optional secret path, and GitHub environment/variable names; keep old names live until cutover verification.
- **R3** "begin the renaming next" — Apply the new role/policy and GitHub environment, merge the three naming PRs, verify one narrow dispatch, then remove old names.

## Implementation PRs

| Step | Repo | PR | Scope | State |
| --- | --- | --- | --- | --- |
| 1 | podverse/podverse | [#1104](https://github.com/podverse/podverse/pull/1104) | Workflow `on-demand-e2e.yml`, docs, scripts, env/artifacts/env vars, sticky marker, `podverse-ci-on-demand-e2e` refs, tests | Draft; tests passed |
| 2 | podverse/org-shared | [#141](https://github.com/podverse/org-shared/pull/141) | Policy file `ON-DEMAND-E2E.md`, live docs/guidance/scripts refs, fixture default role | Draft; tests passed |
| 3 | mitchdowney/k.podcastdj.com | [#54](https://github.com/mitchdowney/k.podcastdj.com/pull/54) | OpenBao role/policy files, workflow_ref, secret path, `verify.sh`, docs | Draft; checks passed locally |

## Next step

Follow [01-cutover.md](01-cutover.md): the new OpenBao role/policy and GitHub environment/role
variable are applied and verified; merge the three PRs, verify one narrow `on-demand-e2e.yml`
dispatch, close the three issues, and clean up old `pr-e2e` environment/variable/role/policy names.

## Handoff

- **Done:** All code/docs/role-policy renames drafted in PRs #1104, #141, and #54; local tests, lint/Prettier, YAML/bash checks passed; issues #1103/#140/#53 open and linked.
- **Cutover prerequisites (verified 2026-12-26):** `configure.sh` and `verify.sh` passed from the k.podcastdj.com #54 branch over Tailscale; `podverse-ci-on-demand-e2e` role/policy exist and the JWT role is bound to `podverse/podverse/.github/workflows/on-demand-e2e.yml@refs/heads/develop` with repository/ref `podverse/podverse` / `refs/heads/develop`, 120s TTL/max TTL, and 1 use; old `podverse-ci-pr-e2e` policy/role remain. Protected GitHub environment `on-demand-e2e` in `podverse/podverse` is restricted to `develop` and has environment variable `OPENBAO_ROLE=podverse-ci-on-demand-e2e`; old `pr-e2e` environment/variable and repo variable `OPENBAO_PR_E2E_ROLE` remain untouched.
- **Next agent work:** Rebase if needed, re-run narrow checks, mark ready, and merge companion PRs in order k.podcastdj.com #54, org-shared #141, podverse #1104; verify one narrow `on-demand-e2e.yml` dispatch on `develop`; then clean up old names, close issues, and archive this plan.
- **Operator decisions:** Cutover timing/order confirmed 2026-12-26: apply the new OpenBao role/policy from the k.podcastdj.com #54 branch and verify it, then create/verify the `on-demand-e2e` GitHub environment/role variable; keep old `pr-e2e` names live and all three PRs draft until the next merge/cleanup prompt. No open decisions.
- **Operator actions:** Merge companion PRs k.podcastdj.com #54, org-shared #141, and podverse #1104; verify one narrow `on-demand-e2e.yml` dispatch, then delete old `pr-e2e` environment/`OPENBAO_PR_E2E_ROLE` variable and old `podverse-ci-pr-e2e` role/policy after verification.
- **Open questions and blockers:** New OpenBao role/policy and GitHub environment/variable are verified; old `pr-e2e` workflow remains live on `develop` until #1104 merges. Completion gate remains: one narrow `on-demand-e2e.yml` dispatch succeeds on `develop` with clean OIDC logs/artifacts; the plan is not complete until then.
