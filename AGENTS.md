# AGENTS.md

## Trunk repo

Commit on `main`. The push is `git push origin main`. There are no pull requests and no
`develop` branch.

Agents do not commit or push unless the operator's current message asks for that command.

## Naming

Follow `org-naming`. Org-wide repos, packages, docs, and tabs are `org-*`. "Podverse" or "PV"
means only the Podverse monorepo. npm packages are `@podverse/org-*`.

## Plans

Plans live in `.llm/plans/active/` and move to `.llm/plans/completed/` when done.

`org-shared-now` is finished. It is in `.llm/plans/completed/org-shared-now/`.

One set is active:

- `org-shared-later` — present, and not to be run until its gate is open

## Packages

Packages under `packages/` publish to npm as `@podverse/org-*` from a git tag. When an agent
changes a package, that agent runs the package's own build and tests. Agents never publish.

## Operator commands

Operator commands are fish-safe and go in fenced `bash` blocks. See
`.cursor/rules/fish-operator-commands.mdc`.
