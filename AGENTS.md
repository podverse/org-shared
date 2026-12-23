# AGENTS.md

## Git and publish

A change is an issue, a worktree, a `<type>/<slug>` branch, and a pull request into
`develop`, or into `main` when that is the trunk. This repo's trunk is `main`. Agents
commit, push that branch, and open the pull request. Name the branch in the push. The
refspec is that name.

Never merge, publish, or push a protected branch unless the current message or the active
command's skill says so. The harness asks before those commands. Protected branches are
`develop`, `staging`, and `main`, and `master` where that is the trunk.

## Primary checkout

The primary checkout is read-only for agents. Reading files and running read-only git or gh
commands there is fine. Do not edit files, stage, commit, stash, reset, clean, push a branch,
or change its branch. That includes `git checkout`, `git switch`, `git add`, `git commit`,
`git stash`, `git reset`, `git restore`, `git merge`, `git rebase`, `git cherry-pick`,
`git clean`, and branch rename or delete commands.

Any write to product, guidance, docs, scripts, tests, or git state starts in a sibling
worktree on a new `<type>/<slug>` branch from `origin/<trunk>`, following
**git-worktree-sibling**. Creating a worktree does not switch the primary checkout's branch.
If the primary checkout is dirty or already has the branch checked out, leave it alone and
ask the operator. Do not stash, switch, or clean it.

Planning-only artifacts that the operator asked to save under `.llm/plans/active/` may stay
in the current checkout. Do not write anything else there, and do not create a plan when the
request can be completed in one shot.

When an implementation is complete and its required checks pass, automatically stage and
commit in the worktree, push the named branch, and open the pull request into `develop`, or
`main` when that is the trunk. Return the pull request URL. Ask only when the request is
ambiguous, a failing check needs a decision, or the next step is operator-only. Unless the
operator explicitly tells you to work in the current checkout, do not edit or commit there.

Operator commands are a fenced `bash` block that parses in fish. No `<<` heredoc, no
`VAR=value` prefix, no `[[ ]]`, and no arrays. The agent's own shell may use those.

## Operator shorthand

**next** means what to do next. A message that is only `r` means do the previous
recommendation. Do not ask again.

One Cursor window. Do not open another window or run abcplan unless the message says
abcplan. Creating a worktree for a write is required by § Primary checkout and does not
need an explicit command. abcwtpr is used only when named.

These need an explicit word. Ask and stop when it is missing. `abcdeploysteps` and
`abcdeployrun`: `podverse` or `metaboost`, then `alpha`, `beta`, or `production`.
`abcreleasenotes`: `podverse` or `metaboost`. `abcparityreview`: the repo word. Today that
word is `podverse`. `abcworktreesclean`: the GitHub org or username. `abcplan` and
`abctestall`: the checkout that has the work. Ask when more than one fits.

## Nix

Node, npm, make, kubectl, and other tools come from the Nix flake. There is no global
Node. From the repo root, once per shell:

```bash
eval "$(direnv export zsh)" && node --version
```

If `node` is still missing, prefix with `./scripts/nix/with-env`. That starts `nix develop`.
Request full permissions so Nix can write `~/.cache/nix`. Commands for the operator stay
plain.

## Secrets

Treat every repository as public. Do not commit a private key, token, password,
service-account file, real `.env` value, decrypted secret, database dump, or a person's
email, name, phone, address, or account id. Counts and timings are fine. A product
identifier such as an app id or a team id is fine. When unsure, leave it out.

Do not put a password, token, or key in a command the operator pastes, or in chat. Use the
repo's secret script or the secret card. The script reads the value with `read -r -s` and
does not echo it. After a pasted secret, tell the operator to delete that history entry.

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
