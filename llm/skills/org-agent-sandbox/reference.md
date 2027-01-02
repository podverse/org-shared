# Org agent sandbox reference

## Consumer repo wiring

Podverse and MetaBoost expose repo-root sandbox targets backed by `sandbox.config.json` and a
thin `.devcontainer/devcontainer.json` wrapper that references the shared org image:

```bash
make sandbox_up           # org-sandbox up for this worktree (+ materialized env)
make sandbox_exec CMD="npm run lint"
make sandbox_refresh_env  # re-materialize host overrides
make sandbox_down
```

The manifest records the repo profile, Docker backing network, backing-service hostnames,
materialized `.env` directory, and dev-secret OpenBao path. Keep scripts in `scripts/local-env/`
working in sandbox mode without requiring symlinks into `~/.config/<repo>/`.

## Three-lane mobile testing policy

BrowserStack is CI / explicit `--local-opt-in` only, never the workstation or repo default.

- **Lane A — Linux `org-sandbox` containers (all agents and non-native dev):** editing
  `apps/mobile`, lint, type-check, Jest unit/repository tests, and Maestro YAML edits. Zero
  simulator or BrowserStack contention.
- **Lane B — macOS host simulators/emulators/devices (default for interactive mobile dev):**
  running/debugging the mobile app interactively, Apple Watch, CarPlay, Android Auto, and all
  native work, plus fast native inner-loop debugging. Host mobile concurrency is **1**, enforced
  by the single-flight host mobile lock around Podverse local mobile dev/Maestro scripts.
- **Lane C — BrowserStack (CI + explicit `--local-opt-in` real-device checks only):**
  `nightly-e2e.yml` uses 4 sessions (2 iOS + 2 Android shards); `on-demand-e2e.yml` stays on
  BrowserStack CI. BrowserStack Open Source provides 5 parallel sessions, leaving 1 reserved for
  explicit `--local-opt-in` runs. BrowserStack does not cover Apple Watch, CarPlay, Android
  Auto, or fast native inner-loop debugging.

## GitHub identity and email privacy

- Commits keep the operator's configured host Git `user.name`/`user.email`; the launcher passes
  them as `GIT_AUTHOR_*`/`GIT_COMMITTER_*` without mounting host `.gitconfig`.
- Recommend contributors enable GitHub **"Keep my email addresses private"** and set host git
  email to `<id>+<username>@users.noreply.github.com` so commits do not expose a personal email.
- Use the per-operator App helper/container wrappers for `gh`/git writes. Agents never merge pull
  requests; merge attempts are denied. Protected-branch pushes, `--admin`, force pushes, and
  bypass attempts stay refused or handed to the operator.
  Remove or disable personal `gh`/SSH/git/OpenBao admin paths from harness reach per the lockdown
  standard.

## Third-party RSS feeds

Fetch a quirky external feed once on the host, sanitize private tokens/auth query strings/personal
data, and save it as a local fixture in the worktree with an offline regression test. For rare
live endpoint debugging, the operator may approve
`org-sandbox up --allow-domain <host>` for one session: exact FQDN only, no wildcards or IPs,
never persisted. See `sandbox/README.md` for the full workflow.
