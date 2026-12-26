# 01 — OpenBao-backed BrowserStack credentials for CI and local cloud runs

**Repo:** org-shared + podverse · **Covers:** B1–B4 · **Depends on:** plan 05 Phase C and plan 08b
(Phase 2 waits on both; rebase before editing their files), and OpenBao platform
live/available/functional (`.llm/plans/active/openbao-platform/`; **met per PR #88**). Phase 1
(loader, wrapper, tests, docs) is complete and merged in org-shared #93.

## Goal

Implement the required OpenBao secret-loading path for BrowserStack API credentials used by the
provider adapter/tunnel in nightly and on-demand PR runs, while keeping GitHub environment
secrets only as transition/fallback and never exposing keys in logs, reports, comments, or
artifacts. Phase 1 loader/wrapper/tests/docs are merged, and OpenBao is live, available, and
functional (PR #88); Phase 2 wiring waits for plan 05 Phase C and plan 08b. This plan is not
complete until a real or staging BrowserStack run loads credentials through OpenBao OIDC with
clean output and migrated GitHub environment secrets are removed after verification.

## Files

Phase 1 (done — merged in org-shared #93; disjoint from org-shared plan 02 and the platform
plan):

- `scripts/testing/openbao-secrets.mjs` (merged in org-shared #93 — dependency-free Node
  loader: reads GitHub Actions OIDC request token/URL, exchanges at OpenBao JWT login endpoint
  with the configured role/audience, fetches named KV v2 keys, maps to env vars, and runs a
  child command with env overlay; supports local short-lived `bao` token mode; prints only
  status, never values; fails closed)
- `scripts/testing/openbao-provider-wrapper.mjs` (merged in org-shared #93 — vendor-neutral
  wrapper reading provider `secretPath`/`credentials` from the device-cloud manifest and
  driving the loader around provider/tunnel commands)
- `scripts/testing/openbao-secrets.test.mjs`,
  `scripts/testing/openbao-provider-wrapper.test.mjs`, and fixtures (merged in org-shared #93
  — mock HTTP OIDC/OpenBao fixtures for login, KV read, key mapping, missing/denied secret,
  malformed response, exec isolation, and no-secret-value stdout/stderr)
- `docs/testing/OPENBAO-CI-SECRETS.md` (merged in org-shared #93 — path/key names, operator
  populate/rotate steps, fallback/cutover behavior, local `bao` flow, privacy rules)

Phase 2 (pending — waits for plan 05 Phase C and plan 08b to merge; rebase first; not started):

- `scripts/ci/with-device-cloud-secrets.sh` or `.mjs` (new in podverse — generic provider
  wrapper: reads provider credential env mapping from the plan 05 manifest/config, resolves
  `OPENBAO_ADDR`/role or fallback, invokes the shared loader around the provider-adapter/tunnel
  command only)
- `scripts/ci/device-cloud-manifest.json` (edit in podverse — add provider credential mapping
  for BrowserStack: logical `username` -> `BROWSERSTACK_USERNAME`, `access_key` ->
  `BROWSERSTACK_ACCESS_KEY`, and provider secret path alias; keep future providers additive)
- `.github/workflows/pr-e2e.yml` and `.github/workflows/nightly-e2e.yml` (edit in podverse —
  when OpenBao is configured, request `id-token: write`, pass non-secret role/address config,
  and run provider/tunnel steps through the wrapper; otherwise keep GitHub environment secret
  path; no BrowserStack-specific branching in workflow logic)
- `docs/testing/PR-E2E.md`, `docs/testing/DEVICE-CLOUD.md` (edit in podverse — non-secret env
  var names, path/key names, operator populate/rotate steps, fallback/cutover behavior, local
  `bao` workflow, privacy rules; keep org-shared `OPENBAO-CI-SECRETS.md` canonical for shared
  loader rules)
- `scripts/ci/openbao-secrets` integration tests/fixtures if needed for provider wrapper (no
  real network or credentials)

## Implementation

1. **Loader contract:** define CLI/module shape for `openbao-secrets.mjs`, e.g. exchange
   `ACTIONS_ID_TOKEN_REQUEST_URL`/`ACTIONS_ID_TOKEN_REQUEST_TOKEN` with role/audience, call
   `POST /v1/auth/jwt/login`, then `GET /v1/secret/data/ci/podverse/providers/<provider>`, and
   `exec` the requested command with mapped env vars. For local development, accept an
   existing short-lived token from the operator's `bao login` environment outside the repo;
   never read/write credentials in repo files or print values. Redact error bodies if they
   could echo secrets. (Done in Phase 1 — merged in org-shared #93.)
2. **Provider mapping:** keep BrowserStack details in the provider manifest/module. The generic
   wrapper requests the selected provider's secret path/mapping and passes injected env only
   to the adapter/tunnel child process. Do not write secrets to `$GITHUB_ENV` for unrelated
   steps, and do not import `BROWSERSTACK_*` env names in core workflow logic.
3. **Workflows:** request `id-token: write` and load provider credentials through OpenBao
   around the adapter/tunnel steps. During transition, GitHub environment secrets (`pr-e2e`,
   `nightly-e2e`) may bootstrap/fallback, but plan completion requires OpenBao live, available,
   and functional and the workflow using the OpenBao path. If OpenBao login/read fails, fail
   closed with an infra message and stop before any provider call; never silently fall back or
   log secret values. Keep the plan 04 change gate, plan 05 caps, and plans 08a/08b
   actor/selector gates exactly as they are.
4. **Local agent flow:** document how an operator with `bao login` can invoke the same wrapper
   to run selected mobile cloud flows locally without exporting long-lived keys to the shell;
   agents must treat any token/key as absent from prompts, logs, commits, and reports.
5. **Cutover and completion:** the OpenBao KV path is populated and OIDC read/deny/audit is
   verified (PR #88); after Phase 2 wires the workflows, run a real/staging BrowserStack flow
   with `OPENBAO_ADDR` set, verify logs/artifacts are clean and no fallback is used, then
   remove migrated GitHub environment secret values after successful verification (currently
   no GitHub environments exist on `podverse/podverse`). This plan is not complete on a
   fallback-only, mocked, sealed, deferred, or declined OpenBao setup; dependent plans 05/08b
   cannot complete without the live OpenBao path verified end to end.

## Verification

From org-shared and podverse worktrees:

```bash
# org-shared (Phase 1 — merged in org-shared #93)
node agent-tools/guidance-inventory/check.mjs
node --test scripts/testing/openbao-secrets.test.mjs \
  scripts/testing/openbao-provider-wrapper.test.mjs
# podverse (Phase 2 — run after plan 05 Phase C and plan 08b land)
node --test scripts/ci/device-cloud.test.mjs scripts/ci/pr-e2e-command.test.mjs
```

With a mock/local OpenBao endpoint, verify OIDC exchange, scoped read, env mapping for
`BROWSERSTACK_USERNAME`/`BROWSERSTACK_ACCESS_KEY`, missing/denied secret fail-closed behavior,
and that stdout/stderr/logs/artifacts contain no secret values. Confirm the GitHub environment
secret fallback works only during transition, and with OpenBao configured confirm no provider
call occurs on auth/secret-read failure. OpenBao is live, available, and functional; once
Phase 2 wires the workflow path, run a real or staging PR/nightly path through OpenBao OIDC
with the production workflow roles on `develop` and inspect logs/artifacts for clean redaction
and no fallback use; never paste keys into verification commands.

## Done when

- OpenBao is live, available, and functional; `bao status`, KV path, and OIDC role access verify.
  (Met — PR #88 and live health check; `secret/ci/podverse/providers/browserstack` populated
  with `username`/`access_key`.)
- Shared loader and wrapper are implemented with fixture tests and no secret leakage.
  (Met — merged in org-shared #93.)
- BrowserStack provider credentials load from OpenBao KV for CI/local provider execution
  through a vendor-neutral mapping; GitHub environment secrets are transition/fallback only.
- A real or staging BrowserStack run succeeds through OpenBao with short-lived OIDC credentials
  and clean logs/artifacts.
- Docs cover path/key names (not values), rotation, local `bao` use, fail-closed behavior, and
  transition fallback; workflows, reports, and artifacts contain no keys.
- A deferred, declined, mocked, sealed, or local-only OpenBao does not mark this plan or its
  dependent secret-bearing plans complete.

## Handoff

- **Done:**
  - Phase 1 shared loader, provider wrapper, fixture tests, and loader docs merged on
    org-shared `main` in #93 (`scripts/testing/openbao-secrets.mjs`,
    `scripts/testing/openbao-provider-wrapper.mjs`, tests/fixtures,
    `docs/testing/OPENBAO-CI-SECRETS.md`).
  - OpenBao platform gate is met per PR #88 and live verification: `https://openbao.podcastdj.com/v1/sys/health`
    returns HTTP 200 (`initialized:true`, `sealed:false`, version `2.7.4`);
    `secret/ci/podverse/providers/browserstack` is populated at version 1 with keys
    `username` and `access_key`; live GitHub Actions OIDC allow/deny/audit verification passed
    (branch-bound login 200, allowed path read 200, unapproved provider path 403,
    `podverse-ci-nightly` reading a `pr-e2e` path 403, develop-bound production role rejected
    a branch token, wrong-audience token rejected; temporary role/workflow deleted;
    production roles unchanged).
  - Verified on Podverse `develop`: `.github/workflows/nightly-e2e.yml` exists (plan 04
    merged), but `scripts/ci/device-cloud-manifest.json`, `scripts/ci/device-cloud.mjs`,
    `scripts/ci/providers/browserstack.mjs`, `scripts/ci/with-device-cloud-secrets.*`, and
    `.github/workflows/pr-e2e.yml` do not exist yet (plan 05 Phase C and plan 08b not
    started). GitHub environments for `podverse/podverse` are empty (`total_count: 0`), so no
    migrated GitHub environment secrets are present to remove today.
- **Next agent work:**
  - Wait for plan 05 Phase C and plan 08b to merge, then rebase this branch and implement
    Phase 2: add `scripts/ci/with-device-cloud-secrets.*`, the
    `scripts/ci/device-cloud-manifest.json` BrowserStack provider entry (`secretPath`
    `secret/ci/podverse/providers/browserstack`, credentials `username` ->
    `BROWSERSTACK_USERNAME`, `access_key` -> `BROWSERSTACK_ACCESS_KEY`), wire
    `pr-e2e.yml` and `nightly-e2e.yml` through the shared loader/wrapper with
    `id-token: write` and non-secret `OPENBAO_ADDR`/role config, and update
    `docs/testing/PR-E2E.md` and `docs/testing/DEVICE-CLOUD.md` (refresh
    `docs/testing/OPENBAO-CI-SECRETS.md` if its current-state note is stale). Keep GitHub
    environment secret fallback transition-only, fail closed when OpenBao is configured but
    unavailable, and keep provider env names out of core workflow logic.
  - Do not edit plan 05 Phase C or plan 08b files before they merge, and do not add
    placeholder workflows.
- **Operator decisions:**
  - None open. BrowserStack OSS plan (no re-application or purchase), KV path/key convention
    `secret/ci/podverse/providers/browserstack` (`username`, `access_key`), vendor-neutral
    provider mapping, fail-closed behavior, and transition-only GitHub environment fallback
    are settled.
- **Operator actions:**
  - None required for the OpenBao gate; it is met.
  - After Phase 2 lands, run the real/staging BrowserStack verification through OpenBao OIDC
    with production workflow roles on `develop`, inspect logs/artifacts for clean redaction
    and no fallback use, then remove any migrated BrowserStack values from GitHub environment
    secrets (`pr-e2e`, `nightly-e2e`). There are currently no GitHub environments/secrets to
    remove; if transition secrets are provisioned before verification, remove them only after
    the successful run.
  - Keep OpenBao credentials/keys out of chat, commits, issues, docs, and artifacts; local
    runs continue via a short-lived `bao login -no-print`.
- **Open questions and blockers:**
  - Phase 2 is blocked on plan 05 Phase C and plan 08b merging, then rebasing and wiring the
    manifest/workflows; plan-only PRs remain draft and unmerged.
  - Completion is blocked on a real or staging BrowserStack run through OpenBao OIDC with
    clean logs/artifacts and removal of migrated GitHub environment secrets after
    verification.
  - No other open questions; the OpenBao live/available/functional gate is met. Mock, sealed,
    local-only, or fallback-only behavior still does not satisfy completion.
