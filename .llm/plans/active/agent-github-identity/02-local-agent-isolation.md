# 02 — Local agent credential isolation

> **Status: superseded in part.** The separate macOS OS-user/sandbox rollout step below is
> superseded by an upcoming org-wide Docker container sandbox plan. Do not create or configure
> the separate macOS `agent` user or dedicated-`HOME` sandbox from this plan. The plan 02 skill
> document from PR #179 remains as reference; isolation rollout moves to the Docker container
> sandbox plan. Active operator tasks remain plan 01 (`podverse-agent-<handle>` App, OpenBao
> storage, `AGENT_GITHUB_APP_PATH`) and plan 03 (`podverse-alpha-deploy` App, OpenBao storage,
> installation, and ruleset bypass rollout).

## Goal

Make it technically hard for a coding-agent session to use the human's GitHub identity or
Ruleset bypass. A helper script alone is not a boundary if the agent process can read the
operator's keychain, `gh` config, or browser session.

## Recommended boundary

- Superseded for rollout by the upcoming org-wide Docker container sandbox plan. Historical
  recommendation: run coding agents/worktrees under a dedicated macOS user or sandbox (for
  example a separate `agent` user, container, or VM) with its own home directory and OpenBao
  login. Do not execute the separate macOS OS-user setup from this plan; use the Docker
  container sandbox plan instead.
- Make only the per-operator App helper/OpenBao credential available in that environment. Do
  not install or authorize the operator's personal `gh` token there.
- Keep the human GitHub account, browser session, and `admins`/`reviewers` bypass on the human
  account only; use the UI or human `gh` CLI for manual review/merge/break-glass.
- Where a separate OS user is not practical, remove personal `gh` auth from the agent workspace
  and use a sandboxed terminal with a dedicated `HOME`; record that this is weaker isolation.

Plan 02 owns a new `llm/skills/agent-github-identity/SKILL.md` document only; it does not edit
`llm/README.md`, hook files, or alpha-deploy skill files.

## Implementation

1. Add the operator-facing setup skill section covering:
   - the separate macOS agent user/sandbox step, which is superseded by the upcoming org-wide
     Docker container sandbox plan and must not be executed from this plan;
   - installing OpenBao `bao` and logging in there with the agent's short-lived session;
   - configuring `AGENT_GITHUB_APP_PATH` and the helper path;
   - keeping the personal `gh` auth/keychain out of the agent account;
   - verifying `gh auth token` cannot read the human token and that helper commands work.
2. Add verification steps that run as the agent user:
   - `gh auth status` shows no human login;
   - `python3 .../github-app-command.py --repo owner/repo -- gh pr view ...` works;
   - a protected-branch push or unapproved merge is refused by GitHub and the hook.
3. Document that human bypass remains for UI/manual work and that agents must never use it.

## Done when

- PR #179 documented the operator-facing isolation reference; the separate macOS OS-user sandbox
  step is superseded by the upcoming org-wide Docker container sandbox plan.
- The Docker container sandbox plan owns the isolation rollout; plan 01 and plan 03 operator
  tasks (Apps, OpenBao credentials, install, and ruleset bypass) remain active.
