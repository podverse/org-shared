# Agent GitHub identity

Goal: move coding agents off the operator's personal GitHub account while keeping human
review/merge/bypass separate. Agents get either a per-operator workstation GitHub App with no
Ruleset bypass, or the dedicated `podverse-alpha-deploy` App only for the explicit alpha deploy
workflow. Human `admins`/`reviewers` team bypass stays for manual UI/CLI break-glass.

> **Pivot (2026-12-31):** The operator is retiring `abcpodversemetaboostalphadeploy` entirely
> and replacing it with a host-machine script-driven deploy process planned through ABC Agent
> Manager. Do not run the final alpha-deploy handoff check. The alpha-deploy App, helper, secret,
> ruleset bypass, hook exception, and docs references below are historical and become cleanup or
> replacement candidates in that new deploy work.

## Plans

| Plan | File | Scope |
| --- | --- | --- |
| 01 | `01-workstation-agent-app.md` | Per-operator workstation-agent App helper, docs, and hook support |
| 02 | `02-local-agent-isolation.md` | Superseded local OS/credential boundary; upgraded by upcoming org-wide Docker container sandbox plan |
| 03 | `03-alpha-deploy-app-rollout.md` | Historical alpha-deploy App/OpenBao/ruleset setup; rollout verification superseded by the 2026-12-31 host-script deploy pivot |

## Handoff

**Done**

- Documented the identity split and no-bypass requirement.
- Added the alpha-deploy App helper in PR #174 and OpenBao docs in k.podcastdj.com PR #70.
- Removed `--admin` allowance from `abcfixandmerge` guidance and shell approval.
- Implemented plan 01 in PRs #177/#176: `llm/scripts/github-app-command.py`, its tests, and docs.
- Implemented plan 02 docs in PR #179: `llm/skills/agent-github-identity/SKILL.md`. The separate
  macOS OS-user sandbox rollout step is superseded by an upcoming org-wide Docker container
  sandbox plan; do not create that macOS agent user for this plan.
- Implemented plan 03 code/docs in PR #178: alpha scope handoff, generic-helper hook support,
  branch-protection docs, and `opencode.json` helper patterns.
- Operator setup completed: created/stored/installed `podverse-alpha-deploy` and the
  per-operator `podverse-agent-mitch` App; verified ruleset bypasses and local hook/helper tests.
- Pivot (2026-12-31): operator is removing `abcpodversemetaboostalphadeploy` entirely in favor
  of a host-machine script-driven deploy process handled in separate ABC Agent Manager work.
  The final alpha-deploy handoff verification is canceled/superseded. The prior operator OpenBao
  login check (`openbao-operator`, 2844s TTL) was sanitized evidence only and is no longer needed.

**Next agent work**

- None for plans 01-03 in org-shared; plan 01 workstation-agent helper/App and plan 02 docs are
  complete, and plan 03 rollout verification is superseded by the deploy-process pivot.
- Replacement deploy work is owned by the operator's ABC Agent Manager session. When resuming,
  evaluate retiring or adapting the alpha-deploy artifacts: `llm/skills/abcpodversemetaboostalphadeploy/`,
  `llm/scripts/alpha-deploy-github.py` with `test_alpha_deploy_github.py`, the alpha-deploy
  exception in `llm/hooks/shell_approval.py` and its tests, references in
  `docs/BRANCH-PROTECTION.md`, `llm/skills/abcdeploysteps/reference.md`, and
  `llm/skills/abcdeployrun/reference.md`, plus the operator-side `podverse-alpha-deploy` App,
  OpenBao `secret/infra/github/alpha-deploy`, and its ruleset bypass on `podverse/podverse` and
  `podverse/metaboost`. Keep these separate from the per-operator `podverse-agent-<handle>`
  Apps and `llm/scripts/github-app-command.py`.
- Wait for the upcoming org-wide Docker container sandbox plan for agent isolation; plan 02's
  separate macOS OS-user sandbox step is superseded.
- Keep this plan-only draft PR unmerged; the operator may close it after classic-token cleanup
  and the replacement deploy work are tracked.

**Operator decisions**

- **Workflows write:** do not grant `Workflows: write` to the workstation-agent App initially.
  Workflow-file edits require an explicit operator approval/handoff: the agent prepares the
  change and stops; the operator applies/pushes it with human credentials. A separate
  workflow-edit credential is out of scope unless workflow edits become routine.
- **Alpha deploy scope:** the `podverse-alpha-deploy` App is only for alpha deployment branches
  in `podverse/podverse`, `podverse/metaboost`, `podverse/k.podcastdj.com`, and
  `v4v-io/metaboost.cc`. Do not install it on or give it bypass for `podverse/org-shared` or
  `podverse/partytime`. If org-shared or partytime work is needed for an alpha deploy, the
  agent stops, notifies the operator, and the operator runs the appropriate package-release
  process.
- **Retire alpha-deploy (2026-12-31):** remove `abcpodversemetaboostalphadeploy` entirely and
  rely on a host-machine script-driven deploy process; the operator is doing the replacement
  deploy work through ABC Agent Manager.

**Operator actions**

- Plan 01/03 GitHub App and OpenBao setup is complete. Do not run the final alpha-deploy
  handoff check (`@abcpodversemetaboostalphadeploy`); it is superseded by the 2026-12-31 pivot.
- Remaining operator follow-up: classic-token cleanup tracked in `podverse/k.podcastdj.com#8`.
- Replacement deploy process work is being handled separately through ABC Agent Manager; decide
  there whether to retire `podverse-alpha-deploy`, OpenBao `secret/infra/github/alpha-deploy`,
  and its ruleset bypass.
- **Superseded:** the separate macOS agent OS-user/sandbox step from plan 02 is replaced by the
  upcoming org-wide Docker container sandbox plan; do not create a separate macOS agent user for
  this plan set.

**Open questions and blockers**

- Plan 03 final alpha-deploy rollout verification is superseded by the 2026-12-31 deploy-process
  pivot and no longer blocks this plan set; do not run `@abcpodversemetaboostalphadeploy`.
- Classic-token cleanup remains open and tracked in `podverse/k.podcastdj.com#8`.
- Replacement deploy work should settle cleanup/adaptation of the alpha-deploy artifacts listed
  under **Next agent work**.
