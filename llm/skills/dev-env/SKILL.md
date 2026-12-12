---
name: dev-env
description: Read when changing org-shared dev-env, the local Podverse and MetaBoost stack.
---

# dev-env

Guidance for coding agents in `org-shared/dev-env`.

## What this directory is

Local-only tooling that runs Podverse and MetaBoost together: a generated feed corpus, one Node
server (feeds plus a stand-in Podcast Index API on port 4300), and a Makefile that calls each
sibling repo's own make targets. Nothing here ships to a deployed environment.

It is part of org-shared. Git and publish follow the root `AGENTS.md`. Merged `main` is
expected to work with the `develop` branches of podverse and metaboost.

Run it from the standalone org-shared checkout (`pv/org-shared/dev-env`), which sits beside
podverse and metaboost. The copy inside a product repo's `org-shared` submodule is pinned, and
the Makefile defaults do not point at the product checkouts from there.

This directory depends on those two products. They do not import it.

## Code

- Plain Node 24 ESM (`.mjs`), no dependencies. Keep it that way unless a dependency removes real
  work. Node comes from the org-shared flake.
- The corpus is deterministic: the same `--size` and `--seed` give the same manifest. Anything
  random goes through `src/lib/random.mjs`. Ids and GUIDs must not depend on the anchor date.
- `manifest.json` is the contract with both repos. MetaBoost's `tools/generate-data --manifest`
  and Podverse's parse read it or the feeds it lists. Change its shape only together with them.
- The stand-in directory answers only endpoints Podverse calls. Match the Podcast Index response
  shape for those.
- Sibling commands run through `direnv exec <repo>` so each repo uses its own Node, and sibling
  `make` runs as `$(SUBMAKE)` so this Makefile's variables do not leak into theirs.
- Write only `dev-env.env` in the home overrides directories. Never touch other override files.

## Tests

`make test` (`node --test`). Add a test with each corpus or directory change.

## Secrets

Treat org-shared as public. No keys, tokens, or real user data. The corpus uses generated names and
fake node addresses only.
