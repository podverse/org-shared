# Test tiers and deploy gate

This policy defines the org-wide test tiers, the deploy gate, quarantine rules, and cost
guardrails. Every monorepo uses the same terms so smoke, full E2E, nightly, quarantine, and
failure triage mean the same thing across repositories. Product repos implement the workflows;
org-shared keeps the policy.

## Tiers

| Tier       | Contents                                                                                                                           | Trigger                                                         | Budget target                                      | Blocks deploy? |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------- | -------------- |
| Static     | Migration and DB contracts, lint, type-check, OpenAPI, builds                                                                      | `/test`, publish workflows                                      | Current repo time                                  | Yes, already   |
| Smoke      | Curated fast subset: root unit tests, API integration smoke, web and management-web smoke specs, mobile smoke flows when available | `/test`, every staging publish, production promotion            | ≤ 10 min on Linux; separate mobile target ≤ 15 min | Yes            |
| Full       | All unit, API integration, every Playwright config/spec, and mobile Maestro flows on supported phone platforms                     | Nightly at 04:00 `America/Chicago` on `develop`; manual any ref | Hours, unattended                                  | No             |
| Quarantine | Reviewed, expiring exclusion for a known bad or flaky test                                                                         | Read by every run that uses the repo quarantine manifest        | N/A                                                | No             |

### Static

The existing static checks run on the `/test` gate and publish workflows. They are always
required. Do not move checks out of static to make a workflow faster without a separate
decision.

### Smoke

Smoke is a small, curated subset that one agent or operator can run in roughly 10 minutes on
Linux. Mobile smoke may be a separate job with a separate budget of up to 15 minutes when it is
present. Examples from Podverse are root unit tests, API integration smoke,
`apps/web/e2e/smoke.spec.ts`, `apps/management-web/e2e/smoke.spec.ts`, and explicitly tagged
mobile smoke flows.

Smoke is required before publishing, promoting, or deploying. A smoke failure blocks release;
it is not dismissed as "just E2E".

Mobile smoke stays out of the first deploy gate until the device-cloud work in plan 05 proves a
reliable cloud flow. It remains part of the Smoke tier and runs where a mobile runner is
available; the blocking gate covers the Linux-run static and smoke subset until then.

### Full

Full runs every unit, API integration, Playwright config/spec, and mobile Maestro flow for the
supported phone platforms. It runs nightly on the default development branch at **04:00
`America/Chicago`** and is manually dispatchable on any ref. A full-suite failure does not block
deploy by itself.

### Quarantine

Quarantine is a reviewed, expiring exclusion for a known bad or flaky test. Each adopting repo
keeps its entries in `scripts/testing/quarantine.json` with this schema:

- `suite` — stable suite id, such as `web` or `mobile-ios`
- `test` — spec, test, or flow identifier
- `issue` — linked tracking issue
- `expires` — ISO date, no more than 14 days from the review date
- `reason` — short explanation

Smoke skips quarantined entries. Nightly still runs them and reports them as quarantined. An
expired entry must fail the run that reads it until it is renewed with a linked issue. Do not
quarantine a smoke test to hide a product regression.

## Selecting smoke tests

Choose smoke tests using all of these rules:

- Cover critical user paths.
- Use deterministic fixtures.
- Do not depend on an external network.
- Keep the wall clock short.
- Avoid duplicated setup.
- Keep the list explicit and curated; do not auto-grow it by test duration alone.

Keep the list small and stable. Move a flaky test out to the full suite with a linked issue and
a quarantine entry rather than weakening the smoke gate.

## Branch and schedule

Nightly runs on `develop`, or the repo's default development branch, at 04:00
`America/Chicago`. Manual dispatch accepts any ref.

GitHub Actions cron is UTC and `America/Chicago` observes daylight saving time. Schedule the
nightly workflow at 09:00 and 10:00 UTC, then guard the job so it continues only when the local
hour is 4:

```bash
[[ "$(TZ=America/Chicago date +%H)" == "04" ]]
```

## Deploy-gate contract

A repo's publish or promotion workflow, or its sync script, refuses to proceed when the current
commit is missing a successful smoke run. Later GitOps deploy pins must reference a commit with
green smoke. Smoke is the only blocking automated test tier beyond static checks.

A smoke failure blocks release. A full-suite failure does not block deploy by itself; a
confirmed product regression is fixed or reverted through the normal pull request flow, and a
broken smoke test blocks publish or deploy.

## Cost guardrails

- Default to GitHub-hosted Linux runners for web and API smoke and nightly runs.
- Paid device clouds are opt-in, capped at one parallel until measured need justifies more, and
  require the vendor-comparison and setup doc from plan 05 (`docs/testing/DEVICE-CLOUD.md`).
- BrowserStack's open-source plan is already confirmed for Podverse. Do not re-apply or buy a
  paid plan; plan 05 handles API credentials and confirming plan limits.
- Keep smoke in a single Linux job where possible, and reuse the existing build instead of
  reinstalling everything in a second job.
- Store reports as Actions artifacts with bounded retention, not committed files or paid
  storage.

## Escalation for full-suite failures

| Classification     | Action                                                                                               |
| ------------------ | ---------------------------------------------------------------------------------------------------- |
| Product regression | Open or update the normal issue and fix or revert through a pull request; smoke still gates deploy   |
| Bad test or flake  | Propose a quarantine entry (≤ 14 days, linked issue) or a test fix; apply `flaky-test` when tracking |
| Environment/infra  | Hand off to the operator; a device-cloud outage is infrastructure, not a product bug                 |

Failure fingerprints, issue dedupe, and triage automation are defined by the shared report and
triage contract. See [TEST-REPORTING.md](TEST-REPORTING.md) for reporting and sharing rules.
