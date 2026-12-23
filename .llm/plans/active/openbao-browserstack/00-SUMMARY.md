# BrowserStack API secrets through OpenBao

Status: planning only. Split from the org CI testing plan set so this loader/integration can
be developed and tested in parallel with the OpenBao platform deployment
(`.llm/plans/active/openbao-platform/`), org-shared plan 02, and the BrowserStack provider
adapter in plan 05 Phase C / plan 08b. **Completion gate:** this plan and every dependent
secret-bearing plan/PR are not completed until OpenBao is live, available, and functional and
the BrowserStack credential path is verified end to end. GitHub environment secrets remain
transition/fallback only; a mock, sealed, or deferred OpenBao does not satisfy completion.

Execution lanes: the shared loader, mock tests, and loader docs can start now in parallel with
plan 02 and the OpenBao platform plan (disjoint files). Provider manifest wiring, workflow
wrapper, and PR/nightly workflow edits wait for plan 05 Phase C and plan 08b; rebase then and
do not edit those plans' files before they merge.

## Requests

| Row | Request |
| --- | --- |
| B1 | Make BrowserStack API credentials (`BROWSERSTACK_USERNAME`, `BROWSERSTACK_ACCESS_KEY`) available to CI/provider execution through OpenBao short-lived OIDC tokens rather than long-lived GitHub secrets. |
| B2 | Keep the secret delivery vendor-neutral behind the provider adapter so future providers can use the same loader/path convention. |
| B3 | Keep a GitHub environment secret fallback only during transition, fail closed on a configured-but-broken OpenBao path, and never expose credentials in logs, reports, PR comments, or test artifacts. Plan completion requires OpenBao live, available, and functional. |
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
- **Workflow behavior:** in `pr-e2e.yml` and `nightly-e2e.yml`, request `id-token: write` and
  load the provider secret through OpenBao only around the provider-adapter/tunnel steps using
  the non-secret `OPENBAO_ADDR`/role config. During transition, GitHub environment secrets
  (`pr-e2e`, `nightly-e2e`) may remain as bootstrap/fallback, but plan completion requires
  OpenBao live, available, and functional and the workflow using the OpenBao path. If OpenBao
  login/read fails, fail closed with a clear infra error; do not silently fall back or log
  token contents.
- **Rotation and scope:** rotating BrowserStack keys means updating one OpenBao path (not each
  GitHub environment); tokens are short-lived and never cached in the repo. Keys are injected
  only into adapter/tunnel commands, and report/log redaction from plan 02 still applies.
  Keep the same one-parallel/cost rules from plan 05; OpenBao does not change when BrowserStack
  is called or how many runs are allowed.
- **Completion requirement (not optional):** this plan is not complete until OpenBao is live,
  available, and functional and a real or staging BrowserStack run succeeds through OpenBao
  with short-lived OIDC credentials and clean logs/artifacts. GitHub environment secrets may
  bootstrap development but cannot substitute for this completion gate. A decided defer or
  decline leaves the plan incomplete and does not release dependent plans 05/08b.

## Operator-only steps

- Confirm OpenBao is live, available, and functional (platform plan verified) before
  completing this plan or dependent plans 05/08b.
- Populate `secret/ci/podverse/providers/browserstack` in OpenBao with the confirmed OSS-plan
  credentials using a secure prompt/temporary out-of-repo input; never paste keys into chat,
  commits, issues, or plan docs.
- Ensure the OpenBao JWT roles from the platform plan allow the intended Podverse workflow
  (`pr-e2e.yml`, `nightly-e2e.yml`) to read that exact path, and confirm audit/lease TTL.
- Run a test workflow with `OPENBAO_ADDR` set, inspect logs/artifacts for redaction, then
  remove migrated values from GitHub environment secrets after successful verification (keep
  them only as documented transition fallback while the plan is still in progress).

## Done when

- OpenBao is live, available, and functional; `bao status` and the provider secret path verify.
- The shared loader and tests pass with mock OIDC/OpenBao responses, including denied/missing
  secret failure and no secret-value logging.
- Provider credential mapping and workflow wrapper load BrowserStack credentials through
  OpenBao OIDC; BrowserStack remains behind the provider adapter. GitHub environment secrets
  are transition/fallback only and do not satisfy completion.
- A real or staging BrowserStack run succeeds through OpenBao with short-lived OIDC
  credentials and clean logs/artifacts; local operator flow and rotation/fallback docs are
  complete.
- A deferred, declined, mocked, sealed, or local-only OpenBao does not mark this plan or
  dependent secret-bearing plans complete.
