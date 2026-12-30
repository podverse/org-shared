# `abctestall`

## Container test execution

Run narrow API integration and headless web/management-web Playwright E2E yourself inside
`org-sandbox` whenever the container test stack supports it, using the repo make targets; do not
defer to the operator by default. The image bakes Playwright Chromium and a pinned `playwright`
CLI at `/opt/ms-playwright` (`PLAYWRIGHT_BROWSERS_PATH`) with no host Playwright or Docker socket.
Hand off only genuinely operator-only checks: host devices/Maestro, BrowserStack/cloud,
secrets/credentials, or an environment gap outside the container. Report the exact missing
capability instead of claiming operator-only; a missing sandbox or consumer container test-stack
capability is a setup gap to fix/report, not an automatic operator handoff.

## Checkout

There is no repo word. Use the checkout that has the work. Ask when more than one checkout
fits, or none does. `abctestdeferred` follows [reference-deferred.md](reference-deferred.md).

## metaboost

When the checkout is MetaBoost, follow this section. Do not follow ## podverse. MetaBoost has
`./scripts/abctest/run.sh`. This repo has no mobile app and no Maestro.

For the fast tiers plus only the home startup specs, run
`./scripts/abctest/run.sh smoke` inside `org-sandbox` (or let the operator invoke it). Those steps
follow § Runner steps. There is no separate smoke skill.

A failing Playwright spec is reread from the make command that ran it. Step screenshots land
under `.artifacts/e2e-reports/`.

### When the operator invokes it

Do not run the sweep in that chat; a narrow check on your own change runs the supported repo make
target inside `org-sandbox` yourself. The sweep runs under plan-runner: one fresh agent per step,
one step at a time, each on the model and reasoning its template line names, with Fast off. In
Cursor that defaults to Cursor Grok 4.7; an OpenCode run uses DeepSeek V4.1 Flash 1214.
Reply with the command, labeled **Root**:

```bash
./scripts/abctest/run.sh all
```

Tell the operator, briefly:

- In Cursor, first time on a computer: `npm --prefix ../../org-shared/agent-tools/plan-runner install`,
  then `node ../../org-shared/agent-tools/plan-runner/run-plan-set.mjs --login`. From a primary
  checkout use `../org-shared` instead. In OpenCode, ensure `opencode` is on PATH and
  authenticated; pass `--harness opencode`.
- When the run pauses, fix the cause and continue the same agent:
  `./scripts/abctest/run.sh all --resume 'What you changed.'`
- Progress prints in the terminal. Each step's final message is saved in
  `.artifacts/plan-runner/<set>/`; the Close step's message is the summary.
- A narrow startup check is `./scripts/abctest/run.sh smoke`.

The steps are in [all-COPY-PASTA.md](/.cursor/prompts/abctest/all-COPY-PASTA.md). The script copies
that template into a fresh set under `.llm/plans/active/` in this checkout and continues an open
run instead of starting a second one.

This sweep runs in the selected linked worktree under `worktrees/` on its branch. If this
chat's checkout is the primary checkout, create a linked worktree under `worktrees/` from
`origin/develop` (or the committed branch that has the work) and run there. Do not run the
sweep in the primary checkout, do not switch its branch, and do not move the plan set.

The rest of this section is what each runner step follows.

### Runner steps

A step runs only the tier its prompt names, from the monorepo root. This step overrides the usual
narrow-check rule for those commands.

- Stay in the selected worktree on its branch. Do not switch branches or create another
  worktree. Do not run `git add`, `git commit`, or `git push`. Leave every product and test
  fix unstaged.
- Read the previous step's final message in `.artifacts/plan-runner/<set>/` first, for services
  already started and notes for later steps.
- A test failure never blocks the run. Fix what is clear, defer the rest as § metaboost, Failures,
  and finish with `RUNNER-STATUS: DONE`. This replaces the runner's "stop after two failed
  rounds" instruction for this run.
- Report `RUNNER-STATUS: BLOCKED` only when the tier cannot run at all because of a genuine
  environment block outside the container (for example the host Docker daemon or shared backing
  Postgres/Valkey is unavailable). Run supported API integration and Playwright tiers inside
  `org-sandbox` with the repo make targets and no host Playwright or Docker socket. If the
  sandbox image or consumer container test stack lacks a browser, service, or port capability,
  report the exact missing capability as a setup gap to fix/report, not operator-only; never
  claim API integration or web/management-web Playwright is operator-only when the container
  stack supports it. Say exactly what is missing.
- End with notes for later steps: services you started and their ports, fixes that touched shared
  code, and entries you deferred.

### Order

Tiers run lightest first. A tier is finished, including fixes and deferred entries, before the
next step starts.

1. **Unit** (packages and apps except API and management-api): `npm run test:unit`
2. **API and management-api integration**: `npm run build:packages`, `make test_deps`, then
   `npm run test:e2e:api`. Test Postgres is **5632** and test Valkey is **6579**.
3. **Web Playwright**: `make e2e_test_web`
4. **Web auth variants**, in order: `make e2e_test_web_signup_enabled`, then
   `make e2e_test_web_admin_only_email`
5. **Management-web Playwright**: `make e2e_test_management_web`

Static checks (`lint`, `type-check`, `i18n:validate`, `build`) are not part of this sweep.

Rerun one failing spec with `make e2e_test_web_report_spec SPEC=<path>` or
`make e2e_test_management_web_report_spec SPEC=<path>`.

### Services

The container may have nothing running. `make test_deps` and the `make e2e_*` targets inside
`org-sandbox` start what the tier needs without host Playwright or a Docker socket. Inspect
listeners before starting anything yourself. Do not kill an unidentified or operator-owned
process. Do not create a second Postgres or Valkey when the test ports are already healthy. If a
make target needs host Playwright or a Docker socket, report that as a consumer container
test-stack gap instead of switching to host execution.

### Failures

Work one failing unit at a time: one Vitest file or workspace, or one Playwright spec. Read the
failure before editing. Fix the test or the product code when the cause is clear, then rerun the
narrowest command that covers that unit.

Do not raise timeouts, add retries, weaken assertions, or accept several outcomes as the first
response.

When the fix is not clear, stop changing that unit. Append an entry to
`.llm/plans/active/abctestall-deferred.md` (create the file on the first deferral) and continue
the tier. When an entry for the same test already exists, update it instead of adding another.
Each entry names the command, the assertion or error, what you tried, the competing
explanations, and what the operator would need to decide. Write it while the evidence is in
hand.

### Done

The Close step summarizes the run from every step's final message: passes per tier, fixes (file,
cause, rerun command, result), and deferred entries. Do not describe a tier as green when a
post-fix rerun has not actually passed.

**abctestdeferred** works the deferred file later. It resolves each entry, removes the entry
after a passing rerun, and deletes the file when none remain.

## podverse

When the checkout is Podverse, follow the rest of this skill.

For the fast tiers plus only a web and iOS startup-and-player check, run
`./scripts/abctest/run.sh smoke` inside `org-sandbox` for the web/API part; the iOS
startup-and-player check remains lane B on the macOS host. Those steps follow § Runner steps.

## When the operator invokes it

Do not run the sweep in that chat; a narrow check on your own change runs the supported repo make
target inside `org-sandbox` yourself. The sweep runs under plan-runner: one fresh agent per step,
one step at a time, each on the model and reasoning its template line names, with Fast off. In
Cursor that defaults to Cursor Grok 4.7; an OpenCode run uses DeepSeek V4.1 Flash 1214.
Reply with the command, labeled **Root**:

```bash
./scripts/abctest/run.sh all
```

Tell the operator, briefly:

- In Cursor, first time on a computer: `npm --prefix ../../org-shared/agent-tools/plan-runner install`,
  then `node ../../org-shared/agent-tools/plan-runner/run-plan-set.mjs --login`. From a primary
  checkout use `../org-shared` instead. In OpenCode, ensure `opencode` is on PATH and
  authenticated; pass `--harness opencode`.
- In **Mobile E2E Metro**, leave `npm run mobile:dev:e2e` running before the command. The command
  exits until port 8081 is that E2E bundle. It does not reach a later step while Metro is down.
- When the run pauses, fix the cause and continue the same agent:
  `./scripts/abctest/run.sh all --resume 'What you changed.'`
- Progress prints in the terminal. Each step's final message is saved in
  `.artifacts/plan-runner/<set>/`; the Close step's message is the summary.

The steps are in [all-COPY-PASTA.md](/.cursor/prompts/abctest/all-COPY-PASTA.md). The script copies
that template into a fresh set under `.llm/plans/active/` in this checkout and continues an open
run instead of starting a second one.

This sweep runs in the selected linked worktree under `worktrees/` on its branch. If this
chat's checkout is the primary checkout, create a linked worktree under `worktrees/` from
`origin/develop` (or the committed branch that has the work) and run there. Do not run the
sweep in the primary checkout, do not switch its branch, and do not move the plan set.

The rest of this skill is what each runner step follows.

## Runner steps

A step runs only the tier or areas its prompt names, from the monorepo root. This step overrides
the usual narrow-check rule for those commands.

- Stay in the selected worktree on its branch. Do not switch branches or create another
  worktree. Do not run `git add`, `git commit`, or `git push`. Leave every product and test
  fix unstaged.
- Read the previous step's final message in `.artifacts/plan-runner/<set>/` first, for services
  already started and notes for later steps.
- A test failure never blocks the run. Fix what is clear, defer the rest as § Failures describes,
  and finish with `RUNNER-STATUS: DONE`. This replaces the runner's "stop after two failed
  rounds" instruction for this run.
- Report `RUNNER-STATUS: BLOCKED` only when the tier cannot run at all because of a genuine
  environment block outside the container: host Docker/backing services down, Mobile E2E Metro
  missing or not the E2E bundle, or a Maestro exit **78**. Run supported API integration and
  headless web/management-web Playwright tiers inside `org-sandbox` with the repo make targets
  and no host Playwright or Docker socket; iOS Maestro stays lane B on the macOS host. If the
  sandbox image or consumer container test stack lacks a browser, service, or port capability,
  report the exact missing capability as a setup gap to fix/report, not operator-only; never
  claim API integration or Playwright is operator-only when the container stack supports it. Say
  exactly what is missing.
- End with notes for later steps: services you started and their ports, fixes that touched shared
  code, and entries you deferred.

## Order

Tiers run lightest first. A tier is finished, including fixes and deferred entries, before the
next step starts.

1. **Unit** (packages and apps except API, management-api, and mobile): `npm run test:unit`
2. **Mobile unit**: `npm --prefix apps/mobile run test`
3. **API and management-api integration**: `npm run build:packages`, `make test_deps`, then
   `npm run test:e2e:api`. Start Postgres and Valkey only when `:5732` and `:6679` are not
   already healthy.
4. **Web and management-web Playwright**: API integration already ran in tier 3, so run the
   Playwright variants directly in this order: web, web Cloudflare, web cookie-consent, web
   signup, web custom-themes native, remote, and combo, management-web, management-web
   Cloudflare, management-web storage-enabled. Each variant needs `make test_deps` and the
   matching seed. Build packages before the first variant.
5. **iOS Maestro**, one comma-list invocation per step (§ iOS Maestro). Do not run Android.

Static checks (`lint`, `type-check`, `openapi:check`, `i18n:validate`, `build`), workers broker
integration, and Android are not part of this sweep.

## iOS Maestro

Do not use `mobile:e2e:test:all`. Do not run Android: never pass `--platform android`, never run
`mobile:e2e:android`, and never install the Android E2E binary.

Before the first flow of a step:

- Run `npm run mobile:e2e:preflight` (or rely on `./scripts/abctest/run.sh`, which runs it before
  the set). It exits **78** when Metro is not the E2E bundle, the API on `:4230` is missing /
  unmanaged / without fixtures, test-assets on `:2111` is down, Docker is down, free disk is
  under 30 GB, or the installed native stamp does not match this checkout's Worklets / Expo
  versions. Fix those Error lines before running flows.
- Mobile E2E Metro must already serve `:8081`. Confirm the listener's process tree includes
  `scripts/mobile/dev-e2e.sh`; environment variables do not show in `ps`. When `:8081` is free
  or held by the plain `npm run mobile:dev`, report BLOCKED and ask the operator to stop
  **Mobile Metro** and start `npm run mobile:dev:e2e` in **Mobile E2E Metro**. Do not stop an
  operator-owned Metro, and do not start Metro from the step; it would not outlive the agent.
- Run `make mobile_e2e_deps` once per run. Start **Mobile E2E API** with
  `npm run mobile:e2e:api:bg` and **Mobile E2E test-assets** with
  `npm run mobile:e2e:test-assets:bg` when they are not healthy. Both detach and survive the step.
- Install with `npm run mobile:e2e:ios` when the E2E binary is missing or the stamp check fails.
  That install writes the native stamp preflight compares.

One invocation per step (not one per area). Build a comma-separated list of every area in the
step's letter range and run:

```bash
npm run mobile:e2e:test -- --platform ios area-a,area-b,area-c
```

The runner still executes the flows one after another; the comma list produces **one** report
hub for the step. Areas come from the iOS list in [HOW-TO-RUN.md](/apps/mobile/e2e/HOW-TO-RUN.md)
§ Complete area list; each step names its letter range. The last iOS step also runs every other
`apps/mobile/e2e/*.yaml` phone flow the list does not name (still one comma-list invocation).
`tablet` stays opt-in and last, only when the E2E iPad is already available:
`npm run mobile:e2e:ios:tablet` then `npm run mobile:e2e:test -- --platform ios tablet`. If the
tablet device or binary is missing, defer that one flow and do not block on it.

### Exit codes and report hubs

- Exit **1** is a flow failure (assertion or Maestro error). Fix or defer that flow.
- Exit **78** is the environment (wedged device, missing/stale/unmanaged API, preflight). Fix
  the environment and rerun the step. Record it as an environment block in the deferred file
  and report BLOCKED. Do not start the next flow on a device that failed to recover.
- A hub that says **0 passed, 0 failed** or **No flow logs recognized** means the report parser
  did not read any Maestro command log. It is not a pass and not "nothing ran." Trust the
  terminal `[Passed]`/`[Failed]` lines and the screenshots, then check that the slot has
  `commands-(Title).json` or `<run>/<Flow Title>/commands.json`.

## Services

The container may have nothing running. Inspect listeners before starting anything. Start only
what the tier needs, in a background shell, and do not kill an unidentified or operator-owned
process. Do not create a second Metro, API, or test-assets process when the right one is already
healthy. Run container-supported API integration and Playwright make targets inside `org-sandbox`
without host Playwright or a Docker socket; report a host-Playwright or Docker-socket dependency
in a make target as a consumer container test-stack gap.

## Failures

Work one failing unit at a time: one Vitest file or workspace, one Playwright spec, or one
Maestro YAML. Read the failure before editing. Fix the test or the product code when the cause
is clear, then rerun the narrowest command that covers that unit.

Do not raise timeouts, add retries, weaken assertions, or accept several outcomes as the first
response. Follow **mobile-test-economics** for the two-hypothesis limit on a device assertion.

When the failure is one of the checks in **e2e-problematic-assertions**, delete that assertion if
it is still present and do not defer it. Do not add it back.

When the fix is not clear, stop changing that unit. Append an entry to
`.llm/plans/active/abctestall-deferred.md` (create the file on the first deferral) and continue
the tier. When an entry for the same test already exists, update it instead of adding another.
Each entry names the command, the assertion or error, what you tried, the competing
explanations, and what the operator would need to decide. Write it while the evidence is in
hand.

## Done

The Close step summarizes the run from every step's final message: passes per tier, fixes (file,
cause, rerun command, result), and deferred entries. Do not describe a tier as green when a
post-fix rerun has not actually passed.

**abctestdeferred** works the deferred file later. It resolves each entry, removes the entry
after a passing rerun, and deletes the file when none remain.
