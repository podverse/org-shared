# Agent GitHub identity

Goal: move coding agents off the operator's personal GitHub account while keeping human
review/merge/bypass separate. Agents get either a per-operator workstation GitHub App with no
Ruleset bypass, or the dedicated `podverse-alpha-deploy` App only for the explicit alpha deploy
workflow. Human `admins`/`reviewers` team bypass stays for manual UI/CLI break-glass.

## Plans

| Plan | File | Scope |
| --- | --- | --- |
| 01 | `01-workstation-agent-app.md` | Per-operator workstation-agent App helper, docs, and hook support |
| 02 | `02-local-agent-isolation.md` | Superseded local OS/credential boundary; upgraded by upcoming org-wide Docker container sandbox plan |
| 03 | `03-alpha-deploy-app-rollout.md` | Provision/install `podverse-alpha-deploy`, OpenBao storage, ruleset bypass verification |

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

**Next agent work**

- None for plans 01-03 in org-shared. Remaining work is operator setup and verification below.
- Wait for the upcoming org-wide Docker container sandbox plan for agent isolation; plan 02's
  separate macOS OS-user sandbox step is superseded.
- Keep this plan-only draft PR unmerged; the operator may close it after rollout verification.

**Operator decisions**

- **Workflows write:** do not grant `Workflows: write` to the workstation-agent App initially.
  Workflow-file edits require an explicit operator approval/handoff: the agent prepares the
  change and stops; the operator applies/pushes it with human credentials. A separate
  workflow-edit credential is out of scope unless workflow edits become routine.
- **Alpha deploy scope:** the `podverse-alpha-deploy` App is only for alpha deployment branches
  in `podverse/podverse`, `podverse/metaboost`, `mitchdowney/k.podcastdj.com`, and
  `v4v-io/metaboost.cc`. Do not install it on or give it bypass for `podverse/org-shared` or
  `podverse/partytime`. If org-shared or partytime work is needed for an alpha deploy, the
  agent stops, notifies the operator, and the operator runs the appropriate package-release
  process.

**Operator actions**

- Create `podverse-alpha-deploy` and per-operator `podverse-agent-<handle>` Apps in the
  `podverse` organization as described in plans 01 and 03.
- Store each App's ID/private key through OpenBao hidden/file input
  (`secret/infra/github/alpha-deploy` and `secret/infra/github/agents/<handle>`) and set
  `AGENT_GITHUB_APP_PATH` for agent profiles.
- Install `podverse-alpha-deploy` only on `podverse/podverse`, `podverse/metaboost`,
  `mitchdowney/k.podcastdj.com`, and `v4v-io/metaboost.cc`; add its Ruleset bypass only on
  `podverse/podverse` and `podverse/metaboost`.
- Keep human `admins`/`reviewers` bypass; remove PR-bot and workstation-agent Apps from bypass.
- Update consumer `org-shared` submodule pointers after PR #178 and run the plan 03 verification
  steps.
- **Superseded:** the separate macOS agent OS-user/sandbox step from plan 02 is replaced by the
  upcoming org-wide Docker container sandbox plan; do not create a separate macOS agent user for
  this plan set.

**Open questions and blockers**

- None. Plan implementation is merged; operator setup and live verification remain per plans
  01 and 03. Plan 02's separate macOS OS-user sandbox rollout is superseded by the upcoming
  org-wide Docker container sandbox plan. Plan 03 includes stopping alpha deploy for
  org-shared/partytime package work rather than merging those repos automatically.
