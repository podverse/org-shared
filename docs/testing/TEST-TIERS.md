# Test tiers and deploy gate

This policy defines the org-wide test tiers, the deploy gate, quarantine rules, and cost
guardrails. Every monorepo uses the same terms so smoke, full E2E, nightly, quarantine, and
failure triage mean the same thing across repositories. Product repos implement the workflows;
org-shared keeps the policy.

New adopters follow [ADOPTION.md](ADOPTION.md) for the per-monorepo rollout order, MetaBoost
checklist, and operator-only steps. Podverse is the reference implementation; its results are
listed in [ADOPTION.md](ADOPTION.md#podverse-reference-implementation).

## Tiers

| Tier       | Contents                                                                                                            | Trigger                                                                                     | Budget target                                      | Blocks deploy? |
| ---------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | -------------------------------------------------- | -------------- |
| Static     | Migration and DB contracts, lint, type-check, OpenAPI, builds                                                       | `/test`, publish workflows                                                                  | Current repo time                                  | Yes, already   |
| Smoke      | Curated fast subset: root unit tests, API integration smoke, web and management-web smoke specs, mobile smoke flows | `/test`, every staging publish, production promotion                                        | ≤ 10 min on Linux; separate mobile target ≤ 15 min | Yes            |
| Full       | All unit, API integration, every Playwright config/spec, and mobile Maestro flows on supported phone platforms      | Nightly at 04:00 `America/Chicago` on `develop` when relevant changes exist; manual any ref | Hours, unattended                                  | No             |
| Quarantine | Reviewed, expiring exclusion for a known bad or flaky test                                                          | Read by every run that uses the repo quarantine manifest                                    | N/A                                                | No             |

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

Mobile smoke stays out of the first deploy gate until cloud mobile smoke runs have been stable
for at least one week. It remains part of the Smoke tier and runs through the cloud job once
adopted; a cloud outage is an infrastructure handoff, not a product failure. The blocking gate
covers the Linux-run static and smoke subset until the stability window passes.

### Full

Full runs every unit, API integration, Playwright config/spec, and mobile Maestro flow for the
supported phone platforms. It runs nightly on the default development branch at **04:00
`America/Chicago`** and is manually dispatchable on any ref. A full-suite failure does not block
deploy by itself.

Scheduled full runs are **change-gated outside GitHub Actions** by the external nightly
scheduler. Compare the target SHA with the last commit that actually ran tests (success or
failure; ignore cancelled, guard-only, and change-gate-skipped runs). If the SHAs match, skip as
`no-changes`. If every changed path is documentation/non-code (`docs/**`, `**/*.md`, `.llm/**`,
`.agents/**`, `.cursor/**`, `release-notes/**`, `LICENSE`), skip as `docs-only`. Any code,
config, workflow, script, lockfile, or unknown path runs; fail closed when uncertain. Manual
`workflow_dispatch` always runs as the explicit override.

Where cheap and safe, use suite-specific path gates too: for example, skip mobile cloud jobs
when no mobile-relevant paths changed since the last mobile run. A skipped evaluation dispatches
no workflow run, so Actions history contains only actual executions. It uploads no test-summary
artifact and does not mark prior failures recovered.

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
`America/Chicago`. Scheduled nightly stays on `develop` only; manual dispatch accepts any ref.
Scheduled runs skip unchanged (`no-changes`) and docs-only (`docs-only`) changes as described
under [Full](#full); manual dispatch is the explicit override.

The nightly workflow is `workflow_dispatch`-only. A deterministic external scheduler on the bot
host computes 04:00 `America/Chicago`, reads the last-tested SHA from Actions history, applies
the time and change gates, and dispatches only when needed with a least-privilege GitHub App
credential loaded from OpenBao. GitHub Actions history shows only actual executions; the
scheduler logs skipped decisions outside Actions. See
[NIGHTLY-E2E-SCHEDULER.md](NIGHTLY-E2E-SCHEDULER.md).

## Deploy-gate contract

A repo's publish or promotion workflow, or its sync script, refuses to proceed when the current
commit is missing a successful smoke run. Later GitOps deploy pins must reference a commit with
green smoke. Smoke is the only blocking automated test tier beyond static checks.

A smoke failure blocks release. A full-suite failure does not block deploy by itself; a
confirmed product regression is fixed or reverted through the normal pull request flow, and a
broken smoke test blocks publish or deploy.

## On-demand PR and branch verification

On-demand browser/device verification is separate from the static/smoke `/test` gate and the
nightly full suite. Its full policy is in [ON-DEMAND-E2E.md](ON-DEMAND-E2E.md).

- Manual `workflow_dispatch` only, by repo `admin`, `maintain`, or `write` permission. There is
  no `/e2e` PR-comment trigger and no automatic run on PR open or push; `/test` remains the
  static/smoke gate.
- Same-repo refs only; reject forks before checkout or secret access. Resolve a PR/ref to its
  commit through the GitHub API.
- Narrow selector or `plan`/`auto` mode with selection caps. Unknown or ambiguous selections
  fail closed with candidates; never silently run the full suite or a broad device matrix.
- A disposable, runner-local, seeded environment with a secure tunnel; never alpha, beta, or
  production and never a public preview ingress. Tear down on `always()`.
- One sticky PR comment with selection, status, counts, run/artifact links, and sanitized demo
  screenshots/videos when a PR number is supplied; otherwise the job summary and artifacts.
  On-demand failures stay on the PR and are not public triage issues by default.
- `/test` checks include the curated smoke tier; full Playwright and Maestro stay nightly or
  manual-dispatch and do not block deploy by themselves.

## Device and browser cloud

Use the org-shared device-cloud comparison and provider-neutral adapter boundary from plan 05
(`docs/testing/DEVICE-CLOUD.md` and its runbook). Keep vendor env names, paths, and API details
inside the provider module/manifest, never in policy or core workflow logic; BrowserStack is
the first adapter, not a policy dependency.

- Default to free GitHub-hosted Linux runners for web/API smoke and nightly runs. Local
  simulators/emulators remain the fast debugging path.
- BrowserStack's OSS plan is already confirmed for Podverse: verify its limits and load API
  credentials through OpenBao; do not re-apply or buy a paid plan.
- Run per-job ephemeral stacks on `ubuntu-latest` with a unique tunnel and teardown on
  `always()`. Allow at most one active CI cloud run across nightly and On-demand E2E workflows;
  fail fast with a busy reply/skip and reserve at least one provider parallel for opt-in local
  runs.
- Gate scheduled mobile cloud jobs on mobile-relevant paths so unchanged, docs-only, and
  web-only changes skip with zero provider calls. Weekly/manual `internal` EAS dev-client
  builds require a native-fingerprint gate, pre-build checks, a one-attempt cap, and a 7-day
  per-platform cooldown unless the operator passes `force=true`; `beta`/`production` builds stay
  manual-only.
- Secret loading for all providers uses [OPENBAO-CI-SECRETS.md](OPENBAO-CI-SECRETS.md);
  OpenBao is required for completion and GitHub environment secrets are transition/fallback
  only.

## Cost guardrails

- Default to GitHub-hosted Linux runners for web and API smoke and nightly runs.
- Device clouds are opt-in, capped at one active CI cloud run until measured need justifies
  more, and require the vendor-comparison and setup doc from plan 05
  (`docs/testing/DEVICE-CLOUD.md`). BrowserStack's open-source plan is already confirmed for
  Podverse. Do not re-apply or buy a paid plan; plan 05 handles API credentials and confirming
  plan limits through OpenBao.
- Keep smoke in a single Linux job where possible, and reuse the existing build instead of
  reinstalling everything in a second job.
- Store reports as Actions artifacts with bounded retention (30 days nightly, 14 days
  smoke/PR/cloud demo), not committed files or paid storage. Change-gated skipped evaluations
  dispatch no Actions run and must not consume runner or device-cloud minutes.

## Escalation for full-suite failures

| Classification     | Action                                                                                               |
| ------------------ | ---------------------------------------------------------------------------------------------------- |
| Product regression | Open or update the normal issue and fix or revert through a pull request; smoke still gates deploy   |
| Bad test or flake  | Propose a quarantine entry (≤ 14 days, linked issue) or a test fix; apply `flaky-test` when tracking |
| Environment/infra  | Hand off to the operator; a device-cloud outage is infrastructure, not a product bug                 |

Failure fingerprints, issue dedupe, and triage automation are defined by the shared report and
triage contract. See [TEST-REPORTING.md](TEST-REPORTING.md) for reporting and sharing rules.
