# AGENTS.md

## Changes

This repo has no `develop` branch. A change is still an issue, a worktree, and a pull
request into `main`. Do not commit on `main`.

Agents commit, push, and open the pull request on the working branch. `main` is protected.
Do not push it unless the current message or the plan names that push.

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

Packages under `packages/` publish to npm as `@podverse/org-*` when a pull request merges
into `main`. Leave `version` unchanged for a patch. Set it above the version on npm for a
minor or major. CI publishes that version, or the next patch, and pushes the tag. It does
not commit the patch bump. Agents never publish. See `org-packages-release`.

When an agent changes a package, that agent runs the package's own build and tests.
`node --test scripts/publish/test/*.test.mjs` checks the release plan.

## Operator commands

Operator commands are fish-safe and go in fenced `bash` blocks. See
`.cursor/rules/fish-operator-commands.mdc`.
