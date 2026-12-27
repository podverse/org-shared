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
   - `podverse/org-shared`
   - `podverse/partytime`
   - `mitchdowney/k.podcastdj.com`
   - `v4v-io/metaboost.cc`
4. Store credentials in OpenBao `secret/infra/github/alpha-deploy` with keys `app_id` and
   `github_app_pem` via hidden/file input; never commit or print the key.
5. Add the App integration as a Ruleset bypass actor on the active rulesets for the four
   `podverse` repositories above (`podverse/podverse`, `podverse/metaboost`,
   `podverse/org-shared`, `podverse/partytime`). Keep the human `admins`/`reviewers` team
   bypass actors. Do not add the PR-bot App or workstation-agent Apps as bypass actors.
6. Confirm the private GitOps repos have no Ruleset (GitHub Free) and rely on the App's limited
   Contents/Pull requests write permission for their branches.

## Verification

- With `bao login -no-print -method=userpass username=operator`, run a read-only helper command
  for each installed repository and confirm installation discovery/minting succeeds.
- Confirm the App token can read the repos but reports `current_user_can_bypass: always` only
  on intentional alpha-deploy bypass rulesets, and PR-bot/workstation App tokens report `never`.
- Confirm human team bypass still works for manual UI merge and alpha deploy does not use human
  `gh` credentials or `--admin`.
- Run `python3 llm/scripts/test_alpha_deploy_github.py` and the alpha deploy hook tests.

## Open question

- Decide whether the alpha deploy exception includes org-shared `main` and partytime `main`
  package-publish merges. If not, remove those repos from the App installation/bypass set and
  adjust the alpha deploy skill and hook allowlist.
