# AGENTS.md

## Git, worktree, and publish

A change is an issue, a `<type>/<slug>` branch in a sibling worktree, and a PR into `develop`
(or `main` when that is the trunk). This repo's trunk is `main`. The primary checkout is
read-only for agents: read and inspect there, but never edit, stage, commit, stash, reset,
switch/checkout branches, clean, or push from it. Any write starts in a sibling worktree from
`origin/<trunk>`; creating it does not switch the primary checkout's branch. If the primary
checkout is dirty or holds the branch, leave it and ask; do not stash or clean it.
Any write, including a planning-only file under `.llm/plans/active/`, starts in a sibling
worktree from `origin/<trunk>` on a `<type>/<slug>` branch. A plan-only change uses
`llm/<slug>`, commits the plan there, and opens a PR; never leave plan files untracked or
modified in the primary checkout. Do not create a plan when one shot suffices.

When work is complete and its checks pass, commit in the worktree, push the named branch, and
open the PR (URL back to the operator); name the branch in the push. Open a PR as a draft only
when it is not safe to merge as is (for example, incomplete work, a stack on an unmerged PR,
or checks/live verification still owed), or when it includes plan changes whose plan has not
been merged yet. The agent marks its own PR ready as soon as it is safe to merge; do not leave
that to the operator and do not leave a safe PR in draft. Ask only for ambiguity, a failing
check needing a decision, or an operator-only step. Unless the operator says to work
in the current checkout, never edit or commit there.

When a PR includes plan files under `.llm/plans/` along with completed work, the final
ready-to-merge PR must not add or change those plan files. As the final step before marking
the PR ready, move the plan files to `.llm/plans/completed/` and commit and push that
completed state, then delete the plan files from the tree in a second commit and push. They
stay in branch history but are absent from the final PR.

Never merge, publish, or push a protected branch unless the message or active command skill
says so; the harness asks. Protected: `develop`, `staging`, `main`, `master` where they exist,
plus each repo's default branch; see `/docs/BRANCH-PROTECTION.md`.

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
