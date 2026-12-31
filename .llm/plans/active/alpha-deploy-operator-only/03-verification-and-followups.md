# 03 Verification, operator setup, and consumer follow-ups

## Verification (this PR)

- `python3 -m unittest discover -s scripts/alpha-deploy/tests -p 'test_*.py'`
- `python3 -m unittest llm/hooks/test_shell_approval.py`
- `bash -n scripts/alpha-deploy/run-alpha-deploy.sh`
- `node agent-tools/guidance-inventory/check.mjs`
- `node --test agent-tools/guidance-inventory/test/*.test.mjs`
- `bash llm/test/link-global-abc-skills.sh` and related scripts tests
- `git diff --check`
- Full-repo grep excluding `.git`, `node_modules`, `.direnv`, `.artifacts` for removed skill
  names and agent deploy approval instructions.

## Remaining operator-only setup

1. In `podverse/k.podcastdj.com`, implement the companion alpha OpenBao policy
   `alpha-deploy`, AppRole `alpha-deploy-automation`, and metadata on
   `secret/infra/github/alpha-deploy` per plan 02.
2. On the host, log in with an OpenBao token carrying `openbao-operator` or the scoped
   `alpha-deploy` policy; confirm `bao kv get` reads `app_id` and `github_app_pem` without
   printing values, and decide whether the operator runs the deploy with the per-person
   admin/break-glass identity or the scoped AppRole token.
3. Confirm required host tools from the Nix dev shell/direnv, sibling checkouts and origins,
   kubectl context, and namespaces `podverse-alpha` and `metaboost-alpha`.
4. Run `scripts/alpha-deploy/run-alpha-deploy.sh preflight --json` on the host before shipping.

## Post-merge consumer follow-ups

Do not edit `podverse/podverse` or `podverse/metaboost` in this PR. After this merges and each
consumer's `org-shared` submodule is synced:

- Run `./org-shared/llm/link-into-consumer.sh` in each consumer and commit removal of the broken
  `.agents/skills/` symlinks for the deleted deploy skills (including any retired deploy symlink).
- Remove consumer-local docs, prompts, rules, and checklists that reference removed deploy
  skills, agent-run alpha deploys/ships, or deploy approvals; point any operator-facing steps to
  `/docs/ALPHA-DEPLOY.md` in `org-shared`.
- Verify consumer guidance checks pass after the symlink cleanup.
