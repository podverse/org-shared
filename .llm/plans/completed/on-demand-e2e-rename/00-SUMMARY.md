# On-demand E2E rename and cutover

Status: completed 2026-12-26. All three naming PRs merged, one narrow `on-demand-e2e.yml`
dispatch verified on `develop`, old `pr-e2e` names removed, and issues closed. Plan archived to
`.llm/plans/completed/on-demand-e2e-rename/`; plan-only draft PR #150 stays draft and is never
merged.

Rename the manual-dispatch E2E workflow and every related internal identifier from `PR E2E` /
`pr-e2e` to **On-demand E2E** / `on-demand-e2e`. The workflow is manual `workflow_dispatch` only,
targets a same-repo PR or branch, and never triggers an EAS build; the old name implied automatic
PR E2E and is inaccurate.

Issues: [org-shared #140](https://github.com/podverse/org-shared/issues/140),
[podverse #1103](https://github.com/podverse/podverse/issues/1103),
[k.podcastdj.com #53](https://github.com/mitchdowney/k.podcastdj.com/issues/53).

## Requirement ledger

- **R1** "correct naming conventions" — Done 2026-12-26: renamed display, workflow file, scripts, docs, environment, artifacts, env vars, sticky marker, cache/local identifiers, and role references from `pr-e2e` to `on-demand-e2e`.
- **R2** "Also rename internals" — Done 2026-12-26: renamed OpenBao JWT role/policy, workflow_ref, optional secret path, and GitHub environment/variable names; old names stayed live until cutover verification.
- **R3** "begin the renaming next" — Done 2026-12-26: applied the new role/policy and GitHub environment, merged the three naming PRs, verified one narrow dispatch, then removed old names.

## Implementation PRs

| Step | Repo                        | PR                                                            | Scope                                                                                                                       | State                                             |
| ---- | --------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| 1    | podverse/podverse           | [#1104](https://github.com/podverse/podverse/pull/1104)       | Workflow `on-demand-e2e.yml`, docs, scripts, env/artifacts/env vars, sticky marker, `podverse-ci-on-demand-e2e` refs, tests | Merged `91d15aafed933b753025fe10475df7827963e1ce` |
| 2    | podverse/org-shared         | [#141](https://github.com/podverse/org-shared/pull/141)       | Policy file `ON-DEMAND-E2E.md`, live docs/guidance/scripts refs, fixture default role                                       | Merged `0cb6dde1b13f681d285f241d958b6238293d93ea` |
| 3    | mitchdowney/k.podcastdj.com | [#54](https://github.com/mitchdowney/k.podcastdj.com/pull/54) | OpenBao role/policy files, workflow_ref, secret path, `verify.sh`, docs                                                     | Merged `8bac6857cee57b8d321db5fc32bf69e644c344fc` |

## Completion

Follow [01-cutover.md](01-cutover.md): the new OpenBao role/policy and GitHub environment/role
variable were verified, the three PRs merged in cutover order, one narrow `on-demand-e2e.yml`
dispatch succeeded, old `pr-e2e` names were removed, and the three issues were closed with
verification notes.

## Handoff

- **Done:** Merged k.podcastdj.com #54, org-shared #141, and podverse #1104 in order; verified one narrow `on-demand-e2e.yml` dispatch on `develop`; removed old `pr-e2e` environment/variable/OpenBao role/policy; closed issues #1103/#140/#53; archived this plan set under `.llm/plans/completed/on-demand-e2e-rename/`.
- **Cutover verification (2026-12-26):** `configure.sh` and `verify.sh` passed; `podverse-ci-on-demand-e2e` is bound to `podverse/podverse/.github/workflows/on-demand-e2e.yml@refs/heads/develop` with repository/ref `podverse/podverse` / `refs/heads/develop`, 120s TTL/max TTL, and 1 use. Protected GitHub environment `on-demand-e2e` in `podverse/podverse` is restricted to `develop` with `OPENBAO_ROLE=podverse-ci-on-demand-e2e`.
- **Narrow checks:** Podverse 50/50 Node tests, ESLint `--max-warnings 0`, Prettier, YAML parse, `bash -n scripts/ci/run-on-demand-e2e.sh`, and `git diff --check` passed; org-shared 31/31 Node tests, guidance inventory, Prettier, and `git diff --check` passed; k.podcastdj.com `bash -n scripts/openbao/verify.sh`, JSON parse, Prettier, and `git diff --check` passed.
- **Dispatch verification:** https://github.com/podverse/podverse/actions/runs/51990752788 succeeded on `develop` with `ref=develop` and selector `mobile ios hello-world` (`mobile-ios`, `iPhone 17 Pro-26`, 1/1 passed). Logs show OpenBao OIDC with `podverse-ci-on-demand-e2e` loading 2 BrowserStack credentials via `oidc auth`, no fallback-secret path, artifacts `on-demand-e2e-context`, `on-demand-e2e-busy`, `on-demand-e2e-run`, and `on-demand-e2e-report`, and sticky marker `<!-- podverse-on-demand-e2e-sticky -->`.
- **Cleanup:** Deleted the old `pr-e2e` GitHub environment and `OPENBAO_PR_E2E_ROLE` repo variable; removed the old `podverse-ci-pr-e2e` OpenBao role and policy and verified both absent; `scripts/openbao/verify.sh` passes.
- **Operator decisions:** Cutover timing/order confirmed 2026-12-26: apply the new OpenBao role/policy and protect `on-demand-e2e` first; keep old `pr-e2e` names live and all three PRs draft until the merge/cleanup prompt. Plan-only PR #150 stays draft and is never merged. No open decisions.
- **Operator actions:** none.
- **Open questions and blockers:** none.
