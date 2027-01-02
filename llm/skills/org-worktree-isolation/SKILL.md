---
name: org-worktree-isolation
description: Use when changing local Docker infra, .env generation, test DBs, Valkey/MQ/Meilisearch, or Playwright/Vitest ports in Podverse, MetaBoost, or future org repos.
---

# Org-Wide Parallel Worktree Isolation

All org monorepos (`podverse`, `metaboost`, and future next-gen repos) isolate parallel git
worktrees using **shared per-repo backing infrastructure** + **managed slot allocation** from
`org-shared/worktree-env/`.

Full architecture and port maps: [docs/WORKTREE-ISOLATION.md](../../docs/WORKTREE-ISOLATION.md).
Directory layout and migration: [docs/REPOSITORY-LAYOUT.md](../../docs/REPOSITORY-LAYOUT.md).

Linked worktrees live under the repos root's `worktrees/` directory, not beside the primary
checkouts at the top level.

## Non-Negotiable Rules

1. **One shared backing-infra stack per monorepo — never duplicate dev and test containers.**
   - Dev and test databases live in the same repo-local Postgres container.
   - Dev and test Valkey state live in the same repo-local Valkey container (`--databases 32`),
     isolated by `KEYVALDB_DB` (`slot * 2` for dev, `slot * 2 + 1` for test).
   - Separate monorepos never share a Postgres or Valkey container.
   - Mailpit ports are unique per monorepo (`podverse`: `1025`/`8025`, `metaboost`: `1026`/`8026`).
2. **Never hardcode localhost ports, DB names, or Valkey DB indices in apps, tests, or E2E specs.**
   - Slot `0` (primary checkout) keeps legacy default ports and DB names.
   - Linked worktrees (`slot 1..WORKTREE_MAX_SLOTS`) derive all host ports, DB names (`_s<N>`),
     Valkey DB indices, and queue/index prefixes from `worktree-slot env`.
   - New Playwright specs and helpers must read base URLs (`baseURL`, `E2E_WEB_API_URL`,
     `E2E_WEB_URL`, `TEST_ASSETS_URL`, `MAILPIT_HTTP_URL`, etc.) rather than literal `localhost:4030`
     or `localhost:4012`.
3. **Respect workstation resource caps.**
   - Slot acquisition enforces `WORKTREE_MAX_SLOTS` (default `4` per repo, configurable in
     `~/.config/podverse-org/workstation.env`).
   - Heavy work (Playwright/Chromium E2E, full builds/type-check/lint, dev stacks, API
     integration) shares a machine-wide semaphore (default `2`; `SANDBOX_MAX_HEAVY_JOBS` or
     `WORKTREE_MAX_CONCURRENT_E2E`). Use `worktree-slot exec-heavy -- <command...>` (or
     `exec-e2e`, same budget); lightweight sandboxes stay unthrottled.
   - Local `org-sandbox` containers share a hard host-wide cap, `SANDBOX_MAX_LOCAL_SANDBOXES`
     (default `8` across all repos, excluding the overseer; set in `workstation.env`), and new
     starts require `SANDBOX_MIN_FREE_RAM_GB` (default `4` GB) host free RAM.
4. **Clean up slots when removing worktrees.**
   - Always remove worktrees with `../org-shared/llm/scripts/remove-worktree.sh`. It invokes
     `scripts/local-env/cleanup-slot.sh` (dropping slot DBs and flushing slot Valkey DBs) and
     releases the slot automatically.
5. **Preserve `KEYVALDB_DB` isolation on flush.**
   - Test and E2E setup scripts must call `FLUSHDB` on their selected `KEYVALDB_DB` — never
     `FLUSHALL`, which would wipe other parallel worktrees.
