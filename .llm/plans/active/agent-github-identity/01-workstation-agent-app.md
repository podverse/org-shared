# 01 — Per-operator workstation-agent App

## Goal

Give every coding-agent operator a dedicated `podverse-agent-<handle>` GitHub App for ordinary
work (clone/read, worktree commits, feature-branch pushes, PR/issue creation) without inheriting
the operator's human Ruleset bypass. The human account remains for review, merge, and manual
break-glass.

## App policy

- One App per operator: `podverse-agent-<github-handle>`.
- Permissions: Contents read/write, Pull requests read/write, Issues read/write, Metadata read.
  Do **not** grant Workflows write; agents prepare workflow-file edits as a patch and stop for
  explicit operator approval/handoff, and the operator applies them with human credentials.
- No Administration, no Ruleset bypass, no organization permissions.
- Install only on repositories that operator's agents use; do not install on private Free repos
  unless they have server-side protection or are explicitly process-only non-PR targets.
- Keep the existing PR-bot App and `podverse-alpha-deploy` App separate.

## Implementation

1. Add a generic `llm/scripts/github-app-command.py` (or generalize the existing
   `alpha-deploy-github.py` with a shared helper) that:
   - reads `app_id` and `github_app_pem` from an OpenBao path;
   - defaults to `AGENT_GITHUB_APP_PATH` for workstation agents;
   - discovers the App installation for `--repo`, mints a short-lived `ghs_` token, and injects
     it through `GH_TOKEN` and git `http.extraHeader` only;
   - supports `gh`, `git`, and ordinary commands; never prints tokens or puts them in argv.
2. Keep `alpha-deploy-github.py` compatible and defaulting to
   `secret/infra/github/alpha-deploy`.
3. Document per-operator OpenBao path `secret/infra/github/agents/<handle>` (`app_id`,
   `github_app_pem`) and local `AGENT_GITHUB_APP_PATH` shell setting.
4. Add tests for credential loading, per-repo installation discovery, token-in-env, missing/
   invalid credentials, and non-bypass helper commands.
5. Update `llm/README.md` check list for the new test.
6. Shell approval hook support for the generic helper is implemented in plan 03 so only one
   branch edits `llm/hooks/shell_approval.py`.

Plan 01 owns `llm/scripts/github-app-command.py`, its test module, and `llm/README.md`; it does
not edit hook or alpha-deploy skill files.

## Done when

- A workstation agent can run `gh pr create`, `git push` of a feature branch, and issue commands
  through the per-operator App without operator `gh` credentials.
- Protected branch pushes and merges remain blocked by branch protection; no workstation-agent
  App is a bypass actor.
- Tests and `./llm/scripts/check-submodule.sh` pass.

## Workflow-edit handling

Because GitHub App permissions are not file-conditional, do not add Workflows write to get
approval per file. An agent that needs a `.github/workflows/**` change writes the proposed patch
and stops; the operator reviews and applies it with human credentials. The shell approval hook
cannot inspect a diff's file list, so a standing Workflows-write token would defeat this gate.
