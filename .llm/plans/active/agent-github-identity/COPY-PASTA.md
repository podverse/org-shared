# Agent GitHub identity — parallel session prompts

The three plans own disjoint file sets in `podverse/org-shared` and can run in parallel.
Each session must follow `AGENTS.md`, use a sibling worktree from `origin/main`, run its own
checks, push its branch, and open a PR without merging. Repository target:
`/Users/mitcheldowney/repos/pv/org-shared`.

## Session 1 — Plan 01 workstation-agent helper

```text
Read and execute .llm/plans/active/agent-github-identity/01-workstation-agent-app.md in podverse/org-shared.

Implement the per-operator workstation-agent GitHub App helper and tests. Own only:
- llm/scripts/github-app-command.py
- llm/scripts/test_github_app_command.py
- llm/README.md

Do not edit llm/hooks/shell_approval.py, llm/hooks/test_shell_approval.py, alpha-deploy skill files, or docs/BRANCH-PROTECTION.md; plan 03 owns those. Follow AGENTS.md and worktree rules, run the helper tests and ./llm/scripts/check-submodule.sh, commit, push, and open a PR into main. Do not merge. Report the PR URL and any blockers.
```

## Session 2 — Plan 02 local isolation documentation

```text
Read and execute .llm/plans/active/agent-github-identity/02-local-agent-isolation.md in podverse/org-shared.

Add the operator-facing local agent isolation documentation at llm/skills/agent-github-identity/SKILL.md. Own only that new skill file. Reference the helper path llm/scripts/github-app-command.py and AGENT_GITHUB_APP_PATH from plans 01/03, but do not edit helper, hook, README, alpha-deploy, or branch-protection files.

Follow AGENTS.md and worktree rules, run ./llm/scripts/check-submodule.sh and git diff --check, commit, push, and open a PR into main. Do not merge. Report the PR URL and any blockers.
```

## Session 3 — Plan 03 alpha-deploy scope and hook

```text
Read and execute .llm/plans/active/agent-github-identity/03-alpha-deploy-app-rollout.md in podverse/org-shared.

Implement the plan 03 code/docs changes: update llm/skills/abcpodversemetaboostalphadeploy/reference.md and docs/BRANCH-PROTECTION.md so alpha deploy stops and hands off org-shared/partytime package work, update llm/hooks/shell_approval.py and llm/hooks/test_shell_approval.py to disallow org-shared/partytime alpha merges and support llm/scripts/github-app-command.py with normal rules, and document the operator rollout/verification in the plan. Do not edit llm/scripts/github-app-command.py, its test, llm/README.md, or llm/skills/agent-github-identity/SKILL.md.

Follow AGENTS.md and worktree rules, run python3 llm/hooks/test_shell_approval.py and ./llm/scripts/check-submodule.sh, commit, push, and open a PR into main. Do not merge. Do not create GitHub Apps or secrets; report the remaining operator steps.
```
