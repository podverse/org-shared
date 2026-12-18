# org-dev-env

Local environment that runs [Podverse](https://github.com/podverse/podverse) and
[MetaBoost](https://github.com/podverse/metaboost) together, from zero to two running stacks that
talk to each other.

It owns three things and nothing else:

- **A generated feed corpus.** One seeded, deterministic set of RSS feeds (podcasts, music albums,
  and artist publisher feeds, with person credits, creator podrolls, value tags, live items, and a
  `podcast:metaBoost` tag on most content feeds) plus `manifest.json`, which lists every feed URL,
  podcast GUID, item GUID, directory id, and MetaBoost bucket id.
- **One local server on port 4300.** It serves the feeds, artwork, a short silent audio file, and a
  stand-in Podcast Index API at `/api/1.0`. Corpus jobs need no Podcast Index keys. Search uses
  the public Podcast Index and needs real keys.
- **A Makefile** that calls each repo's own make targets in order.

Both products read the same manifest: Podverse parses the feeds through the stand-in directory, and
MetaBoost seeds RSS buckets whose ids match each feed's `podcast:metaBoost` URL. Each repo keeps its
own E2E fixtures and seeds.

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

The product repos' `org-shared` submodule is a pinned copy. Run this Makefile from the
standalone org-shared checkout. `PODVERSE_DIR` and `METABOOST_DIR` default to `../../podverse`
and `../../metaboost` from here. Other locations work with `PODVERSE_DIR=...` and
`METABOOST_DIR=...` on any make command.

Requirements: Nix with direnv (`direnv allow` in org-shared, podverse, and metaboost) and
Docker. This directory uses the org-shared flake. Podverse runs on Node 24 and MetaBoost on
Node 26; the Makefile runs each repo's commands through that repo's own direnv environment.

## Zero to running

From `org-shared/dev-env`, one time:

```bash
make check
make install
make up
```

`make up` writes `dev-env.env` into each repo's home overrides directory, then runs each repo's
`local_env_prepare local_env_link local_setup` (env files, Docker infra, database init).

Seed both databases from the corpus. This uses the server on port 4300 when one is already
running, and otherwise starts one for the seed and stops it afterwards:

```bash
make seed
```

`make seed` seeds MetaBoost buckets from the manifest, then has Podverse parse every corpus feed,
run its local user content and simulated stats seeds, and refresh recommendations in full. Artist
feeds are publisher-medium feeds that list the music albums, so Browse Artists has rows. Podcast,
album, and artist feeds credit people with `podcast:person`, and each feed podrolls other feeds of
the same kind, so Browse People and the recommendation sections have rows. Podcast categories repeat
across shows. Artists on the Week range use the simulated stats that seed writes. People on Recent
come from those credits and do not need stats. It is safe to re-run.

Then leave three processes running, one terminal each. `make serve` is what the apps and
playback fetch. Start it before the dev servers:

```bash
make serve
```

```bash
cd ../../podverse && npm run dev:all:watch
```

```bash
cd ../../metaboost && npm run dev:all
```

Addresses:

| Service             | URL                     |
| ------------------- | ----------------------- |
| Podverse web        | http://localhost:3002   |
| Podverse API        | http://localhost:3000   |
| MetaBoost web       | http://localhost:4002   |
| MetaBoost API       | http://localhost:4000   |
| org-dev-env server   | http://localhost:4300   |

## Make targets

| Target                     | What it does                                                         |
| -------------------------- | -------------------------------------------------------------------- |
| `make check`               | Sibling checkouts, direnv, Docker, and each repo's Node are present  |
| `make install`             | Installs and builds both repos (slow; first run)                     |
| `make up`                  | `link`, then env setup, Docker infra, and DB init in both repos      |
| `make serve`               | Feed server and stand-in directory on port 4300 (leave running)      |
| `make seed`                | Corpus, then MetaBoost and Podverse seeds; starts port 4300 if down  |
| `make seed-metaboost-bulk` | Adds MetaBoost's faker users and bucket trees (new rows each run)    |
| `make corpus`              | Regenerates only the corpus (`SIZE=tiny\|small\|large`, `SEED=N`)    |
| `make status`              | Server health and both `dev-env.env` files                           |
| `make link` / `make env`   | Writes `dev-env.env`; `env` reapplies it in both repos               |
| `make unlink`              | Empties `dev-env.env` and reapplies, back to the public directory    |
| `make down`                | Stops both repos' Docker infra; data stays                           |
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
other override files and any real keys in them are left alone.

- **Podverse** (`ORG_DEV_ENV_DIRECTORY_URL`): the host API and workers use the stand-in directory
  for corpus feed ids and catalog jobs. Search uses the public Podcast Index
  (`PODCAST_INDEX_PUBLIC_BASE_URL`). Empty Podcast Index keys get placeholders the stand-in
  ignores. Search needs real keys. Outbound fetches may reach loopback (`OUTBOUND_ALLOW_LOOPBACK`),
  and `http://localhost` MetaBoost tags are kept (`PARSER_ALLOW_INSECURE_HTTP_METABOOST`).
- **MetaBoost** (`API_RSS_ALLOW_LOOPBACK`): the host API may fetch RSS from loopback so corpus feeds
  verify and sync.

These flags are for local development only. Each app ignores them when `NODE_ENV` is `production`,
and private network ranges stay blocked.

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
- **`make seed` says the server is not running.** Start `make serve` in its own terminal first.
- **Podverse parses nothing.** Run `make status` and confirm the Podverse `dev-env.env` has
  `ORG_DEV_ENV_DIRECTORY_URL`. Then `make env` and restart `npm run dev:all:watch`.
- **A MetaBoost boost says the feed could not be fetched.** The MetaBoost `dev-env.env` needs
  `API_RSS_ALLOW_LOOPBACK="true"`; run `make env` and restart `npm run dev:all`.
- **Port 4300 is taken.** `DEV_ENV_PORT=4310 make serve`, then the same variable on `make link`
  and `make env` so both repos point at it.
- **Starting over.** `make wipe CONFIRM=1`, then `make up` and `make seed`.

## License

AGPL-3.0-only. See [LICENSE](LICENSE).
