---
name: abcresetandpreparepodverse
description: Wipe local Podverse and MetaBoost Docker data, bring the containers back, and seed them from org-shared dev-env. Leave the dev servers and the iOS app for the operator. Use when the operator runs /abcresetandpreparepodverse or says abcresetandpreparepodverse.
---

# `abcresetandpreparepodverse`

There is no repo word. Do not ask which checkout. Invoking the command is the request to
delete local Docker volumes and the dev-env corpus. Do not ask for a second confirmation.

## Where to run

Use the standalone org-shared checkout, directory `dev-env/`. Sibling checkouts default to
`../../podverse` and `../../metaboost`. Do not run these targets from a product repo's
`org-shared` submodule. The Makefile defaults do not point at the product checkouts from
there.

Load the org-shared Nix environment once in the agent shell before `make` (`direnv`). The
operator's commands stay plain. Their shell already has direnv.

## What the agent runs

From `dev-env`, in this order. Stop on the first failure. Name that command and the error.
Do not skip ahead.

1. `make check`. When Docker is not running, stop and tell the operator to start Docker
   Desktop. Do not continue.
2. When something is already listening on port 4300, stop that process before the wipe. The
   wipe deletes `dev-env/.data`. A server that was started earlier would keep serving the
   old corpus.
3. `make wipe CONFIRM=1`. This runs each repo's `local_clean` (local Docker volumes removed,
   images kept) and deletes `dev-env/.data`. Do not prune images. Do not pass any other
   confirm value.
4. `make up`. This links the dev-env overrides, prepares env, starts infra, and inits
   databases in both repos.
5. `make install` only when Podverse `apps/workers/dist/index.js` is missing, or MetaBoost
   `tools/generate-data/dist/cli.js` is missing. That target installs and builds. Leave
   `node_modules` in place when those two files exist.
6. `make seed`. That regenerates the corpus, seeds MetaBoost from the manifest, and runs
   the Podverse parse and local user-content seed. The seed starts the server on port 4300
   when nothing healthy is already there, and stops a server it started when the seed
   finishes, including when the seed fails. Do not start `make serve`. `SIZE` and `SEED`
   stay at the Makefile defaults unless the same message names other values. Do not run
   `make seed-metaboost-bulk` unless that message asks for the extra faker rows.

Do not start `npm run dev:all:watch`, `npm run mobile:dev`, or `npm run mobile:ios`.

## What this command allows

- `make check`, `make wipe CONFIRM=1`, `make up`, `make install` (only in the case above),
  and `make seed` in the standalone `dev-env/`
- Stopping the process that is listening on port 4300 so the wipe can replace the corpus

`make seed` may start the server for the seed. It stops that process before the command
returns. Do not leave a server running in the agent's session.

It does not commit, push, or open a pull request. It does not touch a remote cluster. It
does not delete `node_modules`, prune Docker images, or run `make unlink`.

## End the reply

Seed is already done. Do not tell the operator to run `make seed` again.

Do not start `make serve`. When port 4300 is already answering, say so and tell them not
to start a second one. When it is not, they start it in **Org Shared Dev Env Serve**
before the dev servers:

```bash
make serve
```

Then these, one tab each. Leave-running commands stay out of the iOS block.

**Podverse Dev** (leave running):

```bash
npm run dev:all:watch
```

**Metaboost Dev** (leave running):

```bash
npm run dev:all:watch
```

**Podverse Mobile Metro** (leave running; local API on port 3000):

```bash
npm run mobile:dev
```

**Podverse Mobile iOS** (builds and installs, then exits). Metro stays in the tab above.
The device name stays quoted:

```bash
npm run mobile:ios -- --device "iPhone 17 Pro"
```

Use `npm run dev:all:watch` for MetaBoost. `npm run dev:all` is the narrower server and is
not this command's handoff.
