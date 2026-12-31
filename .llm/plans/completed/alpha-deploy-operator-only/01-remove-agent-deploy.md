# 01 Remove deploy skills and approvals; add operator host script

## Goal

No agent skill, permission, hook approval, rule, doc, test, or fixture describes an agent-run
alpha deploy, deploy checklist, or deploy approval boundary. The operator runs
`scripts/alpha-deploy/run-alpha-deploy.sh` on the host after prerequisite checks; it hands off
to the preserved deterministic engine `scripts/alpha-deploy/cli.py`.

## Changes

1. Delete both deploy-only agent skill directories under `llm/skills/` and their
   `.agents/skills/*` symlinks. Remove any broken retired deploy skill symlink too.
2. Remove every reference to those skills and to agent-run alpha deploy/ship, deploy checklists,
   and deploy approval prompts from `AGENTS.md`, `opencode.json`, `llm/hooks/shell_approval.py`,
   their tests, `llm/rules/`, `llm/README.md`, `docs/BRANCH-PROTECTION.md`, `docs/llm/*`,
   `docs/AGENT-SANDBOX.md`, `docs/GITHUB-TOKEN-POLICY.md`, `docs/REPOSITORY-LAYOUT.md`,
   scripts, tests, and fixtures. Clean the historical mentions in the efficiency records.
3. Enforcement: remove alpha-deploy CLI allow/ask permissions and approval logic from
   `opencode.json` and `llm/hooks/shell_approval.py`. Invoking `alpha-deploy/cli.py` or
   `run-alpha-deploy.sh` is a hard deny with an operator-only reason in both Cursor and OpenCode;
   no approval prompt remains. Update `llm/hooks/test_shell_approval.py`.
4. Add executable `scripts/alpha-deploy/run-alpha-deploy.sh`. It refuses inside
   org-sandbox/containers, checks tooling, OpenBao token policy and `secret/infra/github/alpha-deploy`
   readability without printing values, sibling checkouts/origins, and kubectl context/namespaces,
   then execs the deterministic engine with arguments preserved. Support `preflight`,
   `prepare-notes`, `ship`, and `--help`.
5. Preserve `scripts/alpha-deploy/cli.py` and modules: deterministic preflight, tag resolution,
   staging sync, GitOps pin, waits, migrations, smoke checks, and logging, with
   `OPENBAO_PATH = secret/infra/github/alpha-deploy`. Update only messages/comments/log paths
   that named removed skills, and point to the operator runbook. Keep alpha-only, never
   production, never mobile build, never package publish safety rules.
6. Add/update `docs/ALPHA-DEPLOY.md` and `scripts/alpha-deploy/README.md` for the operator-only
   flow, prerequisites, OpenBao policy/role/secret metadata, exact wrapper commands, release-note
   worktrees, logs, failure/wait behavior, both products, and alpha-only boundaries. Update
   `docs/BRANCH-PROTECTION.md` so the `podverse-alpha-deploy` App bypass is only the operator/CI
   script mechanism. Reinforce `docs/AGENT-SANDBOX.md` that coding containers never receive
   deploy credentials, kubeconfig, or admin OpenBao tokens.

## Verification

Run the engine tests, shell hook tests, `bash -n scripts/alpha-deploy/run-alpha-deploy.sh`,
guidance inventory check/tests, `git diff --check`, related repo checks, and a full-repo grep for
removed skill names and deploy approval wording.
