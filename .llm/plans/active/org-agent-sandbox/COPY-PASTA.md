# COPY-PASTA Prompts: Org-Wide Containerized Agent Sandbox

Prompts 01–06 are already implemented, merged, or in open PRs; do not run them as fresh-branch
prompts. Current status (2026-12-30):

- Plan 03 is complete: policy/consumer adoption and docs cleanup merged (`#205`, `#327` `4c66220`,
  `#329` `cdb524f2`, `#331` `7de668c` on org-shared `main`); final lockdown/live verification gate
  evidence is in closed `#204`; the OpenBao workstation-role plan set is archived under
  `.llm/plans/completed/openbao-workstation-roles/` after `#268` closed without merge with a
  completion comment.
- Plan 04 is implemented in open draft PR `podverse/org-shared#221` (issue `#216`, head
  `7ccc13e`, `check` passing, `blocked` label, `mergeStateStatus` `DIRTY`/`CONFLICTING` against
  current `main` `7de668c` after `#331`); earlier conflicts with `main` were resolved and wording
  is aligned to the per-person `workstation-<handle>` / `org-sandbox-broker-<handle>` flow. The
  only remaining blocker is operator-only live cloud rollout/smoke verification, not a fresh
  Prompt 04 branch, with a future refresh needed before merge.
- Plan 05 implementation merged in `podverse/bots#57` and `podverse/org-shared#318`; the paused
  branches are gone and open `podverse/bots#55` remains for MacBook Air operator verification.
- Plan 06 Phase 1 core merged in `podverse/org-shared#315` (`3f4897a4`); org-shared `main` is
  `7de668c` (`#327`/`#329`/`#331` merged; `#331` lifecycle metadata/cleanup policy closes `#330`);
  the Phase 1 matrix live verification passed in both repos at MetaBoost `0607d582`/`3f4897a4`,
  and the operator opened the Phase 2 cleanup gate. `podverse/metaboost#273` is merged at
  `4e2ca39d` (`2026-12-30T23:21:19Z`, merge commit `5347c75d`) after operator acceptance/merge and
  is no longer an open dependency; `podverse/metaboost#281` synced MetaBoost `develop` to
  `7de668c` (`4e5cfcda`). `podverse/podverse#1231` remains draft at `9ed31c7ba` (cleanly merged
  `origin/develop` `14d25dcec`, podverse#1238; `org-shared` submodule pointer/HEAD verified at
  `cdb524f2`; no longer at `ed1915269` pinning `3f4897a4`) and waits on operator confirmation or
  live re-verification of the `3f4897a4..cdb524f2` runtime delta (`#327` docs alignment + `#329`
  stale-sandbox cleanup/broker-gitfile hardening; current `main` `7de668c` additionally includes
  `#331`) before ready/merge; Podverse `develop` remains `14d25dcec` at `cdb524f2` with no newer
  Podverse sync PR to `7de668c` merged or opened. Cleanup PRs
  `podverse/podverse#1203` (open draft at `5cd5a487`; `guidance`/`label` passing; after `#1231`),
  `podverse/org-shared#194` (open draft at `ed5e2f76`; `check` passing; `BEHIND` current `main`
  `7de668c`; after consumer merge state), and `podverse/metaboost#245` (open draft at `6e752a4d`;
  refreshed by merging current `develop` `5347c75d`; no longer `541aa4cc` or `DIRTY`;
  `guidance`/`label` passing; clean/mergeable `MERGEABLE`, `BEHIND` current `develop` `4e5cfcda`
  after `#281`; no branch refresh in progress; waits only on operator live Docker fresh-worktree
  smoke) remain pending.

Use the `## Handoff` in `00-INDEX.md` for current next steps and operator actions. Keep the
plan-only draft PR (`llm/org-agent-sandbox`) draft and unmerged until all plans are complete.

---

## Prompt 01 — Sandbox Image & Egress Allowlist Proxy (`org-shared`)

> Read `.llm/plans/active/org-agent-sandbox/00-INDEX.md` and `01-sandbox-image-and-egress-proxy.md`
> in `podverse/org-shared`. Create a GitHub issue in `podverse/org-shared`, create a sibling
> worktree from `origin/main` on branch `feat/org-sandbox-image`, and implement Plan 01 (hardened
> OCI sandbox image, optional `.devcontainer/devcontainer.json`, local egress allowlist proxy with
> `--allow-domain`, third-party RSS fixture docs, and smoke tests). Run the build and smoke tests,
> commit, push, and open a PR into `main`.

---

## Prompt 02 — Host Launcher, Materialized `.env`, OpenBao & GitHub App Wiring (`org-shared`)

> Read `.llm/plans/active/org-agent-sandbox/00-INDEX.md` and `02-host-launcher-env-and-openbao.md`
> in `podverse/org-shared` (after Plan 01 is merged). Create a GitHub issue in `podverse/org-shared`,
> create a sibling worktree from `origin/main` on branch `feat/org-sandbox-launcher`, and implement
> Plan 02 (`org-sandbox` host launcher CLI, worktree slot + materialized non-secret `.env` files,
> `dev-sandbox.hcl` OpenBao policy + RAM-only secret injection, 1-hour `podverse-agent-<handle>`
> token injection, Docker backing network wiring, and unit/integration tests). Run all tests,
> commit, push, and open a PR into `main`.

---

## Prompt 03 — Consumer Adoption & Org-Wide Policy (`org-shared`, `podverse`, `metaboost`)

> **Complete — do not run.** Plan 03 (including the final local harness lockdown/live verification
> in `#204`, docs cleanup `#327`/`#329`, and OpenBao workstation-role alignment `#268`) is complete
> as of 2026-12-30; see `00-INDEX.md` Handoff.

> Read `.llm/plans/active/org-agent-sandbox/00-INDEX.md` and `03-consumer-adoption-and-policy.md`
> (after Plan 02 is merged and the operator has installed the OpenBao `dev-sandbox` policy). Create
> GitHub issues as needed and work in fresh sibling worktrees:
> 1. In `podverse/org-shared` (`docs/org-sandbox-policy` from `origin/main`): update
>    `llm/skills/agent-github-identity/SKILL.md` to supersede the separate macOS OS-user setup with
>    `org-sandbox`, add `docs/AGENT-SANDBOX.md` and `llm/skills/org-agent-sandbox/SKILL.md`
>    (including the three-lane mobile testing policy: Linux `org-sandbox` for agents/non-native
>    mobile dev, macOS host simulators/emulators/devices as the interactive/native default,
>    BrowserStack for CI + explicit `--local-opt-in` only—not the workstation/repo default),
>    and update `docs/WORKTREE-ISOLATION.md`.
> 2. In `podverse/podverse` and `podverse/metaboost` (`chore/adopt-org-agent-sandbox` from
>    `origin/develop`): wire `.devcontainer/devcontainer.json` and sandbox config/Make targets, and
>    verify lint/type-check/unit tests inside `org-sandbox`.
> 3. Final local harness lockdown gate (after container adoption and the Podverse Agent Mitch
>    `podverse-agent-mitch` GitHub App rollout are complete): on Mitch's workstation, inventory every
>    local coding harness (OpenCode, Cursor, and any other CLI/IDE agent harness) with its
>    config/credential paths; force all harnesses through `org-sandbox` using only the short-lived
>    non-bypass `podverse-agent-mitch` token; disable/remove host paths that give agents personal
>    `gh`/SSH/git/OpenBao admin credentials while retaining human-only break-glass unreachable by
>    agents; and record live verification that each harness cannot access admin credentials,
>    perform admin-only actions, bypass Rulesets, or use the old direct launch/auth path, while
>    normal feature-branch commit/push/PR work succeeds via Agent Mitch. Do not mark the plan set
>    complete until this live gate passes.
> Commit, push, and open each repo's PR.

---

## Prompt 04 — Local-First Capacity Router & Cloud Burst (`org-shared`)

> **Already implemented — do not run as a fresh branch.** Plan 04 is implemented in open draft PR
> `podverse/org-shared#221` (issue `#216`, branch `feat/org-sandbox-cloud-burst`, head `7ccc13e`,
> `BEHIND` current `main`, `check` passing, `blocked` label). Conflicts with current `main` are
> resolved and wording is aligned
> to the per-person `workstation-<handle>` / `org-sandbox-broker-<handle>` flow. Remaining work is
> the operator live cloud rollout/smoke test in `sandbox/cloud/coder-aws/README.md`; see
> `00-INDEX.md` Handoff.

---

## Prompt 05 — MacBook Air Always-On Bot Isolation (`podverse/bots` & `org-shared`)

> **Already implemented — do not resume paused branches or run as a fresh branch.** Plan 05
> implementation merged in `podverse/bots#57` (merge commit `c41f12c`) and
> `podverse/org-shared#318` (merge commit `deafcd6`, closing `#211`); the paused branches are gone.
> Remaining work is MacBook Air operator verification tracked in `podverse/bots#55` (images/policies,
> migration, launchd, isolation/egress/credential checks, and dry-run triage/passive PR-bot runs);
> see `00-INDEX.md` Handoff.

---

## Prompt 06 — Containerized Human Dev Flow & Host npm Workaround Retirement (`org-shared`, `podverse`, `metaboost`)

> **Phase 1 core merged; Phase 2 gate open; do not start a fresh Phase 1 or Phase 2 branch.**
> Phase 1 core merged in `podverse/org-shared#315` (merge commit `3f4897a4`, issue `#314`);
> `org-shared` `main` is `7de668c` (`#327`/`#329`/`#331`; `#331` lifecycle metadata/cleanup policy
> closes `#330`). The Phase 1 matrix live verification passed in both repos (MetaBoost
> `0607d582` against pinned `3f4897a4`) and the operator opened the Phase 2 host-npm cleanup gate
> on 2026-12-30. `podverse/metaboost#273` is merged at `4e2ca39d` (`2026-12-30T23:21:19Z`, merge
> commit `5347c75d`) after operator acceptance/merge and is no longer an open dependency;
> `podverse/metaboost#281` synced MetaBoost `develop` to `7de668c` (`4e5cfcda`).
> `podverse/podverse#1231` remains draft at `9ed31c7ba` (cleanly merged `origin/develop`
> `14d25dcec`, podverse#1238; `org-shared` submodule pointer/HEAD verified at `cdb524f2`; no
> longer at `ed1915269` pinning `3f4897a4`) and waits on operator confirmation or live
> re-verification of the `3f4897a4..cdb524f2` runtime delta (`#327` docs alignment + `#329`
> stale-sandbox cleanup/broker-gitfile hardening; current `main` `7de668c` additionally includes
> `#331`) before ready/merge; Podverse `develop` remains `14d25dcec` at `cdb524f2` with no newer
> Podverse sync PR to `7de668c` merged or opened. Phase 2 cleanup PRs
> `podverse/podverse#1203` (after `#1231`), `podverse/org-shared#194` (after consumer merge
> state), and `podverse/metaboost#245` (open draft at `6e752a4d`; refreshed by merging current
> `develop` `5347c75d`; no longer `541aa4cc` or `DIRTY`; `guidance`/`label` passing; clean/mergeable
> `MERGEABLE`, `BEHIND` current `develop` `4e5cfcda` after `#281`; no branch refresh in progress;
> waits only on operator live Docker fresh-worktree smoke) remain pending; see `00-INDEX.md`
> Handoff.
