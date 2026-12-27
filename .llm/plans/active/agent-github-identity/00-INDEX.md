# Agent GitHub identity

Goal: move coding agents off the operator's personal GitHub account while keeping human
review/merge/bypass separate. Agents get either a per-operator workstation GitHub App with no
Ruleset bypass, or the dedicated `podverse-alpha-deploy` App only for the explicit alpha deploy
workflow. Human `admins`/`reviewers` team bypass stays for manual UI/CLI break-glass.

## Plans

| Plan | File | Scope |
| --- | --- | --- |
| 01 | `01-workstation-agent-app.md` | Per-operator workstation-agent App helper, docs, and hook support |
| 02 | `02-local-agent-isolation.md` | Separate local OS/credential boundary for agents vs human account |
| 03 | `03-alpha-deploy-app-rollout.md` | Provision/install `podverse-alpha-deploy`, OpenBao storage, ruleset bypass verification |

## Handoff

**Done**

- Documented the identity split and no-bypass requirement.
- Added the alpha-deploy App helper in PR #174 and OpenBao docs in k.podcastdj.com PR #70.
- Removed `--admin` allowance from `abcfixandmerge` guidance and shell approval.

**Next agent work**

- Execute plan 01 after the operator confirms the per-operator App naming/permissions.
- Execute plan 02 documentation and verification steps.
- Execute plan 03 after the operator creates the alpha-deploy App and stores its OpenBao key.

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
  `podverse` organization as described in the plans.
- Provide each App's ID/private key through OpenBao hidden/file input.
- Keep human `admins`/`reviewers` bypass; remove PR-bot and workstation-agent Apps from bypass.

**Open questions and blockers**

- None. Plans 01-03 can proceed; plan 03 includes stopping alpha deploy for org-shared/partytime
  package work rather than merging those repos automatically.
