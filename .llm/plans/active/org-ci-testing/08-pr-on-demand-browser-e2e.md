# 08 — On-demand PR browser/device E2E and demo reports

**Repo:** org-shared + podverse · **Covers:** R1, R2, R5, R6, R7, R9, R12–R15 · **Depends on:** 01, 02, 03, 05

## Goal

Give local agents and PR reviewers a fast, narrow browser/device verification loop. Agents pick
the smallest relevant Playwright/Maestro tests from changed files; a trusted Podverse org member
can ask for that same narrow set on a same-repo PR with a comment; the run happens in a
disposable, non-production environment through the provider-neutral cloud adapter, and the PR
gets one sticky comment with status, links, screenshots/videos, and a demo report.

## Decisions

- **No automatic PR runs.** Do not run browser/device E2E on PR open or every push. The
  existing `/test` comment remains the static/smoke gate; `/e2e` is a separate, explicit,
  selector-driven command.
- **Trigger authorization.** Only active members of the configured Podverse org team/role with
  repo `admin`, `maintain`, or `write` permission may trigger. Check org membership/team and
  repo permission server-side before any checkout with secrets; ignore/reject unauthorized
  comments without running jobs. Initial scope is same-repo PR branches only; fork PRs are not
  given provider keys or test secrets. Never execute comment text as shell; parse it against the
  manifest.
- **Narrow selection.** `scripts/testing/e2e-manifest.json` maps changed paths/tags/areas to
  the minimum web specs and Maestro flows. `/e2e plan` shows the resolved set without running;
  `/e2e auto` selects from changed files since the PR base; explicit selectors like
  `/e2e mobile ios hello-world api-health` or `/e2e web apps/web/e2e/smoke.spec.ts` are also
  accepted. If mapping is missing or ambiguous, return candidates and require an explicit
  selector; never silently run the full suite. Cap flows/specs per command and run one standard
  device per mobile platform from the plan 05 manifest.
- **Local-agent parity.** Agents use the same selector CLI before opening a PR and can run the
  selected Playwright specs locally, or the selected mobile flow through the provider adapter
  when the operator has loaded temporary credentials. Do not duplicate a second selector list
  in the workflow.
- **Ephemeral environment only.** Each run starts a private stack on the runner (throwaway
  Postgres, seeded API/web, test-assets, Metro/app build as needed), exposes only the required
  endpoints through the provider's secure tunnel, and tears everything down on `always()`.
  Do not use alpha, beta, or production, do not attach real data, and do not create public
  preview ingress. Keep one per-run random database/app secret and fixture-only seed data.
  A persistent preview namespace is out of scope unless the tunnel spike proves it necessary.
- **Vendor-neutral execution.** Use the plan 05 `device-cloud` provider interface. BrowserStack
  is the first adapter (App Automate for iOS/Android; Automate for optional web cloud);
  Playwright on the free Linux runner remains the default fast web path. Workflow logic and
  policy speak in suites/platforms/devices/selectors, not vendor API fields.
- **PR visibility and demo.** One sticky PR comment (hidden marker, updated in place) shows the
  resolved selection, devices/browsers, commit SHA, pass/fail counts, duration, failure links,
  workflow/run links, artifact links, and demo links. Generate a sanitized self-contained HTML
  report/demo bundle plus downloaded screenshots/videos from the provider. Add an optional
  authenticated short-lived publisher adapter; if it is not configured, link the Actions
  artifact/report. Keep fixture-only data public-safe, redact secrets/tokens, and use 14-day
  retention for PR artifacts (shorter signed links).

## Files

- `docs/testing/PR-ON-DEMAND-E2E.md` (new in org-shared — trigger/auth policy, command grammar,
  selector contract, ephemeral environment, demo/report rules, privacy/cost guardrails)
- `scripts/testing/e2e-select.mjs` (new in org-shared — dependency-free selector CLI/module:
  changed files + manifest -> web specs/mobile flows/devices, explicit selector validation,
  caps, optional plan output)
- `scripts/testing/e2e-select.test.mjs` (new — fixture tests for path matching, explicit
  selectors, unknown/ambiguous paths, caps, docs-only/no-selection)
- `scripts/testing/e2e-manifest.json` (new in podverse — path/area/tag mappings, smoke entries,
  web spec selectors, mobile flow IDs, standard devices, max selection caps)
- `scripts/ci/pr-e2e-command.mjs` (new in podverse — strict comment parser + auth/help output;
  tests in `scripts/ci/pr-e2e-command.test.mjs`)
- `.github/workflows/pr-e2e.yml` (new — `issue_comment` on default branch + manual
  `workflow_dispatch`; auth gate; resolves PR head SHA/base; runs selector; one concurrency per
  PR; protected `pr-e2e` environment for secrets; updates sticky comment; never checks out
  untrusted fork code with secrets)
- `scripts/ci/run-pr-e2e.sh` (new — starts/cleans ephemeral stack, launches only selected
  suites, invokes plan 05 adapter with tunnel/backend config, writes normalized summary via plan
  02)
- `scripts/ci/pr-e2e-comment.mjs` (new — create/update single sticky comment; sanitize output;
  include report/demo links and status table; no raw logs/secrets)
- `scripts/ci/publish-pr-demo.mjs` (new — builds sanitized HTML demo bundle and optionally
  uploads to configured authenticated short-lived publisher; fallback to artifact links)
- `docs/testing/PR-E2E.md` (new in podverse — operator/agent commands, local selector usage,
  environment lifecycle, demo publisher/secret names only, troubleshooting)
- `docs/testing/FULL-REPO-VERIFICATION-COMMANDS.md` (edit if local selector command needs a
  pointer; keep full local instructions intact)

## Workflow behavior

1. On a PR comment, the workflow validates command grammar and org-team + repo permission. If
   unauthorized or not `/e2e ...`, exit before checkout/secret exposure. Authorized comment gets
   an acknowledgement and one sticky comment; repeated `/e2e` while a run is active reuses or
   cancels the stale run per concurrency policy rather than stacking runs.
2. Resolve `HEAD` and PR base from the API, not comment-provided refs. Record SHA; if the PR
   head moves before completion, mark the result stale in the sticky comment rather than
   pretending it tested the new head.
3. Resolve the selector (or `plan`). If no tests are selected (for example docs-only changes),
   post the plan/no-test reason and make no provider call. For `plan`, do not start the stack.
4. For a run, start the ephemeral stack, build/cache the app artifact for the SHA, open the
   provider tunnel, run selected web/mobile suites, download normalized reports and screenshots/
   videos, always close tunnel/stack, and upload artifacts (14-day retention).
5. Update the sticky comment with final status and links; write the same concise result to the
   job summary. Report failures stay on the PR; triage (plan 06) does not file public issues for
   these on-demand runs by default.

## Security and cost guardrails

- Same-repo branches only for runs with secrets; fork PRs are rejected with a short explanation.
- Use least-privilege workflow permissions (`contents: read`, `pull-requests: write`,
  `issues: write` only if needed for comments, `id-token: write` only when OpenBao is enabled),
  pin third-party actions by SHA, and use protected GitHub environment `pr-e2e` for provider
  secrets.
- Never print secrets or dump env; treat provider logs/reports as untrusted text and redact per
  plan 02. No real personal data or production credentials in the test environment.
- Cap selection (for example max a few specs/flows), one standard device per platform, one
  active run per PR, no full suite on demand; web cloud is explicit opt-in. Cancel or avoid
  stale/duplicate runs to protect BrowserStack OSS limits.
- Do not move smoke/deploy-blocking requirements into this on-demand workflow; `/test` and
  publish/promotion gates remain plan 03.

## Verification

From org-shared and Podverse worktrees:

```bash
# org-shared
node agent-tools/guidance-inventory/check.mjs
node --test scripts/testing/e2e-select.test.mjs
# podverse
node --test scripts/ci/pr-e2e-command.test.mjs
node --test scripts/ci/device-cloud.test.mjs scripts/ci/providers/browserstack.test.mjs
```

Then on a scratch same-repo PR:

1. Comment `/e2e plan` as an authorized member; confirm resolved minimal selection and no
   provider call.
2. Comment `/e2e auto` (or a narrow explicit selector); confirm ephemeral env/tunnel starts and
   closes, sticky comment links summary/report/demo, and artifacts contain fixture-only data.
3. Try `/e2e` from an unauthorized account and a fork PR; confirm no run/secret access.
4. Use a docs-only PR and confirm no-selection response with no provider call.

## Done when

- Agents can select and run the narrowest impacted E2E set locally using the shared manifest/CLI.
- Trusted org members can trigger `/e2e plan|auto|<narrow selector>` on same-repo PRs; nobody
  else can trigger a cloud run.
- Runs use a disposable private environment and provider-neutral adapter; no alpha/beta/prod or
  public preview ingress is used, and BrowserStack limits are protected by caps/one device.
- The PR gets one sticky comment with status, links, and demo screenshots/videos/report; docs
  explain local, PR, security, and fallback behavior.
