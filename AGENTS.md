# AGENTS.md

## Git and publish

A change is an issue, a worktree, a `<type>/<slug>` branch, and a pull request into
`develop`, or into `main` when that is the trunk. This repo's trunk is `main`. Agents
commit, push that branch, and open the pull request. Name the branch in the push. The
refspec is that name.

Never merge, publish, or push a protected branch unless the current message or the active
command's skill says so. The harness asks before those commands. Protected branches are
`develop`, `staging`, and `main`, and `master` where that is the trunk.

Operator commands must parse in fish. Branch types, pull request titles, and publish steps
are skills. Read the skill before that work.

## Naming

Follow `org-naming`. Org-wide repos, packages, docs, and tabs are `org-*`. "Podverse" or "PV"
means only the Podverse monorepo. npm packages are `@podverse/org-*`.

## Plans

Plans live in `.llm/plans/active/` and move to `.llm/plans/completed/` when done.

`org-shared-now` is finished. It is in `.llm/plans/completed/org-shared-now/`.

One set is active:

- `org-shared-later` — present, and not to be run until its gate is open

## Local dev stack

`dev-env/` is the local-only corpus, stand-in directory, and bring-up Makefile for Podverse and
MetaBoost. Run it from this checkout, which sits beside those two repos. It is not an npm
package and it does not publish. Its checks are `make -C dev-env test`.

## Packages

Read the `org-packages-release` skill before changing a package under `packages/` or a
dependency on `@podverse/org-*`. When an agent changes a package, that agent runs the
package's own build and tests. `node --test scripts/publish/test/*.test.mjs` checks the
release plan.

## Operator commands

Operator commands are fish-safe and go in fenced `bash` blocks. See
`.cursor/rules/fish-operator-commands.mdc`.
