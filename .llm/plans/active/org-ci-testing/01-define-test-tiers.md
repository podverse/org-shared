# 01 — Define test tiers, deploy gate, and labels

**Repo:** org-shared · **Covers:** R1, R2, R3, R4, R7, R8, R11 · **Depends on:** none

## Goal

Write the org-wide policy that every monorepo can adopt without re-deciding what smoke, full
E2E, nightly, quarantine, and failure triage mean. This plan changes docs and labels only; no
product workflows or test code.

## Files

- `docs/testing/TEST-TIERS.md` (new)
- `docs/testing/TEST-REPORTING.md` (new)
- `docs/LABELS.md` (edit)
- `labels/labels.json` (edit)

## Policy to write

### `docs/testing/TEST-TIERS.md`

Define these tiers with a table and a short rule for each:

1. **Static** — migrations/contracts, lint, type-check, OpenAPI, builds. Runs on the existing
   `/test` gate and publish workflows. Always required.
2. **Smoke** — a small curated subset that one agent or operator can run in roughly 10 minutes
   on Linux (mobile smoke may be a separate job and budget when present). Examples from
   Podverse: root unit tests, API integration smoke, `apps/web/e2e/smoke.spec.ts`,
   `apps/management-web/e2e/smoke.spec.ts`, and explicitly tagged mobile smoke flows. Required
   before publishing/promoting/deploying. A smoke failure blocks release; it is not dismissed as
   "just E2E".
3. **Full** — every unit, API integration, Playwright config/spec, and mobile Maestro flow for
   supported phone platforms. Nightly on the default development branch at **04:00
   America/Chicago** and manually dispatchable on any ref. Not deploy-blocking.
4. **Quarantine** — a reviewed, expiring exclusion for a known bad/flaky test. Schema in
   `scripts/testing/quarantine.json` per adopting repo: `suite`, `test`, `issue`, `expires`
   (ISO date, ≤ 14 days), `reason`. Smoke skips quarantined entries; nightly still runs and
   reports them as quarantined. An expired entry must fail the run that reads it until renewed
   with a linked issue.

Include:

- Selection rules for smoke: critical user paths, deterministic fixtures, no external network
  dependency, short wall clock, no duplicated setup. Keep the list explicit (don't auto-grow by
  test duration alone).
- Branch/time semantics: nightly runs `develop` (or repo's development branch) at 04:00
  `America/Chicago`; because GitHub cron is UTC, schedule at 09:00 and 10:00 UTC and guard on
  `TZ=America/Chicago date +%H` = `04`. Manual dispatch accepts any ref.
- Deploy-gate contract: a repo's publish/promotion workflow or sync script refuses to proceed
  when the current commit is missing a successful smoke run; later GitOps deploy pins should
  reference a commit with green smoke. Smoke is the only blocking automated test tier beyond
  static checks.
- Cost rule: default to GitHub-hosted Linux runners for web/API; paid device clouds are opt-in,
  capped at one parallel until measured, and require the vendor-comparison doc in plan 05.
- On-demand PR verification (plan 08) is separate from the four tiers and the deploy gate:
  trusted org-member comment, selector-capped, disposable env/tunnel, vendor-neutral adapter.
  Mention the boundary in the policy and link the on-demand policy doc once plan 08 lands.
- Escalation for full-suite failures: product regression → normal issue/PR; bad test/flake →
  quarantine proposal or test fix; environment/infra → operator handoff.

### `docs/testing/TEST-REPORTING.md`

State the reporting and sharing contract:

- GitHub Actions is canonical: job summary + artifact containing `test-run-summary.json` and raw
  report files; retention 30 days for nightly, 14 days for smoke (adjustable by repo).
- Hermes consumes the artifact through the GitHub API and posts a concise digest to its Element
  room; Hermes state stays on the operator computer outside the repo.
- Reports contain fixture data only; never secrets, tokens, real personal data, or full env
  dumps. Public-repo artifacts are public data.
- Failure fingerprints and issue labels belong to the triage contract in plan 06.

### Labels

Add to the `monorepo` profile in `labels/labels.json` and document in `docs/LABELS.md`:

- `ci-test-bot` — opened or updated by the CI test triage app.
- `flaky-test` — known flaky test or quarantine/fix tracking.
- `test-failure` — if the triage job needs a distinct label; keep it if used by plan 06,
  otherwise omit to keep the label set small.

Keep labels generic (not Podverse-only) because MetaBoost and other monorepos adopt the same
contract. Follow the existing `triage-bot` color/style conventions.

## Verification

From the org-shared worktree root:

```bash
node agent-tools/guidance-inventory/check.mjs
node -e "JSON.parse(require('fs').readFileSync('labels/labels.json','utf8'))"
```

Do not run `labels/sync-labels.sh --apply` in this plan; applying labels to GitHub is an operator
step after merge.

## Done when

- Policy docs explain tiers, gate, nightly timezone, quarantine, reports, and cost guardrails.
- Labels are in the org list and documented.
- No workflow or product repo is edited.
