# 02 — Local agent credential isolation

## Goal

Make it technically hard for a coding-agent session to use the human's GitHub identity or
Ruleset bypass. A helper script alone is not a boundary if the agent process can read the
operator's keychain, `gh` config, or browser session.

## Recommended boundary

- Run coding agents/worktrees under a dedicated macOS user or sandbox (for example a separate
  `agent` user, container, or VM) with its own home directory and OpenBao login.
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
   - creating the separate agent macOS user/sandbox;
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

- The operator has a documented, repeatable separate-user/sandbox setup.
- The agent environment has no access to the human GitHub credential path and can operate through
  the per-operator App helper only.
