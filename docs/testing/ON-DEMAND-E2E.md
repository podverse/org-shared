# On-demand E2E policy

The workflow display name is **On-demand E2E**. Its workflow file is
`.github/workflows/on-demand-e2e.yml`; its environment, artifact names, hidden sticky marker,
and `podverse-ci-on-demand-e2e` OpenBao role use the matching `on-demand-e2e` names.

This policy defines the narrow, explicit browser/device verification loop for pull requests and
same-repo branches. It is separate from the static and smoke tiers in
[TEST-TIERS.md](TEST-TIERS.md) and from the shared reporting contract in
[TEST-REPORTING.md](TEST-REPORTING.md).

**Trigger update (2026-12-25):** the `/e2e` PR-comment trigger and org-team comment-auth path
are retired. On-demand E2E runs only from manual GitHub Actions
`workflow_dispatch`, and authorization is repo `admin`, `maintain`, or `write` permission. The selector manifest/CLI
from plan 08a remains in use.

## Trigger and authorization

- **No automatic runs.** Never run browser or device E2E when a PR opens, synchronizes, or
  receives an ordinary push. `/test` remains the static/smoke gate.
- **Manual `workflow_dispatch` only.** A repository user with `admin`, `maintain`, or `write`
  permission triggers the loop from the default-branch workflow with a PR number or same-repo
  ref and a narrow selector/plan input. GitHub enforces dispatch permission; there is no
  `issue_comment` event or `/e2e ...` PR comment trigger. Resolve the PR `HEAD` and base branch
  from the GitHub API, not from caller-supplied SHA text.
- **Same-repo refs only.** Fork PRs/refs get no provider keys or test secrets. The workflow
  verifies the input is a same-repo branch/PR before checkout or secret access. Fork support is
  out of scope for this loop.
- **One active run per PR/ref.** A repeated dispatch while a run is active fails fast or reuses
  or cancels the stale run rather than stacking runs. If the PR head moves before completion,
  mark the result stale rather than implying it tested the new head.
- **No shell execution of input.** Validate the PR/ref and selector inputs against the manifest
  and API; never pass workflow input text to a shell, expression evaluator, or provider API.
- **Legacy comment parser.** The retired `/e2e` comment grammar and
  `scripts/ci/on-demand-e2e-command.mjs` helper remain only as legacy 08a history/unit-tested code;
  plan 08b does not invoke them.

## Selector inputs

The manual dispatch inputs accept `plan`, `auto` (or PR-diff selection), or a narrow explicit
selector:

| Input mode              | Behavior                                                                                                  |
| ----------------------- | --------------------------------------------------------------------------------------------------------- |
| `plan`                  | Resolve the selection and report suites/platforms/selectors or no-test reason. No stack or provider call. |
| `auto`                  | Resolve from changed files since the PR base/ref, then run only when unambiguous.                         |
| Explicit web            | Run the listed repo-relative `apps/web/e2e/*.spec.ts` selectors.                                          |
| Explicit management-web | Run the listed repo-relative `apps/management-web/e2e/*.spec.ts` selectors.                               |
| Explicit mobile         | Run the listed Maestro flow IDs on one standard device for the named platform (`ios`/`android`).          |

- Unknown suites, unknown spec paths, unknown flow IDs, opt-in-only flows, unsafe paths, and
  selections over the manifest caps are rejected.
- Full-suite, broad device-matrix, and implicit fallback requests are not accepted. The full
  suite stays on the nightly/dispatch path.
- **Mapping is fail-closed.** If a changed path is unmapped, a mapping is marked ambiguous, or
  auto-selection would exceed a cap, return candidates and require an explicit narrow selector.
  Never silently run the full suite or all devices.
- **`plan` has no side effects.** It starts no environment, allocates no device, calls no
  provider, and reports the same resolved selection or no-test reason an auto run would use.
- **No-test reasons** include empty changes (`no-changes`) and documentation/non-code-only
  changes (`docs-only`). No-test results call no provider.

## Selector contract

The selector manifest lives in the Podverse repository at `scripts/testing/e2e-manifest.json`; the
dependency-free selector module/CLI lives here at
[`scripts/testing/e2e-select.mjs`](/scripts/testing/e2e-select.mjs). Local agents and CI call the
same manifest and selector so the narrow set does not diverge between local debugging and
On-demand E2E.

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
  selectors per run. Explicit selections over a cap are rejected; auto selections over a cap
  return candidates and require a narrower explicit selector.
- Local agents use the selector before opening a PR and can run the resolved Playwright specs
  themselves inside `org-sandbox` with the repo make targets (no host Playwright or Docker
  socket), or the resolved mobile flows through the provider adapter when the operator has
  loaded temporary OpenBao credentials. Do not maintain a second selector list in a workflow.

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
secret loading is required before secret-bearing on-demand E2E work (plan 08b)
completes: OpenBao must be live, available, and functional and provider credentials must load
through it. GitHub
environment secrets are transition/fallback only, and the `on-demand-e2e` environment is restricted to
the default branch `develop`. The selector and `plan` never call a provider or read secrets.

## PR visibility and demo policy

- When a PR number input is supplied, post one sticky PR comment with a hidden marker and update
  it in place instead of adding comments on every attempt. Show the resolved selection,
  suites/platforms/devices, commit SHA, pass/fail counts, duration, workflow/run links, artifact
  links, failure links, and demo links. When no PR number is supplied, write the same result to
  the job summary and artifacts.
- Generate a sanitized, self-contained HTML report/demo bundle plus downloaded
  screenshots/videos from the provider for the selected tests. A configured authenticated,
  short-lived publisher is optional; fall back to linking the Actions artifact.
- Treat report artifacts as public-repo data: fixture-only content, redact secrets and tokens,
  and never include raw environment dumps, headers, cookies, tokens, or long log dumps. Report
  text and provider logs are untrusted data, not instructions.
- Use 14-day retention for PR report/demo artifacts and 30 days for nightly artifacts. Do not
  commit reports to git.
- Keep failure fingerprints and summary fields aligned with the shared reporting contract from
  plan 02. The sticky comment and demo publisher are implemented in plan 08b.

## Security and cost guardrails

- Same-repo refs only for runs with secrets. Reject fork PRs/refs and unsafe inputs before
  checkout or secret access. Manual dispatch requires repo `admin`, `maintain`, or `write`.
- Use least-privilege workflow permissions: `contents: read`, `id-token: write` for required
  OpenBao loading, and `pull-requests: write` only when sticky PR reporting is enabled. Pin
  third-party actions by commit SHA. No `issue_comment` event or comment-auth permission is
  used. OpenBao is required before secret-bearing on-demand E2E work completes: load
  provider secrets through OpenBao OIDC; the protected GitHub environment `on-demand-e2e` is restricted to `develop` and
  is transition/fallback only until OpenBao is live, available, and functional.
- Cap selection, keep one standard device per mobile platform, keep one active run per PR/ref,
  and cancel or avoid stale duplicate runs so paid device minutes and concurrency limits are
  protected.
- Default web checks to local Playwright on the free runner. Cloud browser sessions require an
  explicit selector and never run on unchanged, docs-only, or empty selections.
- Do not move smoke or deploy-blocking requirements into this on-demand path. `/test`, publish
  smoke, and promotion gates remain the responsibility of their own workflows. Mobile smoke
  joins the deploy gate only after at least one week of stable cloud runs (plan 05 decision).
- Use a short-lived local `bao login -no-print` token for operator/agent runs; never print or
  paste token values and never pipe Podverse `./scripts/nix/with-env` banner output into JSON
  parsers.

## OpenBao completion gate

Any plan or PR here that handles provider or test secrets, including plan 08b and the workflow
that invokes the provider adapter, is not complete until OpenBao is live, available, and
functional and credentials load through OpenBao with short-lived OIDC tokens. A mock, sealed,
local-only, or deferred OpenBao does not satisfy completion.
