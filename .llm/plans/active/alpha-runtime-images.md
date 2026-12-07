# Alpha runtime images still behind the base

Written 2026-12-06. Re-check every tag before acting. This is not part of
`ship-alpha` COPY-PASTA. Plans 04 and 05 leave these tags alone.

## MetaBoost database server

The base image is `postgres:19.0`. `metaboost.cc` `apps/metaboost-alpha/db`
still sets `newTag: "18.3"`, and the data directory is still Postgres 18.
Setting the tag to `19.0` before `pg_upgrade` leaves the database pod down:
the 19 image does not open an `18/docker` cluster.

That upgrade is Phase 3 of
`metaboost/.llm/plans/active/metaboost-alpha-deploy-catchup.md`. Run that.
The app pin `0.1.16-staging.4` (`f18b9cd`) is already on `main`. Do not
publish again for this.

Valkey on this cluster already moved to 9 with that pin. Do not roll that
volume back to 7.

## Podverse database server

`k.podcastdj.com` `apps/podverse-alpha/db` is already `newTag: "19.0"`.
`pg_upgrade --link` finished on 2026-12-04. The files under
`apps/podverse-alpha/db/pg19/` still name `postgres:18.3` because they read
the old cluster. Leave them until that README's retention window is over.

## Podverse pins older than the base

Live overlay on `k.podcastdj.com` `main`, app ref `5.6.0-staging.26`. The
Postgres client pin is done. Valkey and Artemis are each cleared as their own
commit.

Postgres clients shipped in `eb6c009`. Ops `newTag` and the management-api
wait image are both `19.0`. The server was already `19.0`. That commit did
not rewrite the data directory.

| Overlay | Now | Base, or the in-repo alpha overlay | Status |
| --- | --- | --- | --- |
| `apps/podverse-alpha/keyvaldb` `valkey/valkey` | `9.0.1` | `9.2.0` | cleared, below |
| `apps/podverse-alpha/mq` `apache/activemq-artemis` | `2.37.0` | `2.44.0` in `podverse/infra/k8s/alpha/mq` | cleared, below |

## Podverse Valkey — cleared

Operator decision 2026-12-06. Pin `apps/podverse-alpha/keyvaldb`
`valkey/valkey` `newTag` from `9.0.1` to `9.2.0` in its own commit on
`k.podcastdj.com` `main`. Do not change the app image pin, the Postgres client
tags, or Artemis in that commit.

`9.2.0` opens the `9.0.1` snapshot. Do not wipe the volume first. Do not roll
the image back to `9.0.1` after `9.2.0` has saved. If the pod does not become
ready, delete the keyvaldb PVC and let `9.2.0` start empty. The volume holds
cache, rate-limit counters, and short-lived login challenges. Accounts and
catalog rows stay in Postgres.

Do not change kubectl context. `git push origin main`, no force. Wait until
`podverse-alpha-keyvaldb` is Synced to that commit and Healthy.

## Podverse Artemis — cleared

Operator decision 2026-12-06. Alpha queues are disposable. Pin
`apps/podverse-alpha/mq` `apache/activemq-artemis` `newTag` from `2.37.0` to
`2.44.0` in its own commit on `k.podcastdj.com` `main`. The in-repo alpha
overlay is already `2.44.0`. Do not change the app image pin, the Postgres
client tags, or Valkey in that commit.

Do not wipe the volume first. Do not roll the image back to `2.37.0` after
`2.44.0` has written the journal. If the pod does not become ready, delete
the broker PVC and let `2.44.0` start empty. The volume holds the broker
journal. Accounts and catalog rows stay in Postgres.

Do not change kubectl context. `git push origin main`, no force. Wait until
`podverse-alpha-mq` is Synced to that commit and Healthy.
