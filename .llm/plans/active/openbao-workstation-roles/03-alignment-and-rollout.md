# 03 — Align existing drafts and roll out consumer pointers

Run after plan 02 is merged. This plan does not change credentials; it keeps existing plan-only
drafts and consumers consistent with the new daily-user/admin split.

## Existing drafts and issue

- `podverse/org-shared#175` (`llm/agent-github-identity`, plan-only draft): add a concise note
  in its Handoff/body or commit comment that the host daily OpenBao user and policy split is
  owned by `.llm/plans/active/openbao-workstation-roles/`; `operator` login is admin-only and
  not required for routine helper calls. Do not merge the plan-only PR.
- `podverse/org-shared#180` (`llm/org-agent-sandbox`, plan-only draft): update
  `00-INDEX.md` and `02-host-launcher-env-and-openbao.md` / its Handoff to:
  - point `dev-sandbox` policy ownership at `k.podcastdj.com/scripts/openbao/policies/`;
  - say the existing scoped `dev-sandbox` user is audited/retired after the daily
    `workstation-<handle>` user is verified;
  - state that daily host helper/launcher use is `workstation-<handle>`, not `operator`.
  Do not merge the plan-only PR.
- `podverse/org-shared#204` (operator lockdown issue): add a checklist/comment item requiring a
  daily workstation user separate from `operator`, with live allowed/denied checks and no agent
  access to either OpenBao login, and reference this plan.

If direct branch edits to the plan-only PRs would conflict with their owners, post a concise PR
comment instead and record it in the handoff.

## Consumer pointers

After plan 02 merges to org-shared `main`, update the `org-shared` submodule pointer in active
consumers that load shared guidance (for example `podverse/podverse` and `podverse/metaboost`)
using the normal submodule-sync flow: one sibling worktree from the repo's trunk
(`origin/develop`), one PR into `develop`, commit only the submodule pointer and any required
symlink changes, and run the repo's submodule check (`./org-shared/llm/scripts/check-submodule.sh`
or equivalent). Do not edit a primary checkout. Follow each repo's branch and PR rules.

## Done when

- `#175`, `#180`, and `#204` point to this plan and no longer imply daily `operator` login.
- Consumer submodule pointers include the updated `org-shared` guidance.
- Operator confirms routine `workstation-<handle>` login, allowed GitHub/dev-secret access, and
  denied admin/other-secret access.
