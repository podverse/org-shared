# `worktree-env`

Zero-dependency Node ESM slot allocator, port/namespace mapper, and machine-wide E2E concurrency
limiter for parallel git worktrees across `podverse`, `metaboost`, and future org monorepos.

See [docs/WORKTREE-ISOLATION.md](../docs/WORKTREE-ISOLATION.md) for the full org-wide architecture
and workstation tuning guide, and [docs/REPOSITORY-LAYOUT.md](../docs/REPOSITORY-LAYOUT.md) for
the `worktrees/` and `workspaces/` directory layout.

## Commands

```bash
# Acquire (or reuse) the sticky slot number for the current checkout (primary = 0)
./bin/worktree-slot.mjs acquire

# Print shell exports (or --format dotenv / json) for the current checkout's slot
./bin/worktree-slot.mjs env --format shell

# Show all active slots and workstation limits
./bin/worktree-slot.mjs status

# Release a slot manually (remove-worktree.sh runs this automatically)
./bin/worktree-slot.mjs release --path ../worktrees/podverse_feature_foo

# Reclaim stale slots whose directories are missing or no longer git checkouts
./bin/worktree-slot.mjs prune

# Run an E2E command under the shared machine-wide heavy-work semaphore
./bin/worktree-slot.mjs exec-e2e --label "podverse:web-e2e" -- npm run test:e2e

# Run any heavy command (full build/type-check/lint, dev stack, API integration)
./bin/worktree-slot.mjs exec-heavy --label "podverse:build" -- npm run build
```

The heavy-work semaphore defaults to `2` machine-wide (`SANDBOX_MAX_HEAVY_JOBS`, with
`WORKTREE_MAX_CONCURRENT_E2E` as an alias, in the environment or
`~/.config/podverse-org/workstation.env`) and reclaims dead-PID lock tokens. `exec-e2e` and
`exec-heavy` share the same budget.

## Tests

```bash
node --test test/*.test.mjs
```
