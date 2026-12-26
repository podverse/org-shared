# 08b — Manual-dispatch PR E2E workflow, ephemeral environment, and demo reports

**Repo:** podverse (+ org-shared docs policy update) · **Covers:** R1, R2, R5, R6, R7, R9,
R12–R15 · **Depends on:** 03, 05 Phase C (completed), 08a selector manifest/CLI (02
report/fingerprint contract via 08a and 05), plus OpenBao live, available, and functional
(`.llm/plans/completed/openbao-platform/` and
`.llm/plans/completed/openbao-browserstack/`). **Status (2026-12-26): complete.** Implementation
merged in podverse #1096 (issue #1092). Live verification passed for plan/no-test/rejection/
busy paths, OpenBao setup-check `51904268627`, OpenBao-backed mobile run `51904339862`
(`ref=develop`, `mobile ios hello-world`, `iPhone 17 Pro-26`, 1/1, ~167s, clean artifacts, no
fallback), and the post-fix explicit local web run `51907163488` (`ref=develop`,
`web apps/web/e2e/smoke.spec.ts`, selected 2/2 passed on local Playwright Chromium, cloud gate
skipped, clean artifacts). The pre-fix local web dispatch `51905792611` exposed the skipped-
`needs` bug fixed by podverse #1102 under #1099; #1102 merged at `2604339` and #1099 closed.

**Trigger decision (2026-12-25):** the `/e2e` PR-comment trigger is retired. Plan 08b uses
manual `workflow_dispatch` only; it keeps the 08a selector CLI/manifest and the sticky PR
report/demo when a PR number input is supplied.

## Goal

Wire the 08a selector into a same-repo, manually dispatched PR/branch E2E workflow: a repo
writer triggers a narrow browser/device run from the default branch with a PR number/ref and
selector input, the job starts a disposable non-production environment, runs only the selected
specs/flows through the plan 05 provider-neutral adapter, and (when a PR number is supplied)
updates one sticky PR comment with status, links, screenshots/videos, and a sanitized demo
report.

## Decisions

- **Manual dispatch only; no automatic or comment runs.** Trigger only from
  `workflow_dispatch` on the default branch workflow, with inputs for a PR number or same-repo
  ref and a narrow selector/plan. Never listen for `issue_comment`, `/e2e ...` PR comments, PR
  open, or push. `/test` and publish/promotion smoke gates remain plan 03 and are untouched.
- **Authorization and same-repo boundary.** GitHub only allows `admin`, `maintain`, or `write`
  repository users to dispatch workflows; the workflow trusts that dispatch permission and
  verifies same-repo PR/ref inputs server-side before any checkout with secrets. Reject fork
  PRs/refs, unknown refs, and unsafe inputs without running jobs or provider calls. No org-team
  API check or comment-auth parser is required. Resolve `HEAD` and PR base from the API, not
  from caller-supplied SHA text.
- **Narrow selection only.** Use `e2e-select.mjs` and `e2e-manifest.json` from 08a; manual
  dispatch accepts `plan`, `auto`/PR-diff selection, or an explicit narrow selector. `plan`
  reports the resolved selection/no-test reason without starting a stack or provider. Missing
  or ambiguous mappings require an explicit selector; never run the full suite or broad device
  matrix on demand. Use plan 05 manifest device IDs and caps; one standard device per platform.
  The `/e2e` comment grammar and `pr-e2e-command.mjs` comment-auth path are retired/legacy; no
  workflow invokes them.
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
  fallback (`pr-e2e`) is transition-only until OpenBao is live, available, and functional,
  and the `pr-e2e` environment is restricted to the default branch `develop`.
- **PR visibility and demo.** When a PR number input is supplied, update one sticky PR comment
  (hidden marker, updated in place) with resolved selection, devices/browsers, commit SHA,
  pass/fail counts, duration, failure links, workflow/run links, artifact links, and demo
  links. When no PR number is supplied, write the same result to the job summary/artifacts
  only. Generate a sanitized self-contained HTML report/demo bundle plus screenshots/videos
  from the provider; optionally upload through an authenticated short-lived publisher or fall
  back to Actions artifact links. Keep fixture-only data public-safe, redact secrets/tokens,
  and use 14-day retention for PR/cloud demo artifacts (nightly stays 30 days).
- **Concurrency, fail-fast busy check, and cost.** Allow at most **1 active CI cloud E2E run**
  across both `nightly-e2e.yml` and `pr-e2e.yml`. Before starting any stack or BrowserStack
  call, check the GitHub Actions API for any in-progress cloud E2E run (and guard against
  simultaneous race triggers). If another CI cloud run is active — whether nightly or another
  manual PR run — fail fast with zero BrowserStack calls and, when a PR number is supplied,
  update the sticky comment explaining why it was skipped with a link to the active run (do not
  silently queue multiple CI cloud runs). If the PR head moves before completion, mark the
  result stale in the sticky comment rather than pretending it tested the new head. Selection
  caps, one device per platform, one active run per PR/ref, and the single-active-CI-run cap
  keep at least 1 BrowserStack parallel reserved for opt-in local runs.
- **Triage boundary.** Report failures stay on the PR sticky comment (or job summary when no
  PR input); plan 06 triage does not file public issues for manual PR runs by default.

## Files

- `.github/workflows/pr-e2e.yml` (new — `workflow_dispatch` only on the default branch with PR
  number/ref and selector inputs; actor/repo-permission and same-repo checks; resolves PR head
  SHA/base; runs selector; one concurrency per PR/ref; `pr-e2e` environment restricted to
  `develop` for transition/fallback secrets; updates sticky comment only when PR input is
  supplied; never checks out fork/untrusted code with secrets)
- `scripts/ci/run-pr-e2e.sh` (new — starts/cleans ephemeral stack, launches only selected
  suites, invokes plan 05 adapter with tunnel/backend config, writes normalized summary via plan 02)
- `scripts/ci/pr-e2e-comment.mjs` (new — create/update a single sticky comment when a PR number
  is supplied; sanitize output; include report/demo links and status table; no raw logs/secrets)
- `scripts/ci/publish-pr-demo.mjs` (new — builds sanitized HTML demo bundle and optionally
  uploads to configured authenticated short-lived publisher; fallback to artifact links)
- `docs/testing/PR-E2E.md` (edit — add manual-dispatch workflow behavior, inputs, authorization,
  environment lifecycle, demo publisher/secret names only, troubleshooting; mark `/e2e` PR
  comment grammar retired; keep 08a local selector docs intact)
- Deprecate `scripts/ci/pr-e2e-command.mjs` comment-trigger usage in docs/policy (keep or remove
  the legacy helper only if no remaining consumers; coordinate with org-shared policy docs).
- Do not edit org-shared docs unless the 08a contract needs a correction; coordinate that change
  on a policy branch/PR. Do not edit 03 smoke/publish files, 05 provider/manifest files, or 04
  nightly files from this branch.

## Workflow behavior

1. A repository writer (`admin`, `maintain`, or `write`) manually dispatches `pr-e2e.yml` from
   the default branch with a PR number or same-repo ref and a narrow selector/plan. GitHub
   enforces dispatch permission; the workflow checks same-repo refs and rejects forks/unsafe
   inputs before checkout/secret exposure. Before starting any stack or provider call, check
   for any in-progress `nightly-e2e.yml` or `pr-e2e.yml` cloud run; if busy, fail fast, make
   zero provider calls, and (if a PR number is supplied) update the sticky comment with the
   reason and active run link.
2. Resolve `HEAD` and PR base from the API, not caller-provided SHA text. Record SHA; if the PR
   head moves before completion, mark the result stale in the sticky comment.
3. Resolve the selector (or `plan`). If no tests are selected (for example docs-only changes),
   report the plan/no-test reason and make no provider call. For `plan`, do not start the stack.
4. For a run, start the ephemeral stack on `ubuntu-latest`, verify native fingerprint parity
   with the cached `internal` dev-client binary (re-upload to BrowserStack only if missing or
   expired; never trigger `eas build` from `pr-e2e.yml`), open the per-run provider tunnel, run
   selected web/mobile suites, download normalized reports and screenshots/videos, always close
   tunnel/stack, and upload artifacts (14-day retention).
5. When a PR number input is supplied, update the single sticky comment with final status and
   links; always write the concise result to the job summary.

## Security and cost guardrails

- Manual dispatch from the default branch by repo `admin`/`maintain`/`write` only; same-repo
  PRs/refs only for runs with secrets; fork PRs/refs are rejected with a short explanation.
- Use least-privilege workflow permissions (`contents: read`, `id-token: write` for required
  OpenBao OIDC; add `pull-requests: write` only when sticky PR reporting is enabled), pin
  third-party actions by SHA, and load provider secrets through OpenBao; protected GitHub
  environment `pr-e2e` is restricted to `develop` and is transition-only fallback until OpenBao
  is live, available, and functional. No `issue_comment` permission/event is used.
- Never print secrets or dump env; treat provider logs/reports as untrusted text and redact per
  plan 02. No real personal data or production credentials in the test environment.
- Cap selection (for example max a few specs/flows), one standard device per platform, one
  active run per PR/ref, no full suite on demand; web cloud is explicit opt-in. Cancel or avoid
  stale/duplicate runs to protect BrowserStack OSS limits.
- Do not move smoke/deploy-blocking requirements into this on-demand workflow; `/test` and
  publish/promotion gates remain plan 03. Mobile smoke joins the deploy gate only after at
  least one week of stable cloud runs (plan 05 decision).

## Verification

From Podverse and org-shared worktrees:

```bash
# podverse
node --test scripts/ci/device-cloud.test.mjs scripts/ci/providers/browserstack.test.mjs
# org-shared
node --test scripts/testing/e2e-select.test.mjs
```

Then with a same-repo PR/branch:

1. Manually dispatch `gh workflow run pr-e2e.yml -f pr=<number> -f selector=plan`; confirm the
   resolved minimal selection and no provider call; confirm a non-writer cannot dispatch and a
   fork ref is rejected without secrets.
2. Manually dispatch a narrow selector (or `auto`); confirm the ephemeral env/tunnel starts and
   closes, the sticky comment links summary/report/demo, and artifacts contain fixture-only
   data.
3. Confirm a docs-only PR reports no selection and makes no provider call, and a dispatch with
   no PR number reports only in the job summary/artifacts.
4. Confirm an unauthorized/fork input, busy cloud run, and stale PR head fail fast with zero
   provider calls and clear summary/sticky status.
5. With OpenBao live, available, and functional, run an authorized same-repo manual cloud E2E
   and confirm provider/tunnel credentials load through OpenBao OIDC (no fallback), logs/
   artifacts are clean, and `bao status`/secret-path access are healthy.

### Live verification record (2026-12-26)

- `pr-e2e.yml` run `51901503945` (PR #1096, `selector=plan`): `needs-explicit`/`ambiguous-path`,
  no provider call, sticky comment updated.
- `pr-e2e.yml` run `51901506901` (`ref=develop`, `selector=plan`): `no-tests`/`no-changes`, job
  summary/artifacts only.
- `pr-e2e.yml` run `51901509484` (`ref=refs/tags/v1`): rejected `invalid-ref` before secrets.
- `pr-e2e.yml` run `51901666336` (PR #1096, `selector=full`): rejected `unknown-command`, sticky
  comment updated.
- `pr-e2e.yml` run `51901813583` (`ref=llm/openbao-signing-plans`, `selector=plan`):
  `no-tests`/`docs-only`, no provider call.
- `pr-e2e.yml` runs `51903948116` and `51901816002`: `cloud-busy` fail-fast with zero provider
  calls; PR #1096 sticky comment carried the `cloud-busy` notice and active-run link.
- `pr-e2e.yml` run `51904339862` (`ref=develop`, `selector=mobile ios hello-world`): passed on
  `iPhone 17 Pro-26` (1/1, ~167s, BrowserStack build
  `c33b9559e9f192f6e585186511c5cce134183fc3`); logs show `openbao-provider-wrapper` loaded 2
  BrowserStack keys and 1 Expo key via OIDC with no fallback; `pr-e2e-run`/`pr-e2e-report`
  artifacts are clean with no secret values; job summary/artifacts only (no PR input).
- `nightly-e2e.yml` setup-check run `51904268627` (`mode=setup`, `develop`) passed: OIDC loaded
  both provider credentials and BrowserStack plan + Expo auth APIs returned HTTP 200.
- `pr-e2e.yml` run `51905792611` (`ref=develop`, `selector=web apps/web/e2e/smoke.spec.ts`)
  resolved `selected`/`run_web=true`/`run_mobile=false` and correctly skipped the cloud gate,
  but `Run selected PR E2E` also skipped because the `run` job's `needs: [resolve, gate]`
  condition lacked `always()`. Fixed in podverse #1102 (merged at `2604339`; #1099 closed).
- `pr-e2e.yml` run `51907163488` (`ref=develop`, `selector=web apps/web/e2e/smoke.spec.ts`,
  post-fix): `Run selected PR E2E` ran with the cloud busy gate skipped; local Playwright
  Chromium passed 2/2 (`apps/web/e2e/smoke.spec.ts`, suite 946ms, total 2m13s); report and demo
  artifacts clean, one sanitized screenshot asset, no provider/OIDC calls. Unit tests cover
  stale-head marking; `pr-e2e` has zero secrets and stays restricted to `develop`.

## OpenBao completion gate

This plan is not complete until OpenBao is live, available, and functional, and the
`pr-e2e.yml` provider/tunnel path successfully loads its credentials through OpenBao with
short-lived OIDC tokens. GitHub environment secrets `pr-e2e` may be used only as transition
bootstrap or runtime fallback; a mock, sealed, or deferred OpenBao does not satisfy completion.

## Done when

- Repo writers can manually dispatch `pr-e2e.yml` from the default branch with a PR/ref and
  narrow selector; no `/e2e` comment trigger or `issue_comment` event exists; same-repo refs
  only.
- Runs use the 08a selector manifest/CLI, a disposable private environment, and the
  provider-neutral adapter from plan 05; no alpha/beta/prod or public preview ingress is used,
  and BrowserStack limits are protected by caps/one device.
- When a PR number input is supplied, the PR gets one sticky comment with status, links, and
  demo screenshots/videos/report; without a PR input the same result lands in the job summary/
  artifacts; docs explain access, inputs, local, security, and fallback behavior.
- OpenBao is live, available, and functional; provider/tunnel credentials load through OpenBao
  for the workflow, with environment-secret fallback only transitional and `pr-e2e` restricted
  to `develop`.
- `/test` and publish/promotion gates from plan 03 remain unchanged and are never satisfied by
  manual PR runs.
