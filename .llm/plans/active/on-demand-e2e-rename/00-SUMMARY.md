# On-demand E2E rename and cutover

Status: implementation drafted in three open draft PRs; live environment/OpenBao cutover and verification pending.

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

Follow [01-cutover.md](01-cutover.md): apply the new role/policy and GitHub environment, merge the
three PRs, verify one narrow `on-demand-e2e.yml` dispatch, close the three issues, and clean up
old `pr-e2e` environment/variable/role/policy names.

## Handoff

- **Done:** All code/docs/role-policy renames drafted in PRs #1104, #141, and #54; local tests, lint/Prettier, YAML/bash checks passed; issues #1103/#140/#53 open and linked.
- **Next agent work:** After operator cutover prerequisites, verify one narrow dispatch on the new workflow, then update/close PRs and issues and clean up.
- **Operator decisions:** Confirm staging order and timing for the environment/role cutover (recommended in `01-cutover.md`).
- **Operator actions:** Apply OpenBao `configure.sh` over Tailscale, create the restricted `on-demand-e2e` GitHub environment and role variable, merge the three PRs, verify, then delete old `pr-e2e` environment/variable/role/policy.
- **Open questions and blockers:** Live workflow/role cutover cannot complete until the operator creates the new GitHub environment/variable and applies the new OpenBao policy/role; the old `pr-e2e` workflow remains live on `develop` until then.
