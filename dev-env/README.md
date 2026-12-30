# org-dev-env

Local environment that runs [Podverse](https://github.com/podverse/podverse) and
[MetaBoost](https://github.com/podverse/metaboost) together, from zero to two running stacks that
talk to each other.

It owns three things and nothing else:

- **A generated feed corpus.** One seeded, deterministic set of RSS feeds (podcasts, music albums,
  and artist publisher feeds, with person credits, creator podrolls, value tags, live items, and a
  `podcast:metaBoost` tag on most content feeds) plus `manifest.json`, which lists every feed URL,
  podcast GUID, item GUID, directory id, and MetaBoost bucket id.
- **One containerized local server on port 4300.** It serves the feeds, artwork, a short silent
  audio file, and a stand-in Podcast Index API at `/api/1.0`, published only on host
  `127.0.0.1:4300` and reachable from both repo containers at `http://localhost:4300` through
  each container's loopback bridge. Corpus jobs need no Podcast Index keys. Search uses the public
  Podcast Index and needs real keys.
- **A Makefile** that drives each repo through its `org-sandbox` worktree container so normal
  development uses container-owned Linux `node_modules` and no host repo npm install or host app
  process.

Pages in the host browser use the slot-isolated loopback ports from `org-sandbox`, not the
container's Docker DNS names. `manifest.json` feed URLs point at `http://localhost:4300` so the
same manifest works from the host browser and inside both repo containers.

## Layout

This directory is `dev-env/` in the [org-shared](https://github.com/podverse/org-shared) repo.
Clone the checkouts side by side and run the commands from `org-shared/dev-env`:

```text
pv/
  podverse/
  metaboost/
  org-shared/
    dev-env/
```

The product repos' `org-shared` submodule is a pinned copy. Run this Makefile from the standalone
org-shared checkout. `PODVERSE_DIR` and `METABOOST_DIR` default to `../../podverse` and
`../../metaboost` from here. Other locations work with `PODVERSE_DIR=...` and
`METABOOST_DIR=...` on any make command.

Requirements: Docker (running), the `org-sandbox` launcher from the sibling `org-shared` checkout,
the sandbox and ingress-proxy images built by `sandbox/image/build.sh` and
`sandbox/ingress-proxy/ingress-proxy.sh build`, and Node for the org-shared `dev-env` Makefile
scripts. Product repo Node and direnv are not required on the host; both repos run inside their
Linux `org-sandbox` containers with the image's Node 26 toolchain and Linux-native
`node_modules` volumes.

## Zero to running

From `org-shared/dev-env`, one time:

```bash
make check
make install
make up
```

- `make check` validates Docker, `org-sandbox`, and both target worktrees.
- `make install` provisions container-owned Linux `node_modules` and builds packages, workers,
  and MetaBoost `generate-data` inside each worktree's `org-sandbox` container.
- `make up` writes the non-secret `dev-env.env` overrides, materializes them into both worktrees
  (real files, no `~/.config` symlink escapes inside containers), regenerates repo env files
  inside the containers, starts the shared backing infrastructure, and initializes both databases.

Seed both databases from the corpus. This uses the containerized server on port 4300 when one is
already running, and otherwise starts a temporary container for the seed and removes it afterwards:

```bash
make seed
```

`make seed` seeds MetaBoost buckets from the fetched manifest, then has Podverse parse every
corpus feed, run its local user content and simulated stats seeds, and refresh recommendations in
full. Artist feeds are publisher-medium feeds that list the music albums, so Browse Artists has
rows. Podcast, album, and artist feeds credit people with `podcast:person`, and each feed podrolls
other feeds of the same kind, so Browse People and the recommendation sections have rows. Podcast
categories repeat across shows. Artists on the Week range use the simulated stats that seed
writes. People on Recent come from those credits and do not need stats. It is safe to re-run.

Then leave the shared server running in its container and start both app dev stacks inside their
worktree containers:

```bash
make serve

../../org-shared/sandbox/bin/org-sandbox dev up --repo podverse --worktree ../../podverse --detach
../../org-shared/sandbox/bin/org-sandbox dev up --repo metaboost --worktree ../../metaboost --detach
```

`make serve` starts the `org-dev-env` service container attached to both repos' backing networks
and publishes `127.0.0.1:4300` (or `DEV_ENV_PORT`). `org-sandbox dev ports --worktree <path>`
prints the host-browser URLs for that worktree's slot, including Podverse test-assets
(`+60`), MCP (`+20`), and MetaBoost Storybook (`+80` on linked slots). `org-sandbox dev logs`,
`dev status`, and `dev down` inspect or stop a dev stack without removing its container.

Addresses for the primary slot (`slot 0`; linked worktrees use the `worktree-env` slot port
block):

| Service             | URL                     |
| ------------------- | ----------------------- |
| Podverse web        | http://localhost:3002   |
| Podverse API        | http://localhost:3000   |
| MetaBoost web       | http://localhost:4002   |
| MetaBoost API       | http://localhost:4000   |
| MetaBoost Storybook | http://localhost:6006   |
| org-dev-env server  | http://localhost:4300   |

## Make targets

| Target                     | What it does                                                         |
| -------------------------- | -------------------------------------------------------------------- |
| `make check`               | Docker, `org-sandbox`, and target worktrees are present              |
| `make install`             | Provisions/builds both repos' Linux deps in their containers         |
| `make up`                  | `link`, materializes env, infra, and DB init in both repos           |
| `make serve`               | Containerized feed server and stand-in directory on port 4300        |
| `make seed`                | Corpus, then MetaBoost and Podverse seeds; starts a temporary server |
| `make seed-metaboost-bulk` | Adds MetaBoost's faker users and bucket trees (new rows each run)    |
| `make corpus`              | Regenerates only the corpus (`SIZE=tiny\|small\|large`, `SEED=N`)    |
| `make status`              | Containerized server, `org-sandbox` status, and both overrides       |
| `make link` / `make env`   | Writes `dev-env.env`; `env` refreshes it and repo env in containers  |
| `make unlink`              | Empties `dev-env.env` and refreshes env                            |
| `make down`                | Stops dev stacks, server container, and both repos' Docker infra     |
| `make wipe CONFIRM=1`      | Deletes both repos' local Docker volumes and the corpus              |
| `make test`                | This directory's unit tests                                          |

The corpus defaults to `SIZE=small` (30 podcast and music feeds, plus artist feeds derived from
the albums) and `SEED=42`. The same size and seed always give the same ids, GUIDs, and bucket ids.
The org-shared Nix shell also exports `SIZE` as the binutils
`size` command. The Makefile uses that variable only when it is `tiny`, `small`, or `large`.
`make corpus` is enough after changing either; the server reloads the manifest when it changes.
Run `make seed` again afterwards.

## What `dev-env.env` changes

org-dev-env writes only `dev-env.env` in each home overrides directory
(`~/.config/podverse/local-env-overrides/` and `~/.config/metaboost/local-env-overrides/`). Your
other override files and any real keys in them are left alone. `make link` materializes the
override files as real files into each worktree and refreshes them into running containers; no
`~/.config` symlink escapes exist inside containers.

- **Podverse** (`ORG_DEV_ENV_DIRECTORY_URL`): the container API and workers use the stand-in
  directory at `http://localhost:4300/api/1.0` for corpus feed ids and catalog jobs. Search uses
  the public Podcast Index (`PODCAST_INDEX_PUBLIC_BASE_URL`). Empty Podcast Index keys get
  placeholders the stand-in ignores. Search needs real keys. Outbound fetches may reach loopback
  (`OUTBOUND_ALLOW_LOOPBACK`), and `http://localhost` MetaBoost tags are kept
  (`PARSER_ALLOW_INSECURE_HTTP_METABOOST`).
- **MetaBoost** (`API_RSS_ALLOW_LOOPBACK`): the container API may fetch RSS from loopback so corpus
  feeds verify and sync.

These flags are for local development only. Each app ignores them when `NODE_ENV` is `production`,
and private network ranges stay blocked. Backing services (Postgres, Valkey, MQ, Meilisearch,
Mailpit) use Docker DNS names inside containers; browser-facing URLs use
`http://localhost:<slot-port>`.

## Swapping the directory

While linked, corpus lookups use `PODCAST_INDEX_BASE_URL`, which is the stand-in. Search and
live feed ids use `PODCAST_INDEX_PUBLIC_BASE_URL`. The stand-in answers the Podcast Index
endpoints Podverse calls (`/podcasts/*`, `/episodes/*`, `/recent/data`, `/search/*`) from the
manifest, in `src/server/directory.mjs`. Another directory would be another handler there
behind the same URL.

Directory ids start at 2,000,000,001, below the range Podverse reserves for its own mocks.

## Troubleshooting

- **`make serve` says `--size must be one of tiny|small|large`.** The Nix shell's `SIZE` export
  is the binutils `size` command, not a corpus size. This Makefile ignores that value. On a
  checkout that still rejects it, run `make serve SIZE=small`.
- **`make seed` cannot reach the server.** Run `make status` and confirm the `org-dev-env`
  container is healthy at `http://localhost:4300`; `make serve` leaves it running. Inside repo
  containers `http://localhost:4300` forwards to the shared service over the backing network.
- **Podverse parses nothing.** Run `make status` and confirm the Podverse `dev-env.env` has
  `ORG_DEV_ENV_DIRECTORY_URL`. Then `make env` and restart the dev stack with
  `org-sandbox dev down` / `org-sandbox dev up`.
- **A MetaBoost boost says the feed could not be fetched.** The MetaBoost `dev-env.env` needs
  `API_RSS_ALLOW_LOOPBACK="true"`; run `make env` and restart the dev stack.
- **Port 4300 is taken.** `DEV_ENV_PORT=4310 make serve`, then the same variable on `make link`
  and `make env` so both repos point at it (the loopback bridge listens on `DEV_ENV_PORT`).
- **`make up` says no org-sandbox session.** Run `make install` first; it creates and provisions
  the worktree containers. If the container was removed, re-run `make install` (deps are reused
  from the container volumes when current).
- **Starting over.** `make wipe CONFIRM=1`, then `make install`, `make up`, and `make seed`.

## License

AGPL-3.0-only. See [LICENSE](LICENSE).
