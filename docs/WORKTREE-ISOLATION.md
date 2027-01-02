# Org-Wide Parallel Worktree Isolation

Primary checkouts live at the top level of the repos root (for example `~/repos/pv/podverse`);
linked worktrees live under `<repos-root>/worktrees/<repo>_<branch_slug>`, and workspace files
live under `<repos-root>/workspaces/`. See
[REPOSITORY-LAYOUT.md](REPOSITORY-LAYOUT.md) for the layout and migration command.

This document defines the Podverse organization standard for running parallel git worktrees
(humans or AI coding agents) side-by-side on a single workstation without port, database, cache,
queue, or container collisions — while keeping workstation RAM and CPU usage bounded.

## Architecture: Shared Per-Repo Backing Infra + Managed Slot Isolation

Instead of spinning up duplicate Postgres, Valkey, MQ, or Meilisearch containers for every
worktree (or separate containers for dev vs. test), every monorepo runs **one shared backing
infrastructure stack** and isolates each worktree **logically** via a managed **slot (`0..N`)**:

1. **One shared backing-infra stack per monorepo (dev + test merged):**

   - **Podverse** (`podverse`):
     - `podverse_local_db` (`postgres:19.0`, `:5432`) — hosts both dev and test DBs for all slots
     - `podverse_local_keyvaldb` (`valkey`, `:6379`, `--databases 32`) — logical DB index per slot
     - `podverse_local_mq` (`activemq-artemis`, `:5684`) — queue prefix per slot
     - `podverse_local_directory_filter` (`meilisearch`, `:7700`) — index prefix per slot
     - `podverse_e2e_mailpit` (`mailpit`, `:1025` SMTP / `:8025` HTTP)
   - **MetaBoost** (`metaboost`):
     - `metaboost_local_postgres` (`postgres:19.0`, `:5532`) — hosts both dev and test DBs for all slots
     - `metaboost_local_valkey` (`valkey`, `:6479`, `--databases 32`) — logical DB index per slot
     - `metaboost_e2e_mailpit` (`mailpit`, `:1026` SMTP / `:8026` HTTP — separated from Podverse)
   - **Separate monorepos never share databases or Valkey containers.**
   - **Containerized app/dev processes** (`npm run dev:*`, Vitest, Playwright) run inside the
     worktree's `org-sandbox` container against the shared backing containers over Docker DNS,
     using deterministic slot-specific DB names, logical indices, prefixes, and port offsets. The
     container publishes the slot's app/dev ports on loopback at the deterministic slot ports
     above; backing services stay on the repo-local Docker network and are reached by container
     DNS names (for example `podverse_local_db:5432`, `metaboost_local_postgres:5432`). The host is
     reserved for Docker/backing services, the `org-sandbox` launcher, and the macOS-native mobile
     exception (Xcode/iOS Simulator/Android/Maestro/BrowserStack); see
     [Containerized worktrees](#containerized-worktrees-org-sandbox) and
     [AGENT-SANDBOX.md](AGENT-SANDBOX.md).

2. **Managed slot pool (`0..WORKTREE_MAX_SLOTS`):**

   - **Slot `0` (primary checkout):** Always preserves legacy default ports and DB names
     (`podverse_app`, `podverse_app_test`, `3000`/`3002`, `4030`/`4032`, etc.).
   - **Slots `1..WORKTREE_MAX_SLOTS` (linked worktrees):** Automatically assigned a sticky slot
     stored in `~/.config/podverse-org/slots/<repo>.json` using atomic directory locking.
   - Stale slots (whose worktree directory was deleted outside `remove-worktree.sh`) are reclaimed
     automatically on the next `acquire` or `status`.
   - `org-shared/llm/scripts/remove-worktree.sh` automatically runs the repo's
     `scripts/local-env/cleanup-slot.sh` (dropping that slot's Postgres DBs and flushing its Valkey
     DBs) and releases the slot in the registry.

3. **Deterministic logical isolation per slot:**

| Resource                            | Slot `0` (Primary)                                             | Slot `N` (`1..MAX_SLOTS`)                                                 |
| ----------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Postgres dev DBs                    | `<repo>_app`, `<repo>_management`                              | `<repo>_app_s<N>`, `<repo>_management_s<N>`                               |
| Postgres test DBs                   | `<repo>_app_test`, `<repo>_management_test`                    | `<repo>_app_test_s<N>`, `<repo>_management_test_s<N>`                     |
| Valkey logical DB                   | dev=`0`, test=`1`                                              | dev=`2*N`, test=`2*N + 1`                                                 |
| MQ queue prefix (Podverse)          | _(none)_                                                       | `s<N>-`                                                                   |
| Meilisearch index prefix (Podverse) | _(none)_                                                       | `s<N>_`                                                                   |
| Podverse port block                 | Legacy defaults (`3000..3102`, `4030..4230`, `2111`)           | `13000 + N*100` (`13100..13199`, `13200..13299`, ...)                     |
| MetaBoost port block                | Legacy defaults (`4000..4102`, `4010..4120`, Storybook `6006`) | `14000 + N*100` (`14100..14199`, `14200..14299`, ...)                     |
| Future next-gen repos               | Repo defaults                                                  | Reserve `15000+` (`15000`, `16000`, ...) in `worktree-env/src/config.mjs` |

4. **Slot port offsets (`base = slotBasePort + N * 100`, published on the host from the
   worktree's `org-sandbox` container):**
   - `+00`: API dev
   - `+01`: Web sidecar dev
   - `+02`: Web dev
   - `+10`: Management API dev
   - `+11`: Management web sidecar dev
   - `+12`: Management web dev
   - `+20`: MCP HTTP dev (Podverse)
   - `+30`: Web E2E API
   - `+31`: Web E2E sidecar
   - `+32`: Web E2E Next.js
   - `+33`: Web E2E registry (MetaBoost)
   - `+40`: Management E2E API
   - `+41`: Management E2E sidecar
   - `+42`: Management E2E Next.js
   - `+43`: Management E2E registry (MetaBoost)
   - `+50`: Mobile E2E API (Podverse)
   - `+60`: Test assets server (Podverse)
   - `+70`: Vitest API integration port
   - `+71`: Vitest management-API integration port
   - `+80`: Storybook (MetaBoost `packages/ui`)

## Workstation Resource Limits

Defaults are tuned for a **32 GB RAM / 10-core Apple Silicon** workstation:

- `WORKTREE_MAX_SLOTS=4` — maximum provisioned linked worktree slots per repo
- `SANDBOX_MAX_HEAVY_JOBS=2` (alias `WORKTREE_MAX_CONCURRENT_E2E=2`) — machine-wide heavy-work
  semaphore for Playwright/Chromium E2E, full builds/type-check/lint, dev stacks, and API
  integration
- `SANDBOX_MAX_LOCAL_SANDBOXES=8` — maximum concurrently running local `org-sandbox` containers
  across all repos, excluding the overseer
- `SANDBOX_MIN_FREE_RAM_GB=4` — minimum host free RAM required before starting a new local sandbox
  container

Override per workstation by creating `~/.config/podverse-org/workstation.env`:

```bash
# Example for a 16 GB laptop:
WORKTREE_MAX_SLOTS=2
SANDBOX_MAX_HEAVY_JOBS=1
SANDBOX_MIN_FREE_RAM_GB=4

# Example for a 64 GB workstation:
WORKTREE_MAX_SLOTS=6
SANDBOX_MAX_HEAVY_JOBS=3
```

You can also override for a single shell invocation via environment variables (`WORKTREE_MAX_SLOTS`,
`SANDBOX_MAX_HEAVY_JOBS`, `WORKTREE_MAX_CONCURRENT_E2E`, `SANDBOX_MAX_LOCAL_SANDBOXES`,
`SANDBOX_MIN_FREE_RAM_GB`, `WORKTREE_STATE_DIR`).

These values are ceilings, not targets. Every sandbox, backing stack, browser, dev server, and
build shares the host Docker VM and macOS memory, CPU, and disk. Before a parallel batch, check
aggregate host load, start small, watch it, and add work only after earlier sessions complete. Wrap
heavy container commands with `worktree-slot exec-heavy -- <command...>` or
`org-sandbox exec --heavy --worktree <path> -- <command...>` (one wrapper, not both); lightweight
sandboxes stay unthrottled by the heavy semaphore. Clean up finished sandboxes and worktrees
promptly. If the host is under pressure or freezes, stop or reduce idle sandboxes and prioritize
the critical path instead of restarting every interrupted session. Cloud burst is not enabled for
agents; see [AGENT-SANDBOX.md](AGENT-SANDBOX.md#local-concurrency-and-host-stability).

## Containerized worktrees (`org-sandbox`)

All interactive coding agents run inside the `org-sandbox` container by default; see
[AGENT-SANDBOX.md](AGENT-SANDBOX.md) and `sandbox/README.md` in `org-shared`. The host launcher
keeps the same managed slot model:

- `org-sandbox up --repo <repo> --worktree <path>` acquires or reuses the worktree's sticky slot
  via `org-shared/worktree-env`, materializes host override `.env` files as real files into the
  worktree, writes slot state into RAM-only `/run/secrets/worktree-env`, and starts a hardened
  container that joins `podverse_sandbox_internal` plus the repo's shared backing network.
- Only the canonical worktree (`/workspace`) and narrow linked-worktree git metadata are mounted.
  Host `~`, `~/.config/*`, `~/.ssh`, `~/.gitconfig`, cloud admin paths, and
  `/var/run/docker.sock` are never mounted.
- Slot-isolated env vars (`WORKTREE_SLOT`, DB suffixes, Valkey DB indices, queue/index prefixes,
  and app ports) are injected into the container environment. App-facing URLs such as
  `http://localhost:3000` stay unchanged; backing services use container-side Docker DNS names:

  | Repo        | Container-side slot backing-service hostnames                                                                                                                    |
  | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `podverse`  | `podverse_local_db:5432`, `podverse_local_keyvaldb:6379`, `podverse_local_mq:5672` (host `5684`), `podverse_local_directory_filter:7700`, `podverse_e2e_mailpit` |
  | `metaboost` | `metaboost_local_postgres:5432` (host `5532`), `metaboost_local_valkey:6379` (host `6479`), `metaboost_e2e_mailpit`                                              |

- Separate repos never share backing services or Valkey containers. Slot `0` keeps legacy
  defaults; linked worktrees use the slot-specific names, ports, and Vault/Valkey DB indices.
- Consumer repos provide `make sandbox_up`, `make sandbox_exec CMD="..."`,
  `make sandbox_refresh_env`, and `make sandbox_down` wrappers around the shared launcher.
- Normal human dev flow uses `org-sandbox dev up --repo <repo> --worktree <path> --profile <...>`
  (slot-isolated host loopback port publishing, container-wide dev process, `/workspace`
  node_modules volumes owned by the container), `org-sandbox dev status|logs|ports|down`, and
  `org-sandbox deps` for lockfile-strict Linux `node_modules` without populating host
  `node_modules`. Slot ports are published only on `127.0.0.1`; backing services stay on the
  shared Docker network via service DNS names while browser-facing URLs use
  `http://localhost:<slot-port>`.
- Headless Playwright and repo test make targets run inside the container using the image's
  pinned Playwright Chromium at `/opt/ms-playwright` (`PLAYWRIGHT_BROWSERS_PATH`). Agents run
  narrow API integration and web/management-web Playwright E2E themselves inside `org-sandbox`
  when the container test stack supports it, instead of deferring those checks to the operator;
  a missing sandbox or consumer test-stack capability is a setup gap to fix/report.

## Day-to-Day Commands

Run the slot/orchestration commands from a primary checkout. From a worktree under
`worktrees/`, the primary `org-shared` checkout is `../../org-shared` (or use the worktree's
`org-shared` submodule). App/dev/test processes run inside the worktree's Linux `org-sandbox`
container; the host runs Docker/backing services and the launcher, plus the macOS-native mobile
exception (Xcode/iOS Simulator/Android/Maestro/BrowserStack).

```bash
# Inspect active worktree slots across all repos
node ../org-shared/worktree-env/bin/worktree-slot.mjs status

# Print the derived env vars for the current worktree
node ../org-shared/worktree-env/bin/worktree-slot.mjs env --format shell

# Reclaim stale slots whose directories were manually deleted
node ../org-shared/worktree-env/bin/worktree-slot.mjs prune

# Standard worktree setup (acquires slot and writes slot-isolated .env files)
make local_env_worktree_setup

# Container-owned Linux node_modules and the normal dev stack (from the worktree root)
make sandbox_deps
make sandbox_dev_up                  # default profile all (Podverse/MetaBoost dev:all:watch)
make sandbox_dev_ports               # host-browser http://localhost:<slot-port> URLs
make sandbox_dev_status
make sandbox_dev_down

# Focused profiles (Podverse: main|management|workers|web|mcp; MetaBoost: main|web|storybook)
make sandbox_dev_up SANDBOX_PROFILE=workers SANDBOX_DEV_ARGS="--detach"
make sandbox_storybook               # MetaBoost Storybook on slot port 6006 / +80

# Standard worktree removal (drops slot DBs, flushes Valkey DBs, releases slot)
../org-shared/llm/scripts/remove-worktree.sh --delete-branch ../worktrees/podverse_feature_example
```

## Onboarding Future Next-Gen Repos

Any new monorepo in the Podverse org that runs local services or E2E tests must adopt this pattern
from day one:

1. Reserve a non-overlapping backing-infra port range (Postgres, Valkey, Mailpit) and a `1000`-port
   slot base (`15000`, `16000`, ...) in `org-shared/worktree-env/src/config.mjs`.
2. Merge dev and test backing containers into one shared repo-local stack (`--databases 32` on
   Valkey).
3. Source `worktree-slot env` inside `scripts/local-env/setup.sh`, `Makefile` test/E2E targets,
   Vitest setup, and Playwright configs — never hardcode `localhost:<port>` or fixed test DB names
   in tests or scripts.
4. Provide `scripts/local-env/cleanup-slot.sh` so `remove-worktree.sh` automatically drops slot DBs
   and flushes slot Valkey DBs on removal.
5. Wrap Playwright E2E and other heavy make targets with `worktree-slot exec-e2e` or
   `worktree-slot exec-heavy` (shared machine-wide heavy-work semaphore).
