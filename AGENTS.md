# AGENTS.md

## Git, worktree, and publish

A change is an issue, a `<type>/<slug>` branch in a sibling worktree, and a PR into `develop`
(or `main` here). The primary checkout is read-only: never edit, stage, commit, stash, reset,
switch branches, clean, or push from it. Every write uses a sibling worktree from
`origin/<trunk>` on a `<type>/<slug>` branch; plan-only work uses `llm/<slug>` and a draft PR
until complete. Never leave plan files in the primary checkout; skip planning if one shot
suffices.

When done, commit, push, and open the PR (URL to operator). Draft only when unsafe to merge
(incomplete, stacked, checks/live verification owed), or includes unmerged plans. Mark safe
implementation PRs ready yourself (`gh pr ready`); never ask the operator to mark or merge
one. Plan-only draft PRs stay draft and never merge. If plan content is needed in another
draft PR, move the plans into that PR instead of merging the plan draft. Ask only on
ambiguity, failing check, or operator step. Never edit or commit in the primary checkout
unless told to.

Before a PR with completed plans is ready, move them to `.llm/plans/completed/`, commit and
push, then delete them in a second commit and push; they stay in history. See **plan-completion**.

Commits must keep the operator's configured Git identity. Never override it (`-c user.name`/
`user.email`, `--author`, `GIT_AUTHOR_*`, `GIT_COMMITTER_*`) or use an agent/tool name or
placeholder email. Stop if identity is missing.

GitHub operations — including host-side network Git commands (`git clone`, `git fetch`,
`git pull`, `git ls-remote`, `git push`) and `gh issue`/`gh pr` — must use the per-operator
`podverse-agent-<handle>` GitHub App identity via OpenBao, never `gh auth login`, SSH keys, or
human GitHub credentials. Remotes stay HTTPS; a `Username for 'https://github.com':` prompt means
the command bypassed the helper — cancel it with Ctrl-C and rerun wrapped. Inside `org-sandbox`,
`gh` and `git` read the injected `/run/secrets/gh-token`; on the host, wrap commands with
`python3 llm/scripts/github-app-command.py --repo <owner>/<repo> -- <command>` (using
`AGENT_GITHUB_APP_PATH`). A local `git worktree add` needs no wrapper after the remote branch is
fetched through the helper. Whenever you tell the operator to run a host GitHub network command,
give them the complete wrapped `github-app-command.py` command to copy; never say only "pull via
the helper" or expect them to assemble the long path themselves. If OpenBao is logged out, ask the
operator to log in with the daily workstation user: `bao login -no-print -method=userpass
username=workstation-<handle>` (admin and break-glass actions use `operator` or a per-person admin
with `openbao-operator`) — never tell them to run `gh auth login`. See **agent-github-identity**.

Never merge, publish, or push a protected branch unless the message or skill says so.
Protected: `develop`, `staging`, `main`, `master`, and each repo's default branch; see
`/docs/BRANCH-PROTECTION.md`.

## Operator shorthand

**next** = do what's next. Do not ask again.

One Cursor window: do not open another or run abcplan unless the message says abcplan. A
worktree is required for writes and needs no explicit command. `abcwtpr` runs only when named.

Missing words stop and ask: `abcdeploysteps` needs `podverse` or `metaboost`, then `alpha`,
`beta`, or `production`; `abcreleasenotes` needs the repo word; `abcparityreview` needs
`podverse` today; `abcworktreesclean` needs the GitHub org or username;
`abcplan`/`abctestall` need the checkout with the work (ask if several fit).

Operator commands are a fish-safe `bash` fence: no heredoc, `VAR=value` prefix, `[[ ]]`, arrays,
or angle-bracket placeholders such as `<handle>` or `<path>`. Write concrete values directly;
introduce a shell variable only when it is actually reused or computed. Include a concrete `cd`
when commands target another repository checkout. The agent's own shell may use those.

## Nix

Tools come from the Nix flake; there is no global Node. From the repo root:
`eval "$(direnv export zsh)" && node --version`. If `node` is still missing, prefix with
`./scripts/nix/with-env`. Commands for the operator stay plain.

## Secrets

Treat every repository as public. Never commit or paste a key, token, password, real `.env`
value, decrypted secret, database dump, or personal contact/account data; counts and product
ids are fine. Use the repo secret script/card and `read -r -s`; after a pasted secret, tell the
operator to delete that history entry.

## Checks

Before other work, run `./llm/scripts/check-submodule.sh`. Stop if it fails.

Answer as briefly as conveys the point. Do not drop a command the operator must run or a
risk they need. If the work is leaving the request, say so and wait.

After an approved shell prompt, offer safe allowlist entries at task end (alpha/non-critical,
never beta/prod); explain how, rate confidence, ask; never add unasked.

## Naming and packages

Follow `org-naming`. Org-wide names are `org-*`. "Podverse" or "PV" means only the Podverse
monorepo. npm packages are `@podverse/org-*`.

Read `org-packages-release` before changing a package under `packages/` or a dependency on
`@podverse/org-*`. When an agent changes a package, that agent runs the package's own build
and tests.

## This repo

Plans live in `.llm/plans/active/` and move to `.llm/plans/completed/` when done.
`org-shared-later` is present and does not run until its gate is open.

`dev-env/` is the local Podverse and MetaBoost stack. Read the `dev-env` skill before
changing it. It does not publish. Checks: `make -C dev-env test`.
