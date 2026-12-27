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

- Confirm whether the workstation-agent App needs `Workflows: write` for editing CI workflow
  files, or whether agents should leave workflow edits to the operator.
- Confirm whether the alpha-deploy exception includes the org-shared `main` and partytime
  `main` package-publish merges, or only alpha deployment branches.

**Operator actions**

- Create `podverse-alpha-deploy` and per-operator `podverse-agent-<handle>` Apps in the
  `podverse` organization as described in the plans.
- Provide each App's ID/private key through OpenBao hidden/file input.
- Keep human `admins`/`reviewers` bypass; remove PR-bot and workstation-agent Apps from bypass.

**Open questions and blockers**

- The two operator decisions above. No technical blocker for plan 01 helper implementation.
