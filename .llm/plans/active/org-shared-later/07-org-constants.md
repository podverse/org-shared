# 07 — Org constants

Detailed plan for `@podverse/org-constants`. Writing this file is the whole of prompt 07.
Do not implement it in the same turn.

## Gate

Do not start `07-org-constants/01` until two repos copy the same org-wide value. On
2026-12-06 that gate is closed. The inventory below found no such value. Theme ids stay
in `@podverse/org-tokens`. Do not add them here.

`01` publishes the package. `02` and `03` wait until `@podverse/org-constants@0.1.0` is
on npm, and until that version exports the value they switch. Do not republish a version
that is already there. Do not publish an empty package.

## Inventory

Read on `origin/develop` before treating this table as current. Paths below are from
2026-12-06.

### Locales

| | Podverse | MetaBoost |
| --- | --- | --- |
| File | `packages/helpers/src/lib/constants/locales.ts` | `packages/helpers/src/locale/constants.ts` |
| List | `SUPPORTED_LOCALES`: `en-US`, `es`, `fr`, `el-GR` | `ALL_AVAILABLE_LOCALES`: `en-US`, `es` |
| Default | `DEFAULT_LOCALE` `en-US` | `DEFAULT_LOCALE` `en-US` |

The defaults match. The lists do not. Leave both files where they are. Move locale codes
only after both products agree on one list, including the same names. A shared list of
the overlap (`en-US`, `es`) would still leave each product with its own full list.

### Checked and left in the product helpers

These are product or domain values. A matching name in the other repo is not a reason
to move them.

| Podverse | MetaBoost | Why it stays |
| --- | --- | --- |
| `databaseConstants.ts` (varchar lengths, nano id) | `db/field-lengths.ts` (`EMAIL_MAX_LENGTH`, `USERNAME_MAX_LENGTH`, and the rest) | Schema limits differ. Username is 32 in Podverse and 50 in MetaBoost. |
| `serverEnv.ts` (`prod`, `beta`, `alpha`, `local`) | deploy env is not this list | Podverse's environment names. |
| `embedDemoShowcase.ts`, `embedDemoPiSeedFeeds.ts`, `embedDemoSystemAccount.ts` | none | Podverse embed demo data. |
| none as an org name or site URL | none | Contact mail is env-driven in both products. `podverse.fm` and `metaboost.cc` are product sites. |
| pagination and search debounce live in `@podverse/ui`, not this constants folder | `pagination/constants.ts`, `search/constants.ts` | List sizes and debounce. |
| none in this folder | `time/constants.ts`, `auth/auth-messages.ts`, `auth/auth-mode-constants.ts` | Time units, auth copy, signup modes. |
| none in this folder | `bucketRoles`, `managementAdminRoles`, `trust`, `invitation`, `mbrssV1` | MetaBoost domain. |

## What may be added later

A value belongs in the package only when all of these are true:

- Two repos already copy it.
- It is true for the organization, not for one product. Organization name and links
  (site, source, contact) qualify. A locale list qualifies only when both products use
  that same list.
- It is not a theme id. Those stay in `@podverse/org-tokens`.
- It is not a route, limit, tier, media type, page size, or auth message.

## Order

| File | Repo | Branch |
| --- | --- | --- |
| [01-package.md](07-org-constants/01-package.md) | org-shared | `feature/org-constants` |
| [02-podverse-adopt.md](07-org-constants/02-podverse-adopt.md) | podverse | `feature/org-constants` |
| [03-metaboost-adopt.md](07-org-constants/03-metaboost-adopt.md) | metaboost | `feature/org-constants` |

`02` and `03` are independent after `01` is on npm. Skip a repo that does not copy the
value `01` published.

## Clean branches

org-shared uses a worktree on `feature/org-constants` and a pull request into `main`.
Do not commit on `main`.

Podverse and MetaBoost each get one worktree from `origin/develop` and one pull request
into `develop`. Do not edit either primary checkout. The implementing agent commits,
pushes, and merges with a merge commit. No force push. No `--admin` while a required
check is failing. `validate` runs only after a maintainer comments `/test`. When that
check is absent, merge with `--admin`. Do not comment `/test`. Do not squash.

A swap that keeps the same value is not a behavior change. Do not file a GitHub issue
and do not add a release scratchpad entry. If the moved value would change what a person
sees, stop. That needs an issue before the first Podverse product edit.

Do not run Podverse or MetaBoost tests. End each adoption with the operator commands in
that file. Podverse commands run in the **Root** tab. MetaBoost commands run in the
**Metaboost Root** tab.

## Done when

The three files in `07-org-constants/` are on org-shared `main`, this index replaces the
stub, and nothing in `packages/constants` exists yet.
