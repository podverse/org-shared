---
name: monorepo-root-scripts
description: Use when adding or renaming a root package.json script in Podverse or MetaBoost. Shared script names stay the same in both repos. Podverse is the reference when they disagree.
---

# Monorepo root scripts

A script that exists for one product stays in that repo.

## Shared names

- `lint`, `lint:fix`, `lint:build:fix`, `lint:changed`
- `build`, `build:packages`, `build:apps`
- `type-check`
- `test`, `test:unit`, `test:e2e:api`, `test:e2e:web`, `test:e2e:web:reports`, `test:reports`
- `prettier:check`, `prettier:write`
- `prepare`, `start-feature`
- `deps:init`, `deps:init:ci`
- `clean`, `clean:packages`, `clean:apps`, `clean:all`, `clean:cache`, `clean:node_modules`

`lint:build:fix` runs `scripts/dev/deps-ensure.sh root`, then `build:packages`, then `lint:fix`. Podverse also runs `scripts/dev/deps-ensure.sh mobile` after the package build, because `apps/mobile` sits outside npm workspaces.

`deps:init` reinstalls workspace dependencies and builds packages. `deps:init:ci` uses `npm ci`. Podverse's `deps:init` also installs the standalone mobile app.

Root workspace installs run inside the Linux `org-sandbox` container, normally via `make sandbox_deps` (which invokes `scripts/dev/deps-init.sh --ci --skip-clean` in container-owned Linux volumes). Never run root workspace `npm install`/`npm ci` on the macOS host. On macOS, `deps:init` manages only standalone `apps/mobile` dependencies for Podverse's native mobile exception.

## Product scripts

- Podverse: `mobile:*`, `workers:*`, `openapi:check`, `format:shell`, `build:tools`, `build:packages:prod`
- MetaBoost: `security:check`, which `lint` and `lint:fix` run with the shared checks
