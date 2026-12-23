# Test report scripts

Dependency-free ESM tools for the shared test report contract. Read
[docs/testing/TEST-REPORT-SCHEMA.md](/docs/testing/TEST-REPORT-SCHEMA.md) for the schema,
fingerprint rules, adapter shapes, quarantine behavior, and redaction rules.

## Files

- `schema.json` — JSON Schema for `test-run-summary.json` (schema version 1).
- `normalize.mjs` — merge adapter fragments and quarantine metadata into
  `test-run-summary.json`.
- `summary.mjs` — render concise Markdown to stdout, a file, or `$GITHUB_STEP_SUMMARY`.
- `fingerprint.mjs` — stable fingerprint and message normalization helpers.
- `redact.mjs` — redact secret values in report text; also usable as a CLI.
- `report.test.mjs`, `fixtures/` — contract tests and sample fragments.

## Usage

From an adopting repo root where org-shared is checked out at `org-shared/`:

```bash
node org-shared/scripts/testing/test-report/normalize.mjs \
  --tier smoke \
  --repo "$GITHUB_REPOSITORY" \
  --ref "$GITHUB_REF" \
  --sha "$GITHUB_SHA" \
  --workflow "$GITHUB_WORKFLOW" \
  --run-id "$GITHUB_RUN_ID" \
  --run-url "$GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID" \
  --platform linux \
  --runner github-actions \
  --fragment playwright:web:reports/web/playwright.json \
  --fragment vitest:unit:reports/vitest-report.json \
  --quarantine scripts/testing/quarantine.json \
  --out reports/test-run-summary.json

node org-shared/scripts/testing/test-report/summary.mjs \
  --summary reports/test-run-summary.json \
  --github-step-summary
```

## Local tests

From the org-shared root:

```bash
node --test scripts/testing/test-report/report.test.mjs
node agent-tools/guidance-inventory/check.mjs
```
