# 08a — On-demand PR E2E selector, command contract, and policy

> **Trigger update (2026-12-25):** the `/e2e` PR-comment trigger and org-team comment-auth
> path below are retired by operator decision. The selector manifest/CLI remain; plan 08b now
> uses manual `workflow_dispatch` authorized by repo `admin`/`maintain`/`write`. Keep this
> completed plan as history; current policy lives in `docs/testing/PR-ON-DEMAND-E2E.md`.

**Repo:** org-shared + podverse · **Covers:** R1, R2, R5, R7, R9, R12–R15 · **Depends on:** none
for the selector/command/policy work (plan 01 already merged; plan 02's final report contract is
only referenced in docs), plus OpenBao live, available, and functional for plan completion. Can
start now alongside 02, 05 Phase A/B, and the separate OpenBao plans; files are disjoint. 08b
still needs 02, 03, 05 Phase C, OpenBao live/available/functional, and 08a.

## Goal

Define the narrow browser/device verification loop and trusted-comment contract: local agents
and PR reviewers resolve the smallest relevant Playwright/Maestro tests from changed files, and
a trusted Podverse org member can request that same narrow set on a same-repo PR. This plan
ships the selector CLI/manifest, comment grammar/auth helper, and policy docs only. Workflow
execution, the ephemeral environment, sticky report/demo, and provider invocation are 08b.

## Decisions

- **No automatic PR runs.** Do not run browser/device E2E on PR open or every push. The
  existing `/test` comment remains the static/smoke gate; `/e2e` is a separate,
  selector-driven command.
- **Trigger authorization.** Only active members of the configured Podverse org team/role with
  repo `admin`, `maintain`, or `write` permission may trigger. The command parser/helper checks
  grammar and documents the server-side auth inputs; 08b enforces auth before any checkout with
  secrets. Unauthorized comments are ignored/rejected without running jobs. Initial scope is
  same-repo PR branches only; fork PRs get no provider keys or test secrets. Never execute
  comment text as shell; parse it against the manifest.
- **Narrow selection.** `scripts/testing/e2e-manifest.json` maps changed paths/tags/areas to
  the minimum web specs and Maestro flows. `/e2e plan` resolves the set without running;
  `/e2e auto` selects from changed files since the PR base; explicit selectors such as
  `/e2e mobile ios hello-world api-health` or `/e2e web apps/web/e2e/smoke.spec.ts` are also
  accepted. If mapping is missing or ambiguous, return candidates and require an explicit
  selector; never silently run the full suite. Cap flows/specs per command. Selector output
  names suites/platforms/selectors; device IDs and provider capabilities come from plan 05's
  `scripts/ci/device-cloud-manifest.json`, not a duplicate device list in 08a.
- **Local-agent parity.** Agents use the same selector CLI before opening a PR and can run the
  selected Playwright specs locally, or the selected mobile flow through the provider adapter
  when the operator has loaded temporary credentials. Do not duplicate a second selector list
  in the workflow.
- **Ephemeral environment policy.** Each run must start a private stack on the runner
  (throwaway Postgres, seeded API/web, test-assets, Metro/app build as needed), expose only the
  required endpoints through the provider's secure tunnel, and tear everything down on
  `always()`. Do not use alpha, beta, or production, do not attach real data, and do not create
  public preview ingress. Keep one per-run random database/app secret and fixture-only seed
  data. 08b implements this lifecycle.
- **Vendor-neutral execution boundary.** BrowserStack remains the first provider adapter in
  plan 05; Playwright on the free Linux runner remains the default fast web path. Policy,
  selector logic, and workflow logic speak in suites/platforms/devices/selectors, not vendor
  API fields. OpenBao is required before a secret-bearing dependent plan (08b) is completed:
  OpenBao must be live, available, and functional, with GitHub environment secrets only as
  transition/fallback. The selector CLI itself does not read secrets or call a provider.
- **PR visibility and demo policy.** One sticky PR comment (hidden marker, updated in place)
  shows the resolved selection, devices/browsers, commit SHA, pass/fail counts, duration,
  failure links, workflow/run links, artifact links, and demo links. Generate a sanitized
  self-contained HTML report/demo bundle plus downloaded screenshots/videos from the provider;
  optionally publish through an authenticated short-lived publisher or link the Actions
  artifact. Keep fixture-only data public-safe, redact secrets/tokens, and use 14-day retention
  for PR artifacts. 08b implements the comment and demo publisher.
- **Security and cost guardrails.** Same-repo branches only for runs with secrets; least
  privilege workflow permissions (`contents: read`, `pull-requests: write`, `id-token: write`
  for required OpenBao loading), pin third-party actions by SHA, protected GitHub environment
  `pr-e2e` for transition/fallback provider secrets, no secrets or real personal data in the
  test environment, and no full suite on demand. Cap selection, one standard device per
  platform, one active run per PR, and cancel/avoid stale duplicate runs to protect
  BrowserStack OSS limits. Do not move smoke/deploy-blocking requirements into this on-demand
  path; `/test` and publish/promotion gates remain plan 03.

## Files

- `docs/testing/PR-ON-DEMAND-E2E.md` (new in org-shared — trigger/auth policy, command grammar,
  selector contract, ephemeral environment policy, demo/report rules, privacy/cost guardrails;
  no vendor fields)
- `scripts/testing/e2e-select.mjs` (new in org-shared — dependency-free selector CLI/module:
  changed files + manifest -> web specs/mobile flows, explicit selector validation, caps,
  optional plan output; returns selectors only and does not allocate devices or call providers)
- `scripts/testing/e2e-select.test.mjs` (new in org-shared — fixture tests for path matching,
  explicit selectors, unknown/ambiguous paths, caps, docs-only/no-selection)
- `scripts/testing/e2e-manifest.json` (new in podverse — path/area/tag mappings, smoke entries,
  web spec selectors, mobile flow IDs, max selection caps; device/browser IDs reference plan 05
  manifest entries, not a duplicate device list)
- `scripts/ci/pr-e2e-command.mjs` (new in podverse — strict comment parser + auth/help output;
  tests in `scripts/ci/pr-e2e-command.test.mjs`)
- `docs/testing/PR-E2E.md` (new in podverse — local selector usage, command/auth grammar, and
  environment/demo contract; 08b adds workflow lifecycle and troubleshooting sections)

## Selector and command contract

1. Parse only `/e2e plan`, `/e2e auto`, or `/e2e <narrow explicit selector>` as a whole
   trimmed command; reject unknown/unsafe forms and never execute comment text as shell.
2. Resolve auto selection from changed files since the PR base using the manifest. Return
   stable suite/platform/selector IDs and a plan/no-test reason for docs-only/empty changes.
3. If mapping is ambiguous or missing, return candidate selectors and require an explicit
   selector; never silently fall back to the full suite. Enforce per-command caps and one
   standard device per mobile platform from the plan 05 manifest.
4. Help/auth output documents the required org-team + repo permission check and same-repo-only
   rule that 08b enforces before checkout or secret access. For `plan`, no stack starts and no
   provider is called.

## Verification

From org-shared and Podverse worktrees:

```bash
# org-shared
node agent-tools/guidance-inventory/check.mjs
node --test scripts/testing/e2e-select.test.mjs
# podverse
node --test scripts/ci/pr-e2e-command.test.mjs
```

Check fixture cases for docs-only/no-selection, unknown/ambiguous paths, explicit narrow
selectors, caps, and unauthorized/invalid comment forms. Do not call any provider.

## OpenBao completion gate

This plan is not complete until OpenBao is live, available, and functional and its policy
states that secret-bearing dependent work (08b) loads provider/CI secrets through OpenBao with
short-lived OIDC tokens. GitHub environment secrets remain transition/fallback only; mocked,
sealed, or deferred OpenBao does not satisfy completion.

## Done when

- Agents can select the narrowest impacted E2E set locally using the shared manifest/CLI.
- Command grammar, authorization requirements, policy, and security/cost guardrails are
  documented without vendor-specific fields.
- Selector/command unit tests cover path mapping, explicit selectors, caps, empty selection,
  and invalid comments.
- OpenBao is live, available, and functional, and the policy requires it before 08b or any
  secret-bearing E2E plan completes.
- 08b can add the PR workflow, ephemeral environment, sticky comment, and provider invocation
  without duplicating the selector mapping or device list.
