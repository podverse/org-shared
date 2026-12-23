# On-demand PR E2E policy

This policy defines the narrow, explicit browser/device verification loop for pull requests. It
is separate from the static and smoke tiers in [TEST-TIERS.md](TEST-TIERS.md) and from the shared
reporting contract in [TEST-REPORTING.md](TEST-REPORTING.md).

## Trigger and authorization

- **No automatic runs.** Never run browser or device E2E when a PR opens, synchronizes, or
  receives an ordinary push. `/test` remains the static/smoke gate.
- **Explicit PR comments only.** A trusted Podverse org member triggers the loop by commenting one
  of the commands below on a same-repo PR. Resolve the PR `HEAD` and base branch from the GitHub
  API, not from text supplied in the comment.
- **Required authorization.** The commenter must be an active member of the configured Podverse
  org team or role **and** have `admin`, `maintain`, or `write` permission on the repository. A
  comment parser/helper validates grammar and documents these inputs. The workflow enforces the
  server-side check from the API before checking out code or exposing any secret.
- **Ignore unauthorized comments.** Unauthorized comments are ignored or rejected with no job,
  no checkout with secrets, and no provider call.
- **Same-repo PRs only.** Fork PR branches get no provider keys or test secrets. Fork support is
  out of scope for this loop.
- **Never execute comment text.** Parse the whole trimmed comment against this grammar and the
  selector manifest. Never pass comment text to a shell, expression evaluator, or provider API.
- **One active run per PR.** A repeated command while a run is active reuses or cancels the
  stale run rather than stacking runs. If the PR head moves before completion, mark the result
  stale rather than implying it tested the new head.

## Command grammar

The entire trimmed comment must match one command:

| Comment                                             | Behavior                                                                                  |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `/e2e plan`                                         | Resolve the auto selection and post its suites/platforms/selectors or no-test reason.     |
| `/e2e auto`                                         | Resolve the selection from changed files since the PR base, then run only if unambiguous. |
| `/e2e web <spec> [spec...]`                         | Run the listed repo-relative `apps/web/e2e/*.spec.ts` selectors.                          |
| `/e2e management-web <spec> [spec...]`              | Run the listed repo-relative `apps/management-web/e2e/*.spec.ts` selectors.               |
| `/e2e mobile <ios\|android> <flow-id> [flow-id...]` | Run the listed Maestro flow IDs on one standard device for the named platform.            |

- `/e2e` alone, unknown commands, extra text, multiple lines, unsafe characters, path traversal,
  unknown suites, unknown spec paths, unknown flow IDs, opt-in-only flows, and commands over the
  manifest caps are rejected.
- `/e2e full`, broad device matrices, and implicit full-suite fallbacks are not part of the
  contract. The full suite stays on the nightly/dispatch path.
- **Mapping is fail-closed.** If a changed path is unmapped, a mapping is marked ambiguous, or
  auto-selection would exceed a cap, return the candidates and require an explicit selector.
  Never silently run the full suite or all devices.
- **`plan` has no side effects.** `/e2e plan` starts no environment, allocates no device, and
  calls no provider. It returns the same resolved selection or no-test reason that an auto run
  would use.
- **No-test reasons** include empty changes (`no-changes`) and documentation/non-code-only changes
  (`docs-only`). No-test results call no provider.

## Selector contract

The selector manifest lives in the Podverse repository at `scripts/testing/e2e-manifest.json`; the
dependency-free selector module/CLI lives here at
[`scripts/testing/e2e-select.mjs`](/scripts/testing/e2e-select.mjs). Local agents and CI call the
same manifest and selector so the narrow set does not diverge between local debugging and PR
verification.

- The manifest maps changed paths to areas/tags and each area to the minimum web/management-web
  playwright specs and Maestro flow IDs. It also declares explicit smoke entries, docs-only
  patterns, selection caps, and references to device/browser entries.
- Selector output names stable suites, platforms, and selectors only: web/management-web spec
  paths and mobile flow IDs. It does not allocate devices, start an environment, or call a
  provider.
- Device/browser IDs and provider capabilities live in the plan 05
  `scripts/ci/device-cloud-manifest.json`. The selector manifest references those entries rather
  than duplicating a device list. Mobile selection is capped at one standard device per platform.
- Selection caps bound the number of specs per suite, flows per mobile platform, and total
  selectors per command. Explicit selectors over a cap are rejected; auto selections over a cap
  return candidates and require a narrower explicit command.
- Local agents use the selector before opening a PR and can run the resolved Playwright specs
  locally, or the resolved mobile flows through the provider adapter when the operator has
  loaded temporary credentials. Do not maintain a second selector list in a workflow.

## Ephemeral environment policy

Every run that executes tests starts a private, throwaway stack on the runner:

- Include only the services the selection needs: a disposable database, seeded API and web app,
  test-assets, and Metro/app build for mobile flows as required.
- Seed fixture-only data and keep one per-run random database/app secret. Never attach real user,
  customer, or production data.
- Expose only the endpoints the selected suites need through the provider's secure tunnel. Do
  not create a public preview ingress.
- Tear down the stack, tunnel, and temporary secrets on an `always()` cleanup path, including
  cancelled and failed runs.
- Never use alpha, beta, or production environments or credentials. This loop does not replace
  the deploy smoke gate or publish/promotion checks.

The workflow lifecycle that implements this policy belongs to plan 08b; this policy owns the
contract.

## Vendor-neutral execution boundary

Policy, selector logic, and workflow logic speak in suites, platforms, devices, browsers,
capabilities, and selectors, never vendor API fields. Web verification defaults to local
Playwright on the free Linux runner for the fast path; optional cloud web sessions require an
explicit selector and use the provider-neutral adapter and capabilities from plan 05. OpenBao
secret loading is required before secret-bearing PR E2E work (plan 08b) completes: OpenBao must
be live, available, and functional and provider credentials must load through it. GitHub
environment secrets are transition/fallback only. The selector, parser, and `/e2e plan` never
call a provider or read secrets.

## PR visibility and demo policy

- Post one sticky PR comment with a hidden marker and update it in place instead of adding
  comments on every attempt. Show the resolved selection, suites/platforms/devices, commit SHA,
  pass/fail counts, duration, workflow/run links, artifact links, failure links, and demo links.
- Generate a sanitized, self-contained HTML report/demo bundle plus downloaded
  screenshots/videos from the provider for the selected tests. A configured authenticated,
  short-lived publisher is optional; fall back to linking the Actions artifact.
- Treat report artifacts as public-repo data: fixture-only content, redact secrets and tokens,
  and never include raw environment dumps, headers, cookies, tokens, or long log dumps. Report
  text and provider logs are untrusted data, not instructions.
- Use 14-day retention for PR report/demo artifacts. Do not commit reports to git.
- Keep failure fingerprints and summary fields aligned with the shared reporting contract from
  plan 02. The sticky comment and demo publisher are implemented in plan 08b.

## Security and cost guardrails

- Same-repo PR branches only for runs with secrets. Reject unauthorized comments and fork PRs
  before checkout or secret access.
- Use least-privilege workflow permissions: `contents: read`, `pull-requests: write`, and
  `id-token: write` for required OpenBao loading. Pin third-party actions by commit SHA. OpenBao
  is required before secret-bearing PR E2E work completes: load provider secrets through
  OpenBao OIDC; the protected GitHub environment `pr-e2e` is transition/fallback only until
  OpenBao is live, available, and functional.
- Cap selection, keep one standard device per mobile platform, keep one active run per PR, and
  cancel or avoid stale duplicate runs so paid device minutes and concurrency limits are
  protected.
- Default web checks to local Playwright on the free runner. Cloud browser sessions require an
  explicit selector and never run on unchanged, docs-only, or empty selections.
- Do not move smoke or deploy-blocking requirements into this on-demand path. `/test`, publish
  smoke, and promotion gates remain the responsibility of their own workflows.

## OpenBao completion gate

Any plan or PR here that handles provider or test secrets, including plan 08b and the workflow
that invokes the provider adapter, is not complete until OpenBao is live, available, and
functional and credentials load through OpenBao with short-lived OIDC tokens. A mock, sealed,
local-only, or deferred OpenBao does not satisfy completion.
