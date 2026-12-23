# 02 — Shared test report contract and normalizer

**Repo:** org-shared · **Covers:** R7, R8, R11 · **Depends on:** none (plan 01 is merged).
Disjoint from plan 05 Phase A/B docs and the separate OpenBao loader files, so it can run
concurrently with them in separate worktrees.

## Goal

Give every test tier and every adopting monorepo one machine-readable output contract, so
workflow summaries, artifacts, and the Hermes triage job do not parse different ad-hoc logs.
The contract and scripts live in org-shared; product repos call them.

## Files

- `docs/testing/TEST-REPORT-SCHEMA.md` (new)
- `scripts/testing/test-report/schema.json` (new)
- `scripts/testing/test-report/normalize.mjs` (new)
- `scripts/testing/test-report/summary.mjs` (new)
- `scripts/testing/test-report/fingerprint.mjs` (new)
- `scripts/testing/test-report/redact.mjs` (new)
- `scripts/testing/test-report/report.test.mjs` (new)
- `scripts/testing/test-report/fixtures/` (new sample JSON inputs)

Keep the implementation dependency-free ESM using Node 26 built-ins (`node:fs`, `node:crypto`,
`node:test`). Do not add an npm package just for this.

## Contract

Define `test-run-summary.json` (schema version 1). Top level includes:

- `schemaVersion`, `repo`, `ref`, `sha`, `workflow`, `runId`, `runUrl`, `tier`
  (`smoke` | `full` | `unit`), `branch`, `startedAt`, `finishedAt`, `status`.
- `suites[]`: stable `id` (e.g. `web`, `management-web`, `api-integration`, `mobile-ios`,
  `mobile-android`), `platform`, `runner`, `status`, `counts` (`total`, `passed`, `failed`,
  `skipped`, `quarantined`), `durationMs`, and relative `reports` paths.
- `failures[]`: `fingerprint`, `suiteId`, `platform`, `testName`, `file`, `errorType`,
  `message`, `stackExcerpt`, `quarantined` boolean, optional `existingIssue`.
- `quarantine`: expiry warnings/errors from the repo manifest.

Define fingerprints as `test-failure/<suiteId>/<slugified-test>/<sha256-12>` over a normalized
key of `suiteId + platform + file + testName + errorType + normalized message`. Normalize
whitespace, temporary paths, ports, and timestamps so the same failure dedupes across runs.
Document that fingerprints are the triage bot's idempotency key.

## CLI behavior

`normalize.mjs` accepts one or more `--fragment` inputs with adapter names, merges them, applies
quarantine metadata, and writes `test-run-summary.json`:

- `playwright` — Playwright JSON reporter output.
- `vitest` — Vitest JSON reporter output.
- `mobile-failures` — Podverse's existing mobile `failures.json` shape (plus optional flow list
  metadata; document the expected fields).
- `generic` — simple `{ suiteId, status, counts, failures[] }` escape hatch for shell scripts.

`summary.mjs` renders concise Markdown from the summary:

- Overall status, counts, duration, branch/sha, run link.
- Suite table.
- Failure list with fingerprint, test/file, short message, quarantined flag, and artifact paths.
- Quarantine warnings/errors.
- Can write to stdout or append to `$GITHUB_STEP_SUMMARY`.
- Never includes raw environment, headers, cookies, tokens, or long log dumps.

`redact.mjs` strips common secret patterns (authorization headers, bearer tokens, password/
token query parameters, env-style assignments with secret-looking names) before any message is
written to the summary. Keep what is needed for diagnosis.

## Tests

`node --test scripts/testing/test-report/report.test.mjs` covers:

- merging fragments from all adapters and sorting failures deterministically,
- identical failures producing the same fingerprint across runs and different errors producing
  different fingerprints,
- quarantine matching and expired-entry reporting,
- redaction of token/password patterns,
- Markdown output including counts and no raw secret values.

## Podverse adoption note

Podverse plans 03 and 04 invoke these scripts from workflows and add the JSON sidecars needed by
the current custom Playwright reporter and Vitest/mobile scripts. Do not change Podverse in this
pull request. A later rollout can copy/reference these docs from `docs/testing/TEST-TIERS.md`.
Plan 08 on-demand PR runs reuse this summary/fingerprint/redaction contract; their demo
screenshots/videos are separate report artifacts and do not require a new summary field.

## Verification

From the org-shared worktree root:

```bash
node --test scripts/testing/test-report/report.test.mjs
node agent-tools/guidance-inventory/check.mjs
```

## Done when

- Schema, README, CLI scripts, redaction, and tests exist in org-shared.
- Docs explain how a monorepo emits fragments and one merged summary.
- No product repo files are edited.
