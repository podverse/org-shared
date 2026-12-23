# BrowserStack API secrets through OpenBao

Status: planning only. Split from the org CI testing plan set so this loader/integration can
be developed and tested in parallel with the OpenBao platform deployment
(`.llm/plans/active/openbao-platform/`), org-shared plan 02, and the BrowserStack provider
adapter in plan 05 Phase C / plan 08b. OpenBao is optional here: GitHub environment secrets
remain the fallback and this work does not make local development or PR E2E depend on OpenBao
being present.

Execution lanes: the shared loader, mock tests, and loader docs can start now in parallel with
plan 02 and the OpenBao platform plan (disjoint files). Provider manifest wiring, workflow
wrapper, and PR/nightly workflow edits wait for plan 05 Phase C and plan 08b; rebase then and
do not edit those plans' files before they merge.

## Requests

| Row | Request |
| --- | --- |
| B1 | Make BrowserStack API credentials (`BROWSERSTACK_USERNAME`, `BROWSERSTACK_ACCESS_KEY`) available to CI/provider execution through OpenBao short-lived OIDC tokens rather than long-lived GitHub secrets. |
| B2 | Keep the secret delivery vendor-neutral behind the provider adapter so future providers can use the same loader/path convention. |
| B3 | Keep a GitHub environment secret fallback, fail closed on a configured-but-broken OpenBao path, and never expose credentials in logs, reports, PR comments, or test artifacts. |
| B4 | Support local operator/agent cloud runs with a short-lived OpenBao login when available, without committing tokens or keys. |

## Decisions

- **Secret path:** store BrowserStack provider credentials in KV v2 at
  `secret/ci/podverse/providers/browserstack` (API `/v1/secret/data/ci/podverse/providers/browserstack`)
  with logical keys `username` and `access_key`. The OpenBao platform plan grants the Podverse
  CI OIDC roles read only for the allowed provider path(s). Future providers use
  `secret/ci/podverse/providers/<provider>`, not a new workflow branch.
- **Generic loader:** use org-shared `scripts/testing/openbao-secrets.mjs` (dependency-free
  Node built-ins) to exchange the GitHub Actions OIDC token at OpenBao's JWT login endpoint,
  fetch only the named KV keys, and execute a child command with mapped environment variables.
  Prefer `exec -- <command>` injection so credentials exist only in the provider/tunnel
  process environment, not `$GITHUB_ENV` for unrelated test steps. Never print secret values;
  support local operator use via an existing short-lived `bao login` token (outside the repo)
  and fail closed on missing/denied secrets.
- **Provider-neutral wiring:** add a small provider credential mapping in the plan 05
  device-cloud manifest (for example BrowserStack logical keys -> `BROWSERSTACK_USERNAME` /
  `BROWSERSTACK_ACCESS_KEY`) and a generic wrapper that loads the selected provider's OpenBao
  path before invoking the provider adapter/tunnel. Only the provider entry knows BrowserStack
  env names; core workflow logic asks for the selected provider's secret map. Another provider
  adds a manifest entry and OpenBao path without rewriting the workflow.
- **Workflow behavior:** in `pr-e2e.yml` and `nightly-e2e.yml`, when a non-secret repo variable
  such as `OPENBAO_ADDR`/role config selects OpenBao, request `id-token: write` and load the
  provider secret only around the provider-adapter/tunnel steps. If OpenBao is unset, keep
  using GitHub environment secrets (`pr-e2e`, `nightly-e2e`) as today. If OpenBao is selected
  and login/read fails, fail closed with a clear infra error; do not silently fall back or
  log token contents. Continue the documented fallback until the operator chooses to switch.
- **Rotation and scope:** rotating BrowserStack keys means updating one OpenBao path (not each
  GitHub environment); tokens are short-lived and never cached in the repo. Keys are injected
  only into adapter/tunnel commands, and report/log redaction from plan 02 still applies.
  Keep the same one-parallel/cost rules from plan 05; OpenBao does not change when BrowserStack
  is called or how many runs are allowed.
- **Adoption is optional:** confirm during the plan 05 BrowserStack spike that API credentials
  are actually needed. If the operator chooses not to route BrowserStack keys through OpenBao
  (or before OpenBao is ready), keep GitHub environment secrets and use OpenBao for other CI
  secrets later; no workflow/provider capability depends on OpenBao being present.

## Operator-only steps

- Populate `secret/ci/podverse/providers/browserstack` in OpenBao with the confirmed OSS-plan
  credentials using a secure prompt/temporary out-of-repo input; never paste keys into chat,
  commits, issues, or plan docs.
- Ensure the OpenBao JWT roles from the platform plan allow the intended Podverse workflow
  (`pr-e2e.yml`, `nightly-e2e.yml`) to read that exact path, and confirm audit/lease TTL.
- Run a test workflow with `OPENBAO_ADDR` set, inspect logs/artifacts for redaction, then
  remove the migrated values from GitHub environment secrets only after successful verification
  if the operator chooses to fully cut over.

## Done when

- The shared loader and tests pass with mock OIDC/OpenBao responses, including denied/missing
  secret failure and no secret-value logging.
- Provider credential mapping and workflow wrapper use the OpenBao path when configured and
  GitHub environment secrets when not; BrowserStack remains behind the provider adapter.
- A real or staging BrowserStack run succeeds through OpenBao with short-lived OIDC credentials
  and clean logs/artifacts; local operator flow and rotation/fallback docs are complete.
- If BrowserStack/OpenBao integration is declined or deferred, the docs record that choice and
  no run depends on OpenBao.
