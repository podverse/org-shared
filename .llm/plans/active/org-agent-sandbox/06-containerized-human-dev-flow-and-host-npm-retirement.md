# Plan 06: Containerized Human Dev Flow & Mac-Host npm Workaround Retirement

> **Status:** Phase 1 core merged in `podverse/org-shared#315` (merge commit `3f4897a4`, issue
> `#314`); org-shared `main` is `7de668c` (including merged `#327`/`#329` and `#331` sandbox
> lifecycle metadata/cleanup policy, closing `#330`, merged `2026-12-30T23:23:59Z`). Operator live
> verification of the Phase 1 feature-parity matrix passed in both repos (MetaBoost at branch head
> `0607d582` against merged/pinned `org-shared` `3f4897a4`), and the operator opened the Phase 2
> host-npm cleanup gate on 2026-12-30. Consumer PRs: `podverse/podverse#1231` is draft at
> `9ed31c7ba`, which cleanly merged `origin/develop` (`14d25dcec`, podverse#1238 syncing `org-shared`
> to `cdb524f2`) and verified the `org-shared` submodule pointer/HEAD at
> `cdb524f23a9954f318cbb8c2a15ff475dbf52646` (no longer at `ed1915269` pinning `3f4897a4`); Podverse
> `develop` remains `14d25dcec` at `cdb524f2` with no newer Podverse sync PR to `7de668c` merged or
> opened, and `#1231` waits on operator confirmation or live re-verification of the
> `3f4897a4..cdb524f2` runtime delta (`#327` docs alignment + `#329` stale-sandbox
> cleanup/broker-gitfile hardening; current `main` `7de668c` additionally includes `#331`) before
> ready/merge. `podverse/metaboost#273` is merged at `4e2ca39d` (`2026-12-30T23:21:19Z`, merge
> commit `5347c75d`) after operator acceptance/merge and is no longer an open dependency;
> `podverse/metaboost#281` synced the MetaBoost consumer `org-shared` pointer to `7de668c` on
> `develop` (`4e5cfcda`). Phase 2 cleanup PRs: `podverse/podverse#1203` (open draft at `5cd5a487`;
> `guidance`/`label` passing; after `#1231`), `podverse/org-shared#194` (open draft at `ed5e2f76`;
> `check` passing; `BEHIND` current `main` `7de668c`; after consumer merge state), and
> `podverse/metaboost#245` (open draft at `6e752a4d`; refreshed by merging current `develop`
> `5347c75d`; no longer `541aa4cc` or `DIRTY`; `guidance`/`label` passing; clean/mergeable
> `MERGEABLE`, `BEHIND` current `develop` `4e5cfcda` after `#281`; no branch refresh in progress;
> waits only on operator live Docker fresh-worktree smoke).

## Goal

Make the **normal human app development flow**—not only agent coding—run inside Linux `org-sandbox`
containers for `podverse` and `metaboost` with feature parity: containerized dev servers/watch
stacks, host-browser access to slot-isolated ports, local `org-dev-env` seed/serve, headless
Playwright and unit/integration tests, and Linux-native `node_modules` owned inside containers
(no host root `node_modules` and no Mac npm installs). The settled three-lane mobile testing model
from `00-INDEX.md` decision 8 stays intact: (a) Linux `org-sandbox` containers for all agents and
non-native dev—including editing `apps/mobile`, lint, type-check, Jest unit/repository tests, and
Maestro YAML (zero simulator/BrowserStack contention); (b) macOS host simulators/emulators/devices
as the default for interactive mobile run/debug and Apple Watch/CarPlay/Android Auto/native work,
with a single-flight host mobile lock (concurrency = 1); and (c) BrowserStack for CI
(`nightly-e2e.yml`, `on-demand-e2e.yml`) and explicit `--local-opt-in` real-device checks only—
**not** the workstation or repo default. BrowserStack Open Source has 5 parallel sessions; Podverse
Nightly E2E uses 4 (2 iOS + 2 Android shards), leaving 1 reserved for explicit `--local-opt-in`
runs, and BrowserStack does not cover Apple Watch, CarPlay, Android Auto, or fast native inner-loop
debugging.

Then, **only after the containerized normal dev flow passes the acceptance matrix in both repos**,
execute the final cleanup gate that retires the Mac-host npm/lockfile workaround docs, rules,
skills, and host install guidance across `podverse`, `metaboost`, and `org-shared`, while keeping
CI's Linux-canonical lockfile rule, the release/bump-internal `update-lockfile-linux.sh` helper,
and the mobile-native host exception.

## Target Repositories

1. `podverse/org-shared` (branch: `feat/org-sandbox-dev-flow`; cleanup follow-up
   `docs/retire-host-npm-workflow`)
2. `podverse/podverse` (branch: `feat/containerized-dev-flow`; cleanup follow-up
   `docs/retire-host-npm-workflow`)
3. `podverse/metaboost` (branch: `feat/containerized-dev-flow`; cleanup follow-up
   `docs/retire-host-npm-workflow`)

## Dependencies & Phasing

- Depends on Plan 02 (`org-sandbox` host launcher) and Plan 03 (consumer adoption) being merged.
- **Phase 1 (implementation):** deliver containerized normal dev flow and prove the feature-parity
  matrix in both `podverse` and `metaboost`.
- **Phase 2 (cleanup/exit gate):** gate opened by the operator on 2026-12-30 after Phase 1 matrix
  evidence passed in both repos. Cleanup PRs are updated but still blocked on the corresponding
  consumer PR merges plus operator live Docker fresh-worktree smoke; do not mark the gate complete
  until that live smoke is recorded and the consumer cleanup PRs merge in order.

## Deliverables — Phase 1: Containerized Normal Dev Flow

1. **`org-sandbox` dev-flow runtime and host-browser access (`org-shared`):**
   - Extend the Plan 02 launcher with a persistent human-dev lifecycle while preserving existing
     `up`/`exec`/`refresh-env`/`down`/`status`:
     - `org-sandbox dev up --repo <podverse|metaboost> --worktree <path> [--profile <all|main|management|workers|web|storybook|mcp>] [--detach]`
       provisions/reuses the worktree container, publishes its slot ports, and starts the repo's
       normal dev/watch command in-container.
     - `org-sandbox dev logs|status|ports|down --worktree <path>` inspects long-running dev stacks
       and prints the host-browser URLs for that slot.
     - `org-sandbox deps --worktree <path>` provisions/refreshes container-owned Linux
       `node_modules` inside the container without touching any host `node_modules`.
   - **Slot-isolated port publishing:** derive every published port from the worktree's
     `worktree-env` slot (`REPO_PROFILES` slot 0 legacy defaults; linked slot `N` uses
     `slotBasePort + N*100 + offset`), publish on host loopback (`127.0.0.1`) at the exact same
     port numbers used inside the container, and keep all app processes communicating over
     `localhost:<slot-port>` inside that container. Extend the MetaBoost slot profile for
     **Storybook** (`packages/ui` currently `6006`, slot-isolated for linked worktrees) and ensure
     all Podverse slots including `test-assets` (`+60`) and MCP (`+20`) are published.
     Bind container dev servers on `0.0.0.0` inside the container only; host exposure stays
     loopback-only.
   - **Host-browser URL, redirect, cookie, and sidecar correctness:**
     - Container-mode `.env` materialization uses Docker service DNS names only for backing
       services (`podverse_local_db`, `podverse_local_keyvaldb`, `podverse_local_mq`,
     `podverse_local_directory_filter`, `podverse_e2e_mailpit`, `metaboost_local_postgres`,
     `metaboost_local_valkey`, `metaboost_e2e_mailpit`) while every browser-facing value uses the
       host-reachable `http://localhost:<slot-port>` origin: API/web/management URLs, CORS
       allowlists, cookie domain (`COOKIE_DOMAIN`/`API_COOKIE_DOMAIN=localhost`), OAuth/terms/asset
       URLs, `RUNTIME_CONFIG_URL`, Next `NEXT_PUBLIC_*` host/port values, MCP API base URL, and
       test-assets URLs.
     - Redirects preserve the host-facing `Host: localhost:<slot-port>` origin (no Docker service
       hostnames or container IPs in `Location`); cookies set by API/web/management stacks are
       accepted and replayed by the host browser over `http://localhost:<slot-port>`; the
       runtime-config sidecars (`/runtime-config`) return browser-usable URLs and work when fetched
       from both the browser and the same-container Next.js app; Podverse test-assets server
       (`2111`/slot `+60`) serves themes/media to the browser; MCP HTTP (`/mcp`, slot `+20`)
       works from a host MCP client/connector and inside the container, and MCP stdio remains
       runnable through `org-sandbox exec`.
     - Keep host-side dev env generation compatible with sandbox mode (update repo
       `scripts/local-env/setup.sh` or launcher materialization so host-dev localhost service
       assumptions never overwrite container backing-service DNS names, and public URLs never
       become Docker names).
   - **Linux-native `node_modules` owned inside containers:**
     - Provision root and workspace/package `node_modules` trees in container-owned Linux Docker
       named volumes (including Podverse standalone `apps/mobile` for container-side
       lint/type-check/Jest and any nested workspace `node_modules` paths), mounted over the
       worktree paths only inside the container.
     - Install only inside the Linux container with `npm ci`/repo `deps:init` against the
       committed Linux-canonical lockfile and the repo's pinned Node version (currently Node 26
       per `.nvmrc`/`engines`); never run root/workspace `npm install`/`npm ci` on macOS.
     - Verify no host root `node_modules` tree is populated (remove/avoid host `node_modules`
       artifacts; no Mac npm installs), while allowing standalone mobile dependencies on the macOS
       host for the preserved native mobile exception.
   - **Lifecycle/cleanup:** `org-sandbox dev down` stops dev processes and unpublishes ports;
     `remove-worktree.sh` releases the slot and removes/keeps container `node_modules` volumes per
     documented policy; `org-sandbox status` shows container, slot, published URLs, and node_modules
     volume ownership.

2. **Podverse and MetaBoost consumer dev-flow integration:**
   - In both repos, add/update sandbox-aware wrappers (Plan 03 Make targets plus documented
     `org-sandbox dev` usage) so normal human commands run in-container:
     - **Podverse:** `npm run dev:all:watch` (full watch stack: package watchers, worker watcher,
       API/management-API watch, web/management-web, both runtime-config sidecars, test-assets,
       MCP), `npm run dev:all`, main/management focused stacks, worker parser consumers
       (`npm run dev:workers:parsers`, `npm run dev:workers:parsers:catalog`, `dev:workers`), and
       MCP/test-assets commands. Run boundary worker parser consumers inside the same Podverse
       container (sharing slot DB/Valkey/MQ/Meilisearch DNS names) and verify queue parsing works.
     - **MetaBoost:** `npm run dev:all`, `npm run dev:all:watch` (API, management API in watch,
       web/management-web, both web sidecars, package/ORM watchers, Storybook) and `npm run
       storybook` on a slot-isolated port.
   - Ensure hot reload/watch actually propagates host edits into the container (mount event
     delivery or documented polling fallback only if required); no source file lives in a
     container-only copy. Document any watch-specific env needed and keep default npm scripts
     usable unchanged inside the container.
   - Keep `deps-init`/`deps-ensure` execution container-side; Phase 1 may temporarily keep host
     guardrails while docs are updated, but normal workflow must use `org-sandbox` container Linux
     `node_modules`.

3. **Containerized `org-dev-env` seed/serve flow (`org-shared/dev-env`):**
   - Update `dev-env` Make targets and docs so the normal local flow runs with no host npm
     installs or host app processes:
     - `make check` validates Docker/`org-sandbox` and target worktrees instead of requiring host
       repo Node/direnv app execution.
     - `make install` provisions/builds both repos' dependencies inside their `org-sandbox`
       containers (`deps:init`, package builds, Podverse workers build, MetaBoost generate-data
       build).
     - `make up`/`make link`/`make env` write only non-secret `dev-env.env` overrides and
       materialize/refresh them into the target worktree containers via `org-sandbox` (no symlink
       escapes into `~/.config` inside containers).
     - `make seed` runs the corpus generation and Podverse/MetaBoost seed commands inside their
       containers (starting a temporary dev-env server if needed), with both repos reaching the
       stand-in directory and feed URLs at `http://localhost:4300` (container loopback bridge to
       the shared `org-dev-env` service, and host browser reaches `http://localhost:4300` through
       the published port).
     - `make serve` runs the feed/stand-in-directory server in a containerized `org-dev-env`
       service attached to both repos' backing networks and publishes host `127.0.0.1:4300`
       (honoring `DEV_ENV_PORT` everywhere); `make status`/`down`/`wipe` work container-aware.
   - Preserve one shared deterministic corpus/manifest and both repo seeds; concurrent worktree
     slots still use their own slot ports while sharing the dev-env service safely.

4. **Headless Playwright, unit, integration, and type-check flows in containers:**
   - Run lint, type-check, builds, unit tests (including Vitest), API/management-API integration
     tests, and headless Playwright E2E (`make e2e_*`/`npm run test:e2e:web`, scoped/custom-theme
     configs) inside `org-sandbox` containers using image-installed Chromium/runtime deps and
     container-owned test artifacts/ports; no host Playwright browser dependency for normal runs.
   - Keep mobile lint/type-check/Jest and Maestro YAML edits runnable in-container (lane A, zero
     simulator/BrowserStack contention); keep macOS host simulators/emulators/devices as the
     default for interactive mobile run/debug and Watch/CarPlay/Android Auto/native work (lane B);
     keep BrowserStack for CI (`nightly-e2e.yml`, `on-demand-e2e.yml`) and explicit
     `--local-opt-in` real-device checks only (lane C, not the default).

5. **Single-flight host mobile lock (concurrency = 1, $0) around Podverse local mobile dev/Maestro scripts:**
   - Wrap the Podverse scripts that drive host mobile development/Maestro (starting the iOS
     Simulator/Android emulator, Metro, and local Maestro runs) in a single global host mobile
     lock so two local worktrees cannot accidentally collide on the host simulator/emulator/Metro
     port.
   - Reuse `org-shared/worktree-env`'s atomic directory-lock pattern (`fs.mkdirSync` lock directory
     + `owner.json` with PID + `createdAt`, stale-PID reclamation via `process.kill(pid, 0)`) with
     no new dependency or paid service; $0 cost and zero BrowserStack sessions consumed.
   - Fail fast instead of queueing when another live worktree owns the lock, with an error naming
     the owning worktree path/branch (and PID/command), so the second run is blocked immediately;
     reclaim stale locks from dead PIDs and always release on normal exit/signals.
   - Keep container mobile work (edit/lint/type-check/Jest/unit/repository tests/Maestro YAML) and
     BrowserStack CI completely outside this lock; it guards only lane B host interactive runs.

6. **Feature-parity/acceptance matrix (must pass in both repos before Phase 2):**

| Area | Required behavior | Podverse acceptance evidence | MetaBoost acceptance evidence |
| --- | --- | --- | --- |
| Toolchain & isolation | Container is Linux non-root `org-sandbox`; repo Node/lockfile toolchain matches `.nvmrc`/`engines`; no host home/SSH/gh/admin mounts; backing services via Docker DNS | `id -u != 0`, `node --version`, `npm --version`, Linux platform check, allowed/blocked egress smoke | Same checks in MetaBoost worktree container |
| Container node_modules | Root/workspace/mobile container `node_modules` provisioned from lockfile in Linux container-owned volumes; no host root `node_modules`; no Mac root npm install | `deps:init`/`org-sandbox deps` succeeds; host worktree has no populated root `node_modules`; Linux native binary loads | Same checks for MetaBoost workspaces; host worktree has no populated root `node_modules` |
| Dev servers & hot reload | Full dev/watch stack runs in-container; editing a source file on host triggers watcher rebuild/HMR without container restart | `npm run dev:all:watch`, `dev:all`, both sidecars, test-assets, MCP, and `dev:workers:parsers`/`parsers:catalog` healthy; host edit changes served web/API/worker output | `npm run dev:all`, `npm run dev:all:watch`, both sidecars, management apps where included, and Storybook healthy; host edit triggers rebuild/HMR |
| Host browser access | Host browser reaches published loopback slot ports; URLs use `localhost:<slot-port>`; redirects/cookies/runtime-config/test-assets work | Host browser loads web/management-web over slot ports; login/session cookie round-trip; redirect stays on `localhost:<slot-port>`; sidecar `/runtime-config` and test-assets assets load; MCP `/mcp` works from host/editor | Host browser loads web/management-web over slot ports; login/session cookie round-trip; redirect stays on `localhost:<slot-port>`; sidecar `/runtime-config` and Storybook load |
| Slot isolation | Two linked worktrees of same repo (and Podverse + MetaBoost together) have distinct slot ports; only loopback published | Concurrent `dev:all:watch` in two slots + both repos; browser checks distinct ports; DB/Valkey/MQ/Meili prefixes isolated | Concurrent `dev:all:watch` in two slots + Podverse; distinct ports, Storybook slot-isolated, DB/Valkey isolated |
| `org-dev-env` flow | `check`/`install`/`up`/`seed`/`serve`/`status`/`down`/`wipe` run containerized; one shared corpus seeds both repos; feed/directory at `localhost:4300` works from containers and host browser | `make install`, `make up`, `make seed`, `make serve` produce linked feeds, parsed catalog, users/recommendations; host browser fetches feed/media/stand-in API | `make install`, `make up`, `make seed`, `make serve` produce buckets/seed data from same manifest; host browser fetches feed/media/stand-in API |
| Tests in container | Lint, type-check, build, unit/Vitest, API integration, headless Playwright run in container; no host browser needed | `lint`, `type-check`, `test:unit`, `test:e2e:api`, Playwright web/management/custom-theme suites pass headless | `lint`, `type-check`, `test:unit`, `test:e2e:api`, Playwright web/management suites pass headless |
| Mobile three-lane model | Container handles mobile editing/lint/type-check/Jest/Maestro YAML with zero simulator/BrowserStack contention; macOS host simulators/emulators/devices are the default for interactive/native mobile work (Watch/CarPlay/Android Auto/fast inner loop); BrowserStack is CI + explicit `--local-opt-in` only (4 of 5 Open Source sessions used by Nightly E2E, 1 reserved), not the default; standalone mobile deps stay on macOS host | Container mobile lint/type-check/Jest pass; documented macOS native dev/e2e command works on host with standalone mobile deps only; BrowserStack CI wiring stays on `nightly-e2e.yml`/`on-demand-e2e.yml` without becoming a repo default | N/A (document three-lane mobile policy in repo docs if mobile exists) |
| Host mobile lock | Single-flight host mobile lock (concurrency = 1, $0) around Podverse local mobile dev/Maestro scripts; second worktree fails fast naming the owning worktree; stale-PID lock reclaimed; container/BrowserStack lanes unaffected | Two concurrent local worktrees start mobile dev/Maestro: first acquires, second fails fast naming owner worktree/branch; SIGKILL holder then next run reclaims stale lock; container mobile work runs concurrently with no lock contention | N/A (Podverse mobile only; reuse worktree-env lock pattern if mobile is added) |

## Deliverables — Phase 2: Final Cleanup / Exit Gate (Gate Open; Consumer Merges + Live Smoke Owed)

The Phase 1 matrix passed in both repos and the operator opened the cleanup gate on 2026-12-30;
cleanup PRs remain blocked on the corresponding consumer PR merges plus operator live Docker
fresh-worktree smoke:

1. **Retire Mac-host npm/lockfile workaround docs in `podverse` and `metaboost`:**
   - `docs/development/tooling/LOCKFILE-LINUX.md`: remove Mac troubleshooting (`Cannot find module
     ...-darwin-arm64`, host `npm install`, `Bus error`/Rosetta/`LOCKFILE_DOCKER_PLATFORM` Mac
     workarounds) and Mac dependency-change steps. Keep the **Linux-canonical lockfile rule for
     CI**: CI runs Linux, lockfile changes are made inside the Linux `org-sandbox` container, and
     release/bump scripts may invoke the internal helper.
   - `.agents/skills/native-deps-platform-mismatch/SKILL.md` (both repos): remove/retire the
     Mac-host `rm -rf node_modules && npm install`/host `npm install` remediation. Either delete
     the skill or rewrite it to container-only repair (re-provision container Linux
     `node_modules` inside `org-sandbox`; no host root npm installs; mobile standalone exception
     noted separately if needed).
   - `.cursor/rules/reinstall-node-modules-after-linux-npm.mdc` (both repos): delete/retire the
     rule and any references to it (e.g. `org-shared/docs/llm/AGENT-GUIDANCE-ARCHITECTURE.md`
     inventory); there is no host root `node_modules` to reinstall after scripts.
   - Update remaining repo docs/rules/skills that tell developers to install root deps on macOS or
     run `update-lockfile-linux.sh` for normal dependency changes: Podverse
     `docs/development/AGENTS-REFERENCE.md`, `docs/development/CONTRIBUTING.md`,
     `.cursor/rules/mcp-app-boundaries.mdc`, `.agents/skills/npm-audit/SKILL.md`,
     `apps/mobile/APPS-MOBILE.md` (root vs mobile distinction), and MetaBoost `docs/PUBLISH.md`,
     `docs/QUICK-START.md`, `.agents/skills/github/SKILL.md`. Point root/workspace dependency work
     at the Linux `org-sandbox` flow.

2. **Retire host `deps-init`/`start_feature_worktree` npm install guidance (`podverse`, `metaboost`):**
   - `scripts/dev/deps-init.sh` and `scripts/dev/deps-ensure.sh`: remove/update host Mac npm
     install comments and behavior; root/workspace installs run inside `org-sandbox` containers
     (refuse or delegate to `org-sandbox` on a macOS host). Preserve the standalone mobile
     dependency path on macOS as required for native mobile builds.
   - `scripts/start-feature-worktree.sh` (both repos): remove host `npm install`/`./scripts/nix/with-env
     npm install` step; provision/prepare the `org-sandbox` worktree container and its container
     Linux `node_modules` instead, update next-step output to show container dev/browser URLs, and
     keep local env materialization compatible with `org-sandbox`.
   - Update `scripts/publish/bump-version.sh` only as needed so it keeps calling the internal
     `scripts/development/update-lockfile-linux.sh`; keep `update-lockfile-linux.sh` exclusively
     for release/bump automation (readjust stale `sync-develop-to-staging.sh`/`sync-staging-to-main.sh`
     Mac hints to release-only wording, without advertising it as normal Mac dependency workflow).

3. **Retire host app-process docs and `org-dev-env` host flow (`org-shared`):**
   - `dev-env/README.md` and `dev-env/Makefile` help text: replace host `npm run dev:all:watch`/
     `npm run dev:all`/host `make install`/direnv-app instructions with the containerized
     `org-dev-env` flow (container dev servers, `make serve` service, host browser URLs,
     materialized non-secret overrides), keeping troubleshooting accurate for containers.
   - `docs/WORKTREE-ISOLATION.md`: replace "host app processes (`npm run dev:*`, Vitest, Playwright)
     run on the host" with containerized app/test processes inside `org-sandbox` on slot-isolated
     ports, host-browser loopback access, and host reserved for Docker/launcher plus the
     macOS-native mobile exception; update day-to-day commands/slot profiles (including Storybook).
   - Update `org-shared` skills that reference `update-lockfile-linux` or host npm/deps/dev flow:
     `llm/skills/abcmcfix/reference.md` and `llm/skills/abcoverridesupdate/SKILL.md` (refresh
     lockfiles inside the Linux sandbox, not host `update-lockfile-linux.sh`; keep Podverse
     `apps/mobile` standalone lockfile/host mobile exception), plus `abcwtpr`, `abcissue`,
     `abcplan`, `abcresetandpreparepodverse`, and `monorepo-root-scripts` where they instruct host
     `npm run deps:init`/host dev processes—use `org-sandbox` container commands.

4. **Keep these rules and exceptions intact:**
   - Linux-canonical `package-lock.json` for CI/adoption; CI remains Linux.
   - `scripts/development/update-lockfile-linux.sh` remains only where release/bump scripts need
     it internally (e.g. `scripts/publish/bump-version.sh`); no developer-facing docs/skills
     require it.
   - Three-lane mobile model: Linux `org-sandbox` containers for all agents/non-native mobile dev;
     macOS host simulators/emulators/devices as the default for interactive/native mobile work
     (Xcode, iOS Simulator, Android emulator/device, Maestro, Watch/CarPlay/Android Auto) with the
     single-flight host mobile lock (concurrency = 1); BrowserStack for CI (`nightly-e2e.yml`,
     `on-demand-e2e.yml`) and explicit `--local-opt-in` only (not the workstation or repo default);
     standalone mobile dependencies on the macOS host remain supported; no root/workspace/server
     `node_modules` on macOS host.

5. **Cleanup verification gate:**
   - Grep/check across `podverse`, `metaboost`, and `org-shared` (excluding history/completed
     plans) finds no remaining instructions to run host root `npm install`/`npm ci`, `rm -rf
     node_modules && npm install`, `reinstall-node-modules-after-linux-npm.mdc`,
     `native-deps-platform-mismatch` Mac-host remediation, or `update-lockfile-linux.sh` for
     normal dependency changes; no host app-process instructions remain in `dev-env/README.md` or
     `WORKTREE-ISOLATION.md`; `update-lockfile-linux.sh` is still called by
     `scripts/publish/bump-version.sh`; Linux-canonical lockfile CI guidance and mobile-native
     host exception docs remain.
   - Fresh-worktree smoke test: create a new sibling worktree with the updated
     `start_feature_worktree` path; confirm no host root `node_modules` appears, dependencies are
     provisioned inside the container, normal dev/browser/tests/dev-env flows still pass the
     matrix, and macOS-native mobile workflow remains available.
   - Record cleanup evidence in the issues/PRs without secrets; reopen/revert cleanup if the
     containerized flow regresses.

## Verification

- Open separate PRs per repo (and cleanup follow-ups if kept separate), each linked to its GitHub
  issue.
- Phase 1: record feature-parity matrix pass/fail evidence for both `podverse` and `metaboost`
  (including two concurrent worktree slots plus cross-repo `org-dev-env`, and the single-flight
  host mobile lock fail-fast/stale-PID-reclaim check) in the issues/PRs.
- Phase 2: run cleanup grep checks and fresh-worktree smoke test; only then mark Plan 06 and the
  plan set's final exit gate satisfied.
