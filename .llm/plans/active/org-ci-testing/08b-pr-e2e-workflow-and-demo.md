# 08b — On-demand PR E2E workflow, ephemeral environment, and demo reports

**Repo:** podverse (+ org-shared docs only if a policy fix is needed) · **Covers:** R1, R2, R5,
R6, R7, R9, R12–R15 · **Depends on:** 03, 05 Phase C, 08a (02 report/fingerprint contract via
08a and 05), plus OpenBao live, available, and functional (`.llm/plans/active/openbao-platform/`
and `.llm/plans/active/openbao-browserstack/`) for plan completion. Can run in parallel with 06
after 03 and 04/05 Phase C have merged. This plan is not complete until OpenBao is live,
available, and functional and PR/provider secrets load through OpenBao.

## Goal

Wire the 08a selector and trusted-comment policy into a same-repo PR workflow: a trusted
Podverse org member triggers a narrow browser/device run, the job starts a disposable
non-production environment, runs only the selected specs/flows through the plan 05
provider-neutral adapter, and updates one sticky PR comment with status, links, screenshots/
videos, and a sanitized demo report.

## Decisions

- **No automatic PR runs.** Trigger only from an explicit `/e2e ...` comment on the default
  branch workflow or manual `workflow_dispatch`; never on PR open or every push. `/e2e` is
  separate from `/test`; `/test` and publish/promotion smoke gates remain plan 03.
- **Authorization before secrets.** Validate the comment grammar with `pr-e2e-command.mjs` and
  check the actor's active Podverse org-team/role plus repo `admin`, `maintain`, or `write`
  permission before any checkout with secrets. Reject/ignore unauthorized comments and fork PRs
  without running jobs. Resolve `HEAD` and PR base from the API, not comment-provided refs.
- **Narrow selection only.** Use `e2e-select.mjs` and `e2e-manifest.json` from 08a; `/e2e plan`
  posts the resolved selection/no-test reason without starting a stack or provider. Missing or
  ambiguous mappings require an explicit selector; never run the full suite or broad device
  matrix on demand. Use plan 05 manifest device IDs and caps; one standard device per platform.
- **Ephemeral environment only.** Each run starts a private stack inside a GitHub-hosted
  `ubuntu-latest` job (throwaway Postgres, seeded API/web, test-assets, Metro as needed),
  reuses the cached `internal` dev-client binary from EAS/BrowserStack (serving live PR JS via
  Metro; if the PR changes native code so the fingerprint mismatches, post a clear notice
  instead of running against stale native code), exposes only the required endpoints through
  the provider's secure tunnel with a unique `localIdentifier`, and tears everything down on
  `always()`. Do not use alpha, beta, or production, do not attach real data, do not depend on
  the operator's workstation, and do not create public preview ingress. Keep one per-run random
  database/app secret and fixture-only seed data.
- **Vendor-neutral execution.** Invoke the plan 05 `device-cloud` provider interface and
  manifest; BrowserStack remains the first adapter (App Automate for iOS/Android; Automate for
  optional web cloud) and Playwright on the free Linux runner remains the default fast web
  path. Workflow logic speaks in suites/platforms/devices/selectors, not vendor API fields.
  OpenBao secret loading is required before this plan completes; GitHub environment secret
  fallback (`pr-e2e`) is transition-only until OpenBao is live, available, and functional.
- **PR visibility and demo.** One sticky PR comment (hidden marker, updated in place) shows
  resolved selection, devices/browsers, commit SHA, pass/fail counts, duration, failure links,
  workflow/run links, artifact links, and demo links. Generate a sanitized self-contained HTML
  report/demo bundle plus screenshots/videos from the provider; optionally upload through an
  authenticated short-lived publisher or fall back to Actions artifact links. Keep fixture-only
  data public-safe, redact secrets/tokens, and use 14-day retention for PR artifacts.
- **Concurrency, fail-fast busy check, and cost.** Allow at most **1 active CI cloud E2E run**
  across both `nightly-e2e.yml` and `pr-e2e.yml`. Before starting any stack or BrowserStack
  call, check the GitHub Actions API for any in-progress cloud E2E run (and guard against
  simultaneous race triggers). If another CI cloud run is active — whether nightly or another
  PR — fail fast with zero BrowserStack calls and update the PR's sticky comment explaining why
  it was skipped with a link to the active run (do not silently queue multiple CI cloud runs).
  If the PR head moves before completion, mark the result stale in the sticky comment rather
  than pretending it tested the new head. Selection caps, one device per platform, and the
  single-active-CI-run cap keep at least 1 BrowserStack parallel reserved for opt-in local runs.
- **Triage boundary.** Report failures stay on the PR sticky comment; plan 06 triage does not
  file public issues for on-demand runs by default.

## Files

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
- `docs/testing/PR-E2E.md` (edit — add workflow behavior, environment lifecycle, demo
  publisher/secret names only, troubleshooting; keep 08a local/command docs intact)
- Do not edit org-shared docs unless the 08a contract needs a correction; coordinate that change
  on the 08a branch/PR. Do not edit 03 smoke/publish files, 05 provider/manifest files, or 04
  nightly files from this branch.

## Workflow behavior

1. On a PR comment, validate command grammar and org-team + repo permission. If unauthorized or
   not `/e2e ...`, exit before checkout/secret exposure. An authorized comment gets an
   acknowledgement and one sticky comment. Before starting any stack or provider call, check
   for any in-progress `nightly-e2e.yml` or `pr-e2e.yml` cloud run; if busy, fail fast, make
   zero provider calls, and update the sticky comment with the reason and active run link.
2. Resolve `HEAD` and PR base from the API, not comment-provided refs. Record SHA; if the PR
   head moves before completion, mark the result stale in the sticky comment.
3. Resolve the selector (or `plan`). If no tests are selected (for example docs-only changes),
   post the plan/no-test reason and make no provider call. For `plan`, do not start the stack.
4. For a run, start the ephemeral stack on `ubuntu-latest`, verify native fingerprint parity
   with the cached `internal` dev-client binary (re-upload to BrowserStack only if missing or
   expired; never trigger `eas build` from `/e2e`), open the per-run provider tunnel, run
   selected web/mobile suites, download normalized reports and screenshots/videos, always close
   tunnel/stack, and upload artifacts (14-day retention).
5. Update the sticky comment with final status and links; write the same concise result to the
   job summary.

## Security and cost guardrails

- Same-repo branches only for runs with secrets; fork PRs are rejected with a short explanation.
- Use least-privilege workflow permissions (`contents: read`, `pull-requests: write`, `issues:
  write` only if needed for comments, `id-token: write` for required OpenBao OIDC), pin
  third-party actions by SHA, and load provider secrets through OpenBao; protected GitHub
  environment `pr-e2e` is transition-only fallback until OpenBao is live, available, and
  functional.
- Never print secrets or dump env; treat provider logs/reports as untrusted text and redact per
  plan 02. No real personal data or production credentials in the test environment.
- Cap selection (for example max a few specs/flows), one standard device per platform, one
  active run per PR, no full suite on demand; web cloud is explicit opt-in. Cancel or avoid
  stale/duplicate runs to protect BrowserStack OSS limits.
- Do not move smoke/deploy-blocking requirements into this on-demand workflow; `/test` and
  publish/promotion gates remain plan 03.

## Verification

From Podverse and org-shared worktrees:

```bash
# podverse
node --test scripts/ci/pr-e2e-command.test.mjs
node --test scripts/ci/device-cloud.test.mjs scripts/ci/providers/browserstack.test.mjs
# org-shared
node --test scripts/testing/e2e-select.test.mjs
```

Then on a scratch same-repo PR:

1. Comment `/e2e plan` as an authorized member; confirm resolved minimal selection and no
   provider call.
2. Comment `/e2e auto` (or a narrow explicit selector); confirm ephemeral env/tunnel starts and
   closes, sticky comment links summary/report/demo, and artifacts contain fixture-only data.
3. Try `/e2e` from an unauthorized account and a fork PR; confirm no run/secret access.
4. Use a docs-only PR and confirm no-selection response with no provider call.
5. With OpenBao live, available, and functional, run an authorized same-repo cloud PR E2E and
   confirm provider/tunnel credentials load through OpenBao OIDC (no fallback), logs/artifacts
   are clean, and `bao status`/secret-path access are healthy.

## OpenBao completion gate

This plan is not complete until OpenBao is live, available, and functional, and the
`pr-e2e.yml` provider/tunnel path successfully loads its credentials through OpenBao with
short-lived OIDC tokens. GitHub environment secrets `pr-e2e` may be used only as transition
bootstrap or runtime fallback; a mock, sealed, or deferred OpenBao does not satisfy completion.

## Done when

- Trusted org members can trigger `/e2e plan|auto|<narrow selector>` on same-repo PRs; nobody
  else can trigger a cloud run.
- Runs use the 08a selector/command contract, a disposable private environment, and the
  provider-neutral adapter from plan 05; no alpha/beta/prod or public preview ingress is used,
  and BrowserStack limits are protected by caps/one device.
- The PR gets one sticky comment with status, links, and demo screenshots/videos/report; docs
  explain local, PR, security, and fallback behavior.
- OpenBao is live, available, and functional; provider/tunnel credentials load through OpenBao
  for the PR workflow, with environment-secret fallback only transitional.
- `/test` and publish/promotion gates from plan 03 remain unchanged and are never satisfied by
  on-demand PR runs.
