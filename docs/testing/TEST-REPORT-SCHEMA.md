# Shared test report contract

Every test tier and every adopting monorepo writes one machine-readable
`test-run-summary.json` (schema version 1) plus a short Markdown summary. Workflow summaries,
Actions artifacts, and the Hermes triage job read that contract instead of parsing different
ad-hoc runner logs. Policy lives in [TEST-TIERS.md](TEST-TIERS.md) and
[TEST-REPORTING.md](TEST-REPORTING.md); the JSON Schema is
[`schema.json`](/scripts/testing/test-report/schema.json).

## Emit fragments and one merged summary

A monorepo produces native runner fragments, normalizes them once, and uploads the summary with
the raw reports:

1. Configure runners to write machine-readable fragments: Playwright JSON reporter output,
   Vitest JSON reporter output, Podverse's mobile `failures.json`, or a generic JSON fragment.
2. Run `normalize.mjs` with every fragment (`--fragment`) and the repo's quarantine manifest
   (`--quarantine`). It writes `test-run-summary.json`.
3. Run `summary.mjs` to append concise Markdown to `$GITHUB_STEP_SUMMARY`, or print it to
   stdout/file.
4. Upload `test-run-summary.json` and the raw reports, screenshots, and videos as Actions
   artifacts with short retention (14 days for smoke, 30 days for nightly). Never commit report
   files to git.

```bash
node org-shared/scripts/testing/test-report/normalize.mjs \
  --tier full \
  --repo "$GITHUB_REPOSITORY" \
  --ref "$GITHUB_REF" \
  --sha "$GITHUB_SHA" \
  --workflow "$GITHUB_WORKFLOW" \
  --run-id "$GITHUB_RUN_ID" \
  --run-url "$GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID" \
  --branch develop \
  --started-at "$STARTED_AT" \
  --finished-at "$FINISHED_AT" \
  --platform linux \
  --runner github-actions \
  --fragment playwright:web:reports/web/playwright.json \
  --fragment playwright:management-web:reports/management-web/playwright.json \
  --fragment vitest:unit:reports/vitest-report.json \
  --fragment mobile-failures:reports/mobile/failures.json \
  --fragment generic:reports/api-smoke.json \
  --quarantine scripts/testing/quarantine.json \
  --out reports/test-run-summary.json

node org-shared/scripts/testing/test-report/summary.mjs \
  --summary reports/test-run-summary.json \
  --github-step-summary
```

Fragment specs are `<adapter>:<path>` or `<adapter>:<suiteId>:<path>`:

- `<adapter>:<path>` works when the input supplies or derives the suite id (`generic` has
  `suiteId`; `mobile-failures` derives `mobile-ios` / `mobile-android` from the slot platform).
- `<adapter>:<suiteId>:<path>` supplies or overrides the suite id. It is required for
  `playwright` and `vitest` unless the input includes `suiteId` (or `metadata.suiteId`).

`normalize.mjs` flags:

- `--fragment <spec>`: repeatable fragment input; at least one is required.
- `--tier <smoke|full|unit>`: required test tier.
- `--repo`, `--ref`, `--sha`, `--workflow`, `--run-id`, `--run-url`: run metadata. Defaults use
  `GITHUB_*` env vars, then `unknown`/`local`.
- `--branch <name>`: branch name; defaults to the ref with `refs/heads/` removed.
- `--started-at`, `--finished-at`: ISO timestamps; default to `--now` or the current time.
- `--platform`, `--runner`: base suite platform and runner (defaults `unknown` and `local`).
  Mobile platform comes from the slot.
- `--quarantine <path>`: quarantine manifest, a JSON array of entries.
- `--out <path>`: summary path (default `test-run-summary.json`); `-` writes stdout.
- `--now <iso>`: clock for quarantine expiry checks and default timestamps.
- `--warn-days <n>`: quarantine expiry warning window in days (default `2`).

Adapters return suites with `id`, `platform`, `runner`, `status`, `counts`, `durationMs`,
`reports`, and `failures`. Fragments with the same suite id, platform, and runner merge their
counts, durations, reports, and failures. Suites sort by id; failures sort by suite, platform,
file, test name, error type, and fingerprint. `reports` paths are relative; absolute input
paths under the working directory are relativized, and outside paths reduce to their basename.
A fragment's own path is the default report path.

## Summary schema (version 1)

Top-level fields, all required:

- `schemaVersion`: `1`.
- `repo`, `ref`, `sha`, `workflow`, `runId`, `runUrl`: run identity; `runUrl` may be empty.
- `tier`: `smoke`, `full`, or `unit`.
- `branch`: branch name.
- `startedAt`, `finishedAt`: ISO date-time strings.
- `status`: `passed`, `failed`, or `skipped`.
- `suites[]`: suite results.
- `failures[]`: normalized, redacted failures.
- `quarantine`: manifest count plus expiry warnings and errors.

Each `suites[]` item has:

- `id`: stable kebab-case suite id such as `web`, `management-web`, `api-integration`, `unit`,
  `mobile-ios`, or `mobile-android`.
- `platform` and `runner`: non-empty strings, such as `linux`/`github-actions`, or
  `ios`/`self-hosted`.
- `status`: `failed` when `counts.failed > 0` (or the runner explicitly failed), `skipped`
  when every test skipped, otherwise `passed`. Quarantined failures count under
  `counts.quarantined`, not `counts.failed`, so a suite whose only failure is quarantined
  passes.
- `counts`: `total`, `passed`, `failed`, `skipped`, `quarantined`; total equals the sum of the
  four buckets.
- `durationMs`: non-negative number of milliseconds.
- `reports`: relative paths to raw report artifacts for the suite.

Each `failures[]` item has:

- `fingerprint`: stable failure identity (see below); the triage bot's idempotency key.
- `suiteId`, `platform`, `testName`, `file`, `errorType`.
- `message` and `stackExcerpt`: redacted and bounded text (up to 2,000 characters each in the
  normalized JSON). Long logs stay in raw artifacts.
- `quarantined`: true when an active quarantine entry matches the failure.
- `existingIssue`: optional linked issue reference supplied by a caller or triage loop.

Run status is `failed` when any suite failed or `quarantine.errors` is non-empty, `skipped` when
every suite skipped, otherwise `passed`. An expired or invalid quarantine entry fails the run
even if tests passed.

## Failure fingerprints

Format:

```text
test-failure/<suiteId>/<slugified-test>/<sha256-12>
```

`sha256-12` is the first 12 hex characters of SHA-256 over these normalized parts in order:
`suiteId`, `platform`, `file`, `testName`, `errorType` (lowercased), and the normalized
`message`. Parts are separated with a NUL byte. Fingerprints are computed after redaction so
rotating tokens do not create new fingerprints.

Message normalization strips ANSI escapes and line-ending differences, replaces temporary
paths (`/tmp/...`, `/private/var/folders/...`, Windows temp directories) with `<tmp>`,
replaces host/URL/dev-server ports with `<port>`, replaces ISO dates, date-times, and clock
times with `<timestamp>`, and collapses whitespace. `<slugified-test>` lowercases the test name,
removes diacritics, turns non-alphanumeric runs into `-`, caps at 60 characters, and falls back
to `test`.

The same failure across runs must produce the same fingerprint; different error messages or
error types produce different fingerprints. Treat the fingerprint as the triage issue dedupe
key: one open issue per fingerprint. Bump `schemaVersion` if normalization or contract changes
would break existing fingerprints.

## Fragment adapters

### `playwright`

Reads Playwright's JSON reporter output (`--reporter=json` or `--add-reporter=json`). Walks
`suites[].specs[].tests[]` recursively. Test names join ancestor suite titles and the spec title
with ` > `. Statuses map `expected` and `flaky` (eventually passed) to passed, `unexpected` to
failed, and `skipped` to skipped; if `test.status` is absent, the last result status decides.
Failures take `results[].errors[].message` and `.stack`; durations use `stats.duration` or sum
result durations.

### `vitest`

Reads Vitest's JSON reporter output. Walks `testResults[].assertionResults[]`; test names use
`fullName` or `ancestorTitles` + `title` joined with ` > `. Statuses map `passed` to passed,
`failed` to failed, and `pending`, `skipped`, `todo`, `disabled` to skipped. Failures split
`failureMessages` into the first-line message and full stack excerpt. A failed test file with no
failed assertion adds one `suite error` failure. Durations use file `startTime`/`endTime` or sum
assertion durations.

### `mobile-failures`

Reads Podverse's existing mobile `failures.json` shape:

```json
{
  "runId": "20261223-100000",
  "partial": false,
  "durationMs": 45000,
  "reports": ["reports/mobile/index.html", "reports/mobile/failures.json"],
  "flows": [
    {
      "name": "Hello World Smoke",
      "slug": "hello-world-smoke",
      "file": "apps/mobile/.maestro/flows/hello-world.yaml"
    }
  ],
  "slots": {
    "ios-phone": {
      "counts": { "total": 3, "passed": 2, "failed": 1, "skipped": 0, "quarantined": 0 },
      "failed": [
        {
          "flow": "Hello World Smoke",
          "slug": "hello-world-smoke",
          "error": "Assertion is false: id: home-screen is visible",
          "failedStep": { "label": "assertVisible id=home-screen", "status": "failed" }
        }
      ]
    }
  }
}
```

Expected fields are `slots.<slot>.failed[]` with `flow` (or `name`), `slug`, `error` (or
`failedStep.errorMessage`), and optional `failedStep`. Slot ids map to a platform prefix
(`ios-phone` -> `mobile-ios` / platform `ios`; Android slots map to `mobile-android`). Optional
metadata: top-level or slot `platform`, `runner`, `durationMs`, `reports`; slot `counts` (when
omitted, counts derive from `failed[]` as failed/quarantined only); and top-level `flows[]` with
`name` (or `flow`), optional `slug`, and `file` so failures carry a source file. Existing
`html`, `rawCommands`, and `screenshot` paths are added to the suite's `reports`. `partial:
true` with no counts or failures marks the suite failed.

### `generic`

Escape hatch for shell scripts: `{ suiteId, status, counts, failures[] }` with optional
`platform`, `runner`, `durationMs`, and `reports`. `status` and `counts` may be omitted; counts
derive from `failures[]` when absent. Each failure takes `testName`, `file`, `errorType`,
`message`, `stackExcerpt`, `quarantined`, and optional `existingIssue`; `message` and
`stackExcerpt` are bounded and redacted during normalization.

## Quarantine entries

Each adopting repo keeps `scripts/testing/quarantine.json` as a JSON array of entries with
`suite`, `test`, `issue`, `expires` (`YYYY-MM-DD`, UTC, inclusive through that date), and
`reason`. The normalizer matches an active entry to a failure when `suite` equals `suiteId` and
`test` equals the failure's `testName`, a `> test` suffix of `testName`, the `file` path, or a
`file` path suffix. A matched failure becomes `quarantined: true`; its suite counts move one
from `failed` to `quarantined`.

The summary's `quarantine` object contains `manifest` (relative path or `null`), `entries`
(total manifest entries), `warnings[]`, and `errors[]`. Each warning/error has `kind`, `suite`,
`test`, `issue`, `expires`, and `message`:

- `expired`: `expires` is before today; the entry is inactive and the run fails.
- `missing-issue`: no linked issue; the entry is inactive and the run fails.
- `invalid`: missing suite/test or invalid date; the entry is inactive and the run fails.
- `expiring`: active entry expires within the warning window (default 0–2 days).

Smoke skips quarantined entries; nightly runs them and reports them as quarantined, per
[TEST-TIERS.md](TEST-TIERS.md).

## Retire secrets before summaries

`redact.mjs` strips secret values while keeping diagnostic names and structure. It handles:

- `Authorization`, `Proxy-Authorization`, `Cookie`, and `Set-Cookie` header values.
- `Bearer` and `Basic` token values, plus common GitHub, AWS access-key, and JWT shapes.
- URL userinfo credentials and query parameters named password, passwd, pwd, token,
  access/refresh/id token, api key, secret, client secret, auth, session, cookie, or key.
- Env-style `NAME=value` assignments and JSON string values whose key or name looks secret
  (`SECRET`, `TOKEN`, `PASSWORD`, `API_KEY`, `PRIVATE_KEY`, `AUTH`, `COOKIE`, `SESSION`, etc.).

It keeps parameter names, header names, error types, and normal text. `normalize.mjs` applies
it before storing `testName`, `file`, `message`, `stackExcerpt`, and `existingIssue`, and
fingerprints are computed from the redacted text. `summary.mjs` applies it again to every
rendered value. The CLI is also usable directly:

```bash
node scripts/testing/test-report/redact.mjs --input report.json --output report.redacted.json
cat log.txt | node scripts/testing/test-report/redact.mjs
```

## Markdown summary

`summary.mjs` renders concise Markdown from one summary JSON:

```bash
node scripts/testing/test-report/summary.mjs --summary reports/test-run-summary.json
node scripts/testing/test-report/summary.mjs --summary reports/test-run-summary.json \
  --github-step-summary
node scripts/testing/test-report/summary.mjs --summary reports/test-run-summary.json \
  --out reports/test-run-summary.md
```

Without `--out` or `--github-step-summary` it writes to stdout. `--github-step-summary`
appends to the file named by `$GITHUB_STEP_SUMMARY` and fails when that variable is missing.
The Markdown contains overall status, total counts, duration, branch/commit, workflow/run link,
a suite table, failures with fingerprint, suite/platform, test/file, short message,
quarantined flag, artifact paths, and any quarantine warnings/errors. It never includes stack
excerpts, raw environment, headers, cookies, tokens, or long log dumps.

## Tests and adoption

The contract tests live in `scripts/testing/test-report/report.test.mjs` with sample inputs in
`fixtures/`:

```bash
node --test scripts/testing/test-report/report.test.mjs
node agent-tools/guidance-inventory/check.mjs
```

Podverse plans 03 and 04 invoke these scripts from the org-shared submodule and add the JSON
sidecars needed by its current custom Playwright reporter and Vitest/mobile scripts. Plan 08
on-demand PR runs reuse the same summary, fingerprint, and redaction contract; demo screenshots
and videos stay separate report artifacts. No Podverse files change in this contract work.
