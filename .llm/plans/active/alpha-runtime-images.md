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

Live overlay on `k.podcastdj.com` `main`, app ref `5.6.0-staging.26`. One
GitOps commit, separate from an app-image pin. Say what each line does to
existing data before the push.

| Overlay | Now | Base, or the in-repo alpha overlay |
| --- | --- | --- |
| `apps/podverse-alpha/ops` `postgres` `newTag` | `18.3` | `19.0` |
| `apps/podverse-alpha/management-api/deployment-wait-management-migrations-patch.yaml` image | `postgres:18.3` | client; server is already 19.0 |
| `apps/podverse-alpha/keyvaldb` `valkey/valkey` | `9.0.1` | `9.2.0` |
| `apps/podverse-alpha/mq` `apache/activemq-artemis` | `2.37.0` | `2.44.0` in `podverse/infra/k8s/alpha/mq` |

Postgres clients: set both to `19.0`. The server is already `19.0`. This does
not rewrite the data directory.

Valkey: `9.2.0` writes a snapshot that `9.0` cannot read. After the pin, do
not roll that volume back to `9.0.1`.

Artemis: leave `2.37.0` out of that commit. Confirm the `2.44.0` image opens
the existing data directory first. The in-repo alpha overlay is `2.44.0`.
The live cluster pin is `2.37.0`.
