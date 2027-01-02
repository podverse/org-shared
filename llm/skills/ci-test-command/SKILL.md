---
name: ci-test-command
description: Read when editing a CI workflow or telling an agent how /test runs.
---

# /test

A comment runs pull request checks only when its trimmed body is `/test` and
`repos.getCollaboratorPermissionLevel` for the commenter is `admin`, `maintain`,
or `write`. Organization membership is not the gate. A read-only collaborator
is not the gate. Agents run under an operator account, so an operator's agent
passes when that account has write access.

An unauthorized `/test` fails the gate job and does not set the required status.

## Where checks run

- **Podverse and MetaBoost.** Checks run when a writer comments `/test`. They do
  not run on every pull request. Do not comment `/test` after opening a pull
  request; agents do not trigger reruns. The required status is `validate`. A
  pull request that changes guidance paths also runs the guidance budget check,
  without `/test`. That workflow is `guidance.yml`.
  - Podverse `/test` includes the static and smoke tier (unit, API integration,
    web and management-web smoke). Full Playwright and Maestro stay
    nightly/manual-dispatch and do not block deploy by themselves. Smoke is
    required before publish and production promotion.
  - Mobile smoke joins the deploy gate only after at least one week of stable
    cloud mobile smoke runs; a cloud outage is an infrastructure handoff, not a
    product failure.
  - MetaBoost remains `/test` static/smoke as adopted; do not claim nightly or
    mobile suites exist until they do.
- **Nightly and cloud runs.** `nightly-e2e.yml` is `workflow_dispatch`-only. The
  Air host scheduler (`scripts/testing/nightly-e2e-scheduler.mjs`) at 04:00
  `America/Chicago` change-gates scheduled dispatch: unchanged SHA (`no-changes`),
  docs-only changes (`docs-only`), outside-window, and irrelevant-suite path
  changes skip without creating an Actions run or test-summary artifact; manual
  `workflow_dispatch` is the explicit override and stays on `develop` for
  scheduled runs while accepting any ref manually.
- **On-demand E2E.** On-demand E2E is manual `workflow_dispatch` only:
  never `/e2e` PR comments, never automatic on open/push, and no fork refs. Repo
  `admin`/`maintain`/`write` permission is required; use same-repo refs only, an
  explicit narrow selector or `plan`/`auto` selection, and a disposable
  runner-local seeded environment with a secure tunnel (never alpha/beta/prod or
  public preview ingress). When a PR number is supplied, post one sticky PR
  report/demo; otherwise use the job summary/artifacts. Never ask users to paste
  vendor secrets; `/test` stays the static/smoke gate.
- **Device/browser cloud and secrets.** Device/browser cloud calls go through the
  provider-neutral adapter; do not hardcode BrowserStack in policy or product
  workflow logic. OpenBao secret brokerage over Tailscale WIF
  (`OPENBAO_TAILSCALE_ENABLED`, `tailscale/github-action` pinned by SHA) is
  required for completion: secret-bearing plans/PRs are not complete until
  OpenBao is live, available, and functional and provider/CI secrets load
  through it; GitHub environment secrets (`on-demand-e2e`, `nightly-e2e`) are
  transition/fallback only. Pin all workflow actions and reusable workflows to
  full commit SHAs, set `persist-credentials: false` on checkouts that do not
  push, and keep untrusted PR code out of `id-token: write` / Tailscale jobs.
  See the `org-ci-and-secrets-standard` skill for new apps and repos. Never log
  secret values.
- **Partytime.** Checks run on every pull request whose head branch is in
  `podverse/partytime`. A fork pull request runs when a writer comments `/test`.
  An agent may comment `/test` to re-run. The required status is `validate`,
  from the Node 26 job: install, lint, build, unit tests, and the publish-plan
  tests. Node 24 runs the same commands and is not required.
- **org-shared.** `Check org packages` runs on every pull request. The required
  status on `main` is `check`. There is no `/test` comment.

## Do not

- Do not treat a comment that merely contains `/test` as the command.
- Do not widen the gate to `author_association` or to read access.
- Do not add `/e2e` PR-comment triggers or automatic On-demand E2E runs; use
  manual `workflow_dispatch` with the selector caps.
- Do not put vendor API details or credentials in policy, workflow logic, logs,
  or artifacts; load them through OpenBao on secret-bearing paths.
