# AGENTS.md

## Git, worktree, and publish

A change is an issue, a `<type>/<slug>` branch in a linked worktree under `worktrees/`, and a PR
into `develop` (or `main`). The primary checkout is read-only: never edit, stage, commit,
stash, reset, switch, clean, or push from it. Branch from `origin/<trunk>`; plan-only uses
`llm/<slug>` and a draft PR. Leave no plan files in the primary checkout; skip planning when
one shot suffices.

Commit, push, and open the PR (URL to operator). Draft only when unsafe to merge (incomplete,
stacked, checks/live verification owed) or with unmerged plans; mark safe PRs ready yourself
(`gh pr ready`). Never ask the operator to mark or merge. Plan-only drafts stay draft,
never merge; move plan content to another draft PR. Ask only on ambiguity, failing check, or
operator step.

At completion (guidance edits, PR push/update, before ready) check repo/PR health, fix
fixable failures, verify tree/pushed/handoff/open steps; not `@abcrunbyagent`; archive read-only.

Before marking a PR with completed plans ready, move them to `.llm/plans/completed/`, commit/push,
then delete them in a second commit and push (**plan-completion**). Keep operator Git
identity: never override `user.name`/`user.email`, author/committer env, or use agent/tool names
or placeholder emails; stop if missing.

GitHub operations use the per-operator GitHub App via OpenBao; never `gh auth login`, SSH, human
credentials, or a username prompt. Host network commands use `github-app-command.py` and show
the operator the full wrapped command; inside `org-sandbox` use `/run/secrets/gh-token`. Routine
OpenBao login is `workstation-<handle>`, admin/break-glass `operator`; agents never run `bao
login` (ask the operator). See **agent-github-identity**.

Never merge a PR, publish, or push a protected branch. Only operator-invoked
`abcpodversemetaboostalphadeploy` may merge; other agents hand off. Protected: `develop`,
`staging`, `main`, `master`, each repo's default branch; see `/docs/BRANCH-PROTECTION.md`.

## Operator shorthand

**next** = do what's next, do not ask again. Do not open another Cursor window or run abcplan
unless asked. Worktrees are required for writes; `abcwtpr` only when named. Stop for
missing words: `abcdeploysteps` needs repo plus env; `abcreleasenotes` needs repo;
`abcparityreview` needs `podverse`; `abcworktreesclean` needs GitHub org/user;
`abcplan`/`abctestall` need the checkout.

Operator commands use fish-safe `bash` fences: no heredoc, `VAR=value` prefix, `[[ ]]`, arrays,
or angle-bracket placeholders. Use concrete values, not single-use variables. Include a concrete
`cd` for another checkout. Your own shell may use those.

## Nix, secrets, checks

Tools come from the Nix flake; no global Node. From repo root:
`eval "$(direnv export zsh)" && node --version`; if missing, prefix `./scripts/nix/with-env`.
Operator commands stay plain.

Treat every repo as public. Never commit/paste keys, tokens, passwords, real `.env` values,
decrypted secrets, database dumps, or personal data; counts and product ids are fine. Use the
repo secret script/card and `read -r -s`; after a pasted secret, tell the operator to remove that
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
