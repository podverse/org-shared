# 03 — Provision and verify `podverse-alpha-deploy`

## Goal

Create the dedicated alpha-deploy GitHub App and add it only where the explicit
`abcpodversemetaboostalphadeploy` workflow needs protected-branch write/merge capability, while
keeping human `admins`/`reviewers` bypass and keeping PR-bot/workstation-agent Apps non-bypass.

## Operator setup

1. Create GitHub App `podverse-alpha-deploy` under `podverse` with:
   - Homepage URL `https://github.com/podverse`
   - Webhook inactive
   - Permissions: Contents read/write, Pull requests read/write, Metadata read
   - Where can installed: Any account
2. Generate a private key, record the App ID, and delete the downloaded key file after storing
   it.
3. Install the App only on:
   - `podverse/podverse`
   - `podverse/metaboost`
   - `mitchdowney/k.podcastdj.com`
   - `v4v-io/metaboost.cc`
   Do not install it on `podverse/org-shared` or `podverse/partytime`.
4. Store credentials in OpenBao `secret/infra/github/alpha-deploy` with keys `app_id` and
   `github_app_pem` via hidden/file input; never commit or print the key.
5. Add the App integration as a Ruleset bypass actor on the active rulesets for
   `podverse/podverse` and `podverse/metaboost` only. Keep the human `admins`/`reviewers` team
   bypass actors. Do not add the PR-bot App or workstation-agent Apps as bypass actors, and do
   not add org-shared/partytime.
6. Confirm the private GitOps repos have no Ruleset (GitHub Free) and rely on the App's limited
   Contents/Pull requests write permission for their branches.
7. Update `abcpodversemetaboostalphadeploy` guidance and the shell approval hook allowlist so
   `podverse/org-shared` and `podverse/partytime` are not merged or pushed by the alpha deploy
   agent. When an alpha deploy needs org-shared or partytime work, stop and notify the operator,
   who runs the appropriate package-release process before alpha deploy resumes.
8. In the same hook change, recognize the generic workstation-agent helper
   (`llm/scripts/github-app-command.py <normal helper options>`) and classify its inner command
   with the normal rules: ordinary branch pushes and PR/issue operations allowed; protected
   branch pushes, merges, `--admin`, force pushes, deletes, and destructive commands still ask.
   Update hook tests for both the generic helper and the reduced alpha scope.

Plan 03 owns `llm/hooks/shell_approval.py`, `llm/hooks/test_shell_approval.py`,
`docs/BRANCH-PROTECTION.md`, and `llm/skills/abcpodversemetaboostalphadeploy/reference.md`; it
does not edit `llm/scripts/github-app-command.py` or `llm/README.md`. It may use the planned
helper filename for hook tests before plan 01 merges.

## Verification

- With `bao login -no-print -method=userpass username=operator`, run a read-only helper command
  for each installed repository and confirm installation discovery/minting succeeds.
- Confirm the App token can read the repos but reports `current_user_can_bypass: always` only
  on intentional alpha-deploy bypass rulesets, and PR-bot/workstation App tokens report `never`.
- Confirm human team bypass still works for manual UI merge and alpha deploy does not use human
  `gh` credentials or `--admin`.
- Run `python3 llm/scripts/test_alpha_deploy_github.py` and the alpha deploy hook tests.
- Confirm alpha deploy stops and notifies the operator for org-shared/partytime package work
  while product-only alpha deploy units still proceed.
