---
name: dev-env
description: Read when changing org-shared dev-env, the local Podverse and MetaBoost stack.
---

# dev-env

Guidance for coding agents in `org-shared/dev-env`.

## What this directory is

Local-only tooling that runs Podverse and MetaBoost together inside their `org-sandbox`
containers: a generated feed corpus, one containerized Node server (feeds plus a stand-in Podcast
Index API on port 4300), and a Makefile that drives each sibling repo inside its org-sandbox
worktree container. Nothing here ships to a deployed environment.

It is part of org-shared. Git and publish follow the root `AGENTS.md`. Merged `main` is
expected to work with the `develop` branches of podverse and metaboost.

Run it from the standalone org-shared checkout (`pv/org-shared/dev-env`), which sits beside
podverse and metaboost. The copy inside a product repo's `org-shared` submodule is pinned, and
the Makefile defaults do not point at the product checkouts from there.

This directory depends on those two products. They do not import it.

## Code

- Plain Node 24 ESM (`.mjs`), no dependencies. Keep it that way unless a dependency removes real
  work. Node comes from the org-shared flake for the dev-env orchestration scripts.
- The corpus is deterministic: the same `--size` and `--seed` give the same manifest. Anything
  random goes through `src/lib/random.mjs`. Ids and GUIDs must not depend on the anchor date.
- `manifest.json` is the contract with both repos. MetaBoost's `tools/generate-data --manifest`
  reads the manifest fetched from `http://localhost:<DEV_ENV_PORT>/manifest.json` inside its
  container; Podverse's parse reads the feeds it lists through the stand-in directory. Change its
  shape only together with them.
- The stand-in directory answers only endpoints Podverse calls. Match the Podcast Index response
  shape for those.
- `make check` validates Docker, `org-sandbox`, and target worktrees; do not reintroduce host repo
  `direnv` or product Node/npm app execution. Repo deps/builds/env setup/seeds/dev servers run in
  the worktree containers via `org-sandbox` (`deps`, `exec`, `dev`).
- `make serve` and temporary seed servers run in the hardened `org-dev-env` container from the
  `org-sandbox` image, attached to both repos' backing networks and publishing only
  `127.0.0.1:${DEV_ENV_PORT}`. Inside repo containers `http://localhost:${DEV_ENV_PORT}` forwards
  to that service via the sandbox loopback bridge.
- Write only `dev-env.env` in the home overrides directories. Never touch other override files;
  `org-sandbox refresh-env` materializes them as real files into the worktrees.

## Tests

`make test` (`node --test`). Add a test with each corpus, directory, or container-command change.

## Secrets

Treat org-shared as public. No keys, tokens, or real user data. The corpus uses generated names and
fake node addresses only.
