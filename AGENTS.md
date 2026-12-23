# AGENTS.md

## Git, worktree, and publish

A change is an issue, a `<type>/<slug>` branch in a sibling worktree, and a PR into `develop`
(or `main` when that is the trunk). This repo's trunk is `main`. The primary checkout is
read-only for agents: inspect only, never edit, stage, commit, stash, reset, switch branches,
clean, or push from it. Every write starts in a sibling worktree from `origin/<trunk>`; creating
it does not switch the primary branch. If the primary checkout is dirty or holds the branch,
leave it and ask; do not stash or clean it.
Every write, including plans under `.llm/plans/active/`, starts in a sibling worktree from
`origin/<trunk>` on a `<type>/<slug>` branch. Plan-only work uses `llm/<slug>` and opens a PR;
never leave plan files in the primary checkout. Do not plan when one shot suffices.

When done, commit in the worktree, push the branch, and open the PR (URL to the operator).
Open a draft only when the PR is unsafe to merge as is (incomplete, stacked, or
checks/live verification owed) or includes unmerged plan changes. The agent marks it ready as
soon as it is safe; never leave that to the operator or leave a safe PR draft.
Ask only on ambiguity, a failing check needing a decision, or an operator step. Unless told to
work in this checkout, never edit or commit there.

When a PR includes plan files with completed work, the final ready PR must not add or change
them: before marking it ready, move them to `.llm/plans/completed/`, commit and push, then
delete them in a second commit and push. They remain in history only. See **plan-completion**.

Never merge, publish, or push a protected branch unless the message or skill says so.
Protected: `develop`, `staging`, `main`, `master`, and each repo's default branch; see
`/docs/BRANCH-PROTECTION.md`.

## Operator shorthand

**next** = do what's next; a message that is only `r` repeats the prior recommendation. Do not
ask again.

One Cursor window: do not open another or run abcplan unless the message says abcplan. A
worktree is required for writes and needs no explicit command. `abcwtpr` runs only when named.

Missing words stop and ask: `abcdeploysteps`/`abcdeployrun` need `podverse` or `metaboost`,
then `alpha`, `beta`, or `production`; `abcreleasenotes` needs the repo word; `abcparityreview`
needs `podverse` today; `abcworktreesclean` needs the GitHub org or username;
`abcplan`/`abctestall` need the checkout with the work (ask if several fit).

Operator commands are a fish-safe `bash` fence: no heredoc, `VAR=value` prefix, `[[ ]]`, or
arrays. The agent's own shell may use those.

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
