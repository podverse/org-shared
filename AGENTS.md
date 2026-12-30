# AGENTS.md

## Git, worktree, and publish

A change is an issue, a `<type>/<slug>` branch in a linked worktree under `worktrees/`, and a PR
into `develop` (or `main` here). The primary checkout is read-only: never edit, stage, commit,
stash, reset, switch, clean, or push from it. Branch from `origin/<trunk>`; plan-only uses
`llm/<slug>` and a draft PR. Never leave plan files in the primary checkout; skip planning if
one shot suffices.

Commit, push, and open the PR (URL to operator). Draft only when unsafe to merge (incomplete,
stacked, checks/live verification owed) or with unmerged plans; mark safe PRs ready yourself
(`gh pr ready`). Never ask the operator to mark or merge one. Plan-only drafts stay draft and never
merge; move plan content into another draft PR. Ask only on ambiguity, failing check, or operator
step.

Before marking a PR with completed plans ready, move them to `.llm/plans/completed/`, commit/push,
then delete them in a second commit and push (**plan-completion**). Keep the operator's Git
identity: never override `user.name`/`user.email` or author/committer env vars; use no agent/tool
name or placeholder email. Stop if identity is missing.

GitHub operations use the per-operator GitHub App via OpenBao; never `gh auth login`, SSH, human
credentials, or a username prompt. Host network commands wrap with `github-app-command.py` and
must show the operator the full wrapped command; inside `org-sandbox`, use `/run/secrets/gh-token`.
Routine OpenBao login is `workstation-<handle>`, admin/break-glass is `operator`; agents never run
`bao login` (ask the operator). See **agent-github-identity**.

Never merge a pull request, publish, or push a protected branch. Only the operator-invoked
`abcpodversemetaboostalphadeploy` flow may merge; other agents hand off. Protected: `develop`,
`staging`, `main`, `master`, and each repo's default branch; see `/docs/BRANCH-PROTECTION.md`.

## Operator shorthand

**next** = do what's next. Do not ask again. Do not open another Cursor window or run abcplan
unless asked. Worktrees are required for writes; `abcwtpr` runs only when named. Stop and ask for
missing words: `abcdeploysteps` needs repo plus env; `abcreleasenotes` needs repo;
`abcparityreview` needs `podverse`; `abcworktreesclean` needs GitHub org/user;
`abcplan`/`abctestall` need the checkout.

Operator commands are Fish-safe `bash` fences: no heredoc, `VAR=value` prefix, `[[ ]]`, arrays,
or angle-bracket placeholders. Use concrete values; variables only when reused or computed.
Include a concrete `cd` for another checkout. The agent's own shell may use those.

## Nix, secrets, checks

Tools come from the Nix flake; no global Node. From repo root:
`eval "$(direnv export zsh)" && node --version`; if missing, prefix `./scripts/nix/with-env`.
Operator commands stay plain.

Treat every repo as public. Never commit/paste keys, tokens, passwords, real `.env` values,
decrypted secrets, database dumps, or personal data; counts and product ids are fine. Use the
repo secret script/card and `read -r -s`; after a pasted secret, tell the operator to delete that
history entry.

Before other work, run `./llm/scripts/check-submodule.sh`; stop if it fails. Answer briefly; keep
required commands and risks. If work leaves the request, say so and wait. After an approved shell
prompt, offer safe allowlist entries at task end (alpha/non-critical, never beta/prod); explain
how, rate confidence, ask; never add unasked.

## Naming, packages, this repo

Follow `org-naming`; org-wide names are `org-*`; "Podverse"/"PV" means only the Podverse monorepo;
npm packages are `@podverse/org-*`. Read `org-packages-release` before changing `packages/` or a
dependency on `@podverse/org-*`; run package build/tests.

Plans live in `.llm/plans/active/` and move to `.llm/plans/completed/` when done.
`org-shared-later` waits for its gate. `dev-env/` is the local Podverse/MetaBoost stack; read the
`dev-env` skill before changing it; it does not publish. Check: `make -C dev-env test`.
