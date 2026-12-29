# 02 — org-shared guidance and sandbox daily-user flow

Implement in `podverse/org-shared` on `feature/openbao-workstation-roles`, in a sibling worktree
from `origin/main`. Open a draft PR into `main`; do not merge it until plan 01 is merged and the
operator has created and verified `workstation-<handle>` (mark the PR blocked until then).

## Remove duplicate policy and point to canonical source

- Remove the copied `sandbox/openbao/policies/dev-sandbox.hcl` once plan 01 has moved it to
  `podverse/k.podcastdj.com/scripts/openbao/policies/dev-sandbox.hcl`. If plan 01 is not merged
  yet, keep this edit in the draft PR and note the dependency.
- Update `sandbox/README.md` layout/tiered OpenBao sections: the canonical policy template lives
  in `k.podcastdj.com`; apply it with that repo's `configure.sh`; do not tell the operator to
  install a second divergent copy from org-shared.
- Keep `dev-sandbox` policy access read-only and unchanged in meaning.

## Update host login guidance

Audit all `username=operator` and "operator login" references under `AGENTS.md`, `docs/`,
`llm/`, and `sandbox/`. Classify each:

- Routine host helper calls, sandbox token minting, `--with-dev-secrets`, and the Fish `orgpull`
  helper use the daily `workstation-<handle>` login and the policies in the plan index.
- OpenBao administration, `configure.sh`/policy changes, secret rotation/metadata, snapshots,
  break-glass, and admin-only deploy helpers keep `operator` (or a per-person admin user with
  `openbao-operator`), and are labelled as admin/break-glass.
- Never tell an agent to run `bao login`; never suggest SSH or `gh auth login`.

Update at least:

- `AGENTS.md`
- `llm/rules/agent-github-identity.mdc`
- `llm/rules/fish-operator-commands.mdc`
- `llm/skills/agent-github-identity/SKILL.md`
- `llm/skills/org-agent-sandbox/SKILL.md`
- `llm/README.md`
- `docs/AGENT-SANDBOX.md`
- `docs/OPENCODE-GUI-SANDBOX-GUIDE.md`
- `sandbox/README.md`
- `sandbox/tests/integration-test.sh` (skip message)
- `llm/skills/abcpodversemetaboostalphadeploy/reference.md` only to clarify that its admin-only
  deploy helper still requires an admin login; do not change deploy behavior.
- Any other `username=operator` occurrence found by grep. Leave actually admin-only examples
  using `operator` when clearly labelled rather than replacing blindly.

Update helper/error/help text so it does not hardcode `operator` as the daily login:

- `llm/scripts/github-app-command.py` docstring/help and messages
- `sandbox/bin/github-app-token.py`
- `sandbox/src/secrets.mjs`
- `sandbox/bin/org-sandbox.mjs` help text if it names operator
- update `sandbox/tests/secrets.test.mjs` or other tests if assertions match changed strings.

Use wording such as "log in with your workstation user (`workstation-<handle>`) that can read
this path; application/admin actions use `operator`" rather than hardcoding a personal handle.
Do not weaken the security boundary: agents still must never run host OpenBao/token helpers.

## Verification

- `git diff --check`
- `bash sandbox/tests/run-unit-tests.sh`
- `python3 llm/scripts/test_github_app_command.py`
- `python3 llm/hooks/test_shell_approval.py`
- Any tests touched by the error-message edits.
- Do not run live OpenBao or create users in the agent sandbox.

## Operator verification after plan 01 and user creation

With `bao login -no-print -method=userpass username=workstation-<handle>`:

- `github-app-command.py --repo podverse/org-shared -- gh pr view 267` (or another readable PR)
  succeeds.
- `bao kv get secret/infra/github/agents/<handle>` succeeds (do not print/commit the value).
- `bao kv get secret/infra/github/alpha-deploy` and another handle's path are denied.
- `bao kv get secret/dev/sandbox/podverse` is allowed only when `--dev-secrets` was granted.
- `bao policy list`, `bao secrets list`, and snapshot/root-token paths are denied.
After the operator confirms, mark the PR ready; the operator merges it.
