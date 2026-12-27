# 03 — Provision and verify `podverse-alpha-deploy`

## Goal

Create the dedicated alpha-deploy GitHub App and add it only where the explicit
`abcpodversemetaboostalphadeploy` workflow needs protected-branch write/merge capability, while
keeping human `admins`/`reviewers` bypass and keeping PR-bot/workstation-agent Apps non-bypass.
The alpha deploy agent stops and hands off `org-shared`/`partytime` package work to the operator
instead of merging, pushing, or publishing those repos.

## Implementation status

The agent implements the code/docs portion. The agent does not create GitHub Apps or write
OpenBao secrets; the operator setup and live verification remain below.

- `llm/hooks/shell_approval.py` and `llm/hooks/test_shell_approval.py`:
  - alpha merges are allowed only for the installed product/GitOps repos
    (`podverse/podverse`, `podverse/metaboost`, `mitchdowney/k.podcastdj.com`,
    `v4v-io/metaboost.cc`); `podverse/org-shared` and `podverse/partytime` merges and pushes
    still ask and stop for operator package-release handoff;
  - the generic workstation-agent helper `llm/scripts/github-app-command.py` is recognized and
    its inner command is classified by the normal rules: ordinary branch pushes and PR/issue
    operations allow; protected-branch pushes, merges, `--admin`, force pushes, deletes, and
    destructive commands ask; generic-helper commands never inherit the alpha-deploy exception;
  - `opencode.json` is regenerated from the hook pattern renderer for the helper-aware rules.
- `llm/skills/abcpodversemetaboostalphadeploy/reference.md` and `docs/BRANCH-PROTECTION.md`
  document the reduced alpha scope and operator handoff.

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
   `github_app_pem` via hidden/file input; never commit or print the key. Delete the local key
   file after storing it.
5. Add the App integration as a Ruleset bypass actor on the active rulesets for
   `podverse/podverse` and `podverse/metaboost` only. Keep the human `admins`/`reviewers` team
   bypass actors. Do not add the PR-bot App or workstation-agent Apps as bypass actors, and do
   not add org-shared/partytime.
6. Confirm the private GitOps repos have no Ruleset (GitHub Free) and rely on the App's limited
   Contents/Pull requests write permission for their branches.
7. After this change merges, confirm the operator/product checkouts have the updated `org-shared`
   checkout (submodule pointer or `git submodule update --init --recursive` as needed) so the
   updated hook, skill reference, and docs are active.

## Operator rollout and verification

Log in once before the checks with
`bao login -no-print -method=userpass username=operator`. The token is short-lived; if it expires,
stop and ask the operator to log in again. Never fall back to operator GitHub credentials for an
alpha deploy.

1. Local checks:
   - `python3 llm/hooks/test_shell_approval.py`
   - `python3 llm/scripts/test_alpha_deploy_github.py`
   - `./llm/scripts/check-submodule.sh` (from a consumer repo that records org-shared; a no-op
     from the org-shared root)
2. Installation discovery and minting for each installed repo, read-only:

   ```bash
   python3 <org-shared>/llm/scripts/alpha-deploy-github.py --repo podverse/podverse -- gh api repos/podverse/podverse --jq .full_name
   python3 <org-shared>/llm/scripts/alpha-deploy-github.py --repo podverse/metaboost -- gh api repos/podverse/metaboost --jq .full_name
   python3 <org-shared>/llm/scripts/alpha-deploy-github.py --repo mitchdowney/k.podcastdj.com -- gh api repos/mitchdowney/k.podcastdj.com --jq .full_name
   python3 <org-shared>/llm/scripts/alpha-deploy-github.py --repo v4v-io/metaboost.cc -- gh api repos/v4v-io/metaboost.cc --jq .full_name
   ```

   Each command must mint an installation token and return the repository name. A helper call for
   `podverse/org-shared` or `podverse/partytime` must fail installation discovery; do not install
   the App there to make it pass.
3. Ruleset bypass:
   - With the alpha-deploy helper token, inspect the active rulesets on `podverse/podverse` and
     `podverse/metaboost` and confirm `podverse-alpha-deploy` is a bypass actor and the token
     reports `current_user_can_bypass: always` only for those intentional alpha-deploy bypass
     rulesets. Confirm PR-bot and workstation-agent App tokens report `never`.
   - Confirm a manual UI/CLI merge with a human account still uses the `admins`/`reviewers` team
     bypass, while alpha deploy uses only the helper token and never `gh pr merge --admin`.
4. Hook behavior:
   - With an `abcpodversemetaboostalphadeploy` transcript, an alpha-helper merge in
     `podverse/podverse`, `podverse/metaboost`, `mitchdowney/k.podcastdj.com`, or
     `v4v-io/metaboost.cc` allows; the same merge or push in `podverse/org-shared` or
     `podverse/partytime` asks.
   - A generic-helper (`llm/scripts/github-app-command.py`) ordinary branch push and
     `gh pr create`/`gh issue comment` allow; protected-branch push, `gh pr merge`, `--admin`,
     force push, delete, and destructive commands ask. A generic-helper command in an alpha
     conversation does not inherit the alpha merge exception.
5. Alpha deploy handoff:
   - Run or dry-check a product-only alpha deploy unit and confirm it proceeds through the
     dedicated helper when the product needs no package work.
   - When preflight finds a product needs unpublished `@podverse/org-*` package work, a partytime
     stable publish, or a partytime Podverse lock bump, confirm the alpha deploy stops, notifies
     the operator, and does not merge, push, or publish `org-shared` or `partytime`. The operator
     runs `org-packages-release` or `standalone-package-release` before alpha deploy resumes.
