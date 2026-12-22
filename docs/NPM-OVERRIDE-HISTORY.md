# NPM override history

Shared record of npm `overrides` decisions for repositories swept by
**abcoverridesupdate**. Read it before adding, removing, or evaluating an override. Update
it in the same change whenever an override is added, removed, restored, or kept after a
failed trial, and whenever a removal causes a regression.

This file lives in `org-shared/docs/` and is available inside each consumer at
`org-shared/docs/NPM-OVERRIDE-HISTORY.md`. Product docs record the pins that are current
now. Never delete an entry when a pin is removed; the old entry is what warns the next
sweep.

## Entry format

Add newest entries at the top of the repository's section, one block per override or
related sweep:

- **Date, repository, override, change.** `added`, `removed`, `re-added`, or `kept`.
- **Why.** Dependency chain, advisory ID or failure, and the version that fixes it.
- **Verified.** Commands or checks that passed.
- **Not verified.** Manual checks still needed, or `none`.
- **Revisit.** What must change before removing, restoring, or re-trying the override.

Do not put secrets or environment values in this file.

## Podverse (`podverse/podverse`)

### 2026-12-22 — `parse5` added

- **Change:** root `overrides.parse5` set to `8.1.1` in
  [PR #979](https://github.com/podverse/podverse/pull/979).
- **Why:** `@podverse/helpers` → `transcriptator@1.1.5` → `parse5@^7.3.0`. High advisory
  `1253787` is fixed in `8.1.1`. The audit gate reported this advisory before the
  2026-12-21 sweep; the sweep did not remove a `parse5` pin.
- **Verified:** Linux `npm ci` and `bash scripts/lib/check-audit-gate.sh "" ...` passed;
  `npm run lint` (including type-check) passed; `parseTranscriptRows` tests passed; HTML
  transcript parsing ran with `parse5@8.1.1`.
- **Not verified:** none.
- **Revisit:** remove only when `transcriptator` accepts `parse5@>=8.1.1`. Leaving the
  pin out with `^7.3.0` reintroduces the high advisory.

### 2026-12-21 — override sweep (PR #977)

- **Change:** removed root overrides `ip-address`, `postcss`, `sharp`, `fast-xml-parser`,
  `brace-expansion`, `follow-redirects`, `glob`, `uuid`, `teeny-request`, and
  `websocket-driver`, plus companion `$` pins, and the mobile `@xmldom/xmldom` override.
  Kept `minimatch` because `nodemon` and `readdir-glob` still declare `^10`.
- **Why:** the tree resolved the patched versions without those pins. `minimatch` stayed
  because removing it resolves vulnerable `10.2.6`.
- **Verified:** Linux lockfile refresh, `npm ls` and module-load checks, audit gate
  (baseline `parse5` finding unchanged), `npm run lint:build:fix`, mobile type-check.
- **Not verified:** API integration; web E2E including Next CSS and image paths that
  previously used `postcss`/`sharp`; mobile Maestro and `expo run:ios --device` USB listing
  that previously used the xmldom pin.
- **Revisit:** if CSS, image, URL listing, or another affected path regresses, restore only
  the pin that fixes it and record the failure here before the next sweep tries removal.

## MetaBoost (`podverse/metaboost`)

### 2026-12-22 — out-of-scope pins

- `@typescript/native` (toolchain alias) and `sass` (one compiler pin) stay; the sweep does
  not consider them.

### 2026-12-05 — `postcss` and `uuid` removed (PR #117)

- **Change:** removed root `postcss` and `uuid` overrides. `next` and Vite already resolve
  postcss past the 8.5.10 fix, and direct dependencies require uuid 14.
- **Verified:** lockfile refresh; `@typescript/native` still resolved to typescript 7.0.2
  per the pull request notes.
- **Not verified:** the pull request test plan boxes were not checked before merge.
- **Revisit:** if Next CSS or uuid behavior regresses, restore the specific pin and record
  the failure here before another sweep removes it.

## Other repositories

Add a `## <Repository> (<owner>/<repo>)` section when its first override decision is
recorded.
