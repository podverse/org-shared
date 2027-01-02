---
name: org-agent-sandbox
description: Use when running coding agents or local dev checks in Podverse org repos, wiring devcontainer/sandbox targets, applying the minimum-permissions standard, choosing a mobile test lane, debugging RSS feeds, or locking down local harnesses.
---

# Org agent sandbox

All interactive coding agents in Podverse org next-gen repositories run inside the hardened
`org-sandbox` OCI container by default. Do not run coding agents directly on the host. Full
standard: [docs/AGENT-SANDBOX.md](../../docs/AGENT-SANDBOX.md). Implementation and flags:
[sandbox/README.md](../../sandbox/README.md).

## Non-negotiables

1. **Containers only for agents.** Start work with
   `./sandbox/bin/org-sandbox up --repo <repo> --worktree <worktree-under-worktrees/>` from an
   `org-shared` checkout, and run agent commands through
   `./sandbox/bin/org-sandbox exec --worktree <path> -- <command>`. Stop with `down` when done.
2. **OpenCode CLI is the canonical harness.** Run OpenCode CLI inside the container; do not
   install or launch host-native agent GUI apps. Optional browser or app UI attaches only through
   the containerized CLI server (`opencode serve` + `opencode pair`), never with host credentials.
   Manage sessions with `opencode session list` and resume with `opencode --session <id>` or
   `opencode mini --session <id>`; `abcagentmanager` reports IDs and resume commands instead of
   desktop-tab deep links. **Herdr** is the recommended host-side terminal multiplexer for
   managing parallel sessions, but stays optional and strictly host-only (never mount Herdr's
   socket into `org-sandbox` or let agents drive Herdr).
3. **No host filesystem mounts.** Only the worktree (and narrow linked-worktree git metadata) is
   mounted. Never mount `~`, `~/.config/*`, `~/.ssh`, `~/.gitconfig`, cloud admin paths, or
   `/var/run/docker.sock`. Host override files under `~/.config/<repo>/local-env-overrides/` are
   materialized as real `.env` files into the worktree; secrets stay out.
4. **Minimum permissions everywhere.** Prefer the least privilege that works across the main
   container, helper containers/processes, and host-side implementation choices; never add
   permissions, mounts, capabilities, or network access without a concrete need. Never run the
   main long-lived agent/sandbox container as root or use root `docker exec` inside it; it stays
   non-root (`agent`) with dropped capabilities, `no-new-privileges`, and a read-only rootfs. If a
   narrowly scoped helper truly needs elevated privileges to initialize a resource, isolate it to
   an ephemeral minimal helper with only the required target resources: no worktree or host home
   mounts, no Docker socket, no network unless required, read-only rootfs, `--cap-drop=ALL` plus
   only the specific capabilities it needs, and `no-new-privileges:true`. The main long-lived agent
   container stays non-root with dropped capabilities. Avoid over-engineering when no real security
   risk exists, but never silently broaden the sandbox. Full standard:
   [docs/AGENT-SANDBOX.md](../../docs/AGENT-SANDBOX.md#minimum-permissions-standard).
5. **Per-operator GitHub App only.** Host `org-sandbox` reads
   `secret/infra/github/agents/<handle>` from OpenBao and injects only a 1-hour `ghs_` token into
   the container's RAM-only `/run/secrets/gh-token`. Never use a human `gh` login, SSH key, git
   credential helper, Keychain, or OpenBao admin/operator token for agent work. Host
   OpenBao/token helpers (`bao login`, `github-app-command.py`, `github-app-token.py`,
   `org-sandbox refresh-token`, and `orgpull`) are human-only; agents never run them on the host.
   Routine helper calls, sandbox token minting, `--with-dev-secrets`, and `orgpull` use the daily
   `workstation-<handle>` login; OpenBao administration, `configure.sh`/policy changes, secret
   rotation/metadata, snapshots, break-glass, and admin-only deploy helpers keep `operator` (or a
   per-person admin user with `openbao-operator`) and are labelled admin/break-glass. Inside the
   container `/run/secrets/gh-token` is readable by the sandbox `agent` user by design; never
   print or copy it. `podverse-alpha-deploy` and its bypass stay host/CI-only and outside coding
   containers. Coding containers never receive deploy credentials, kubeconfig, or admin/operator
   OpenBao tokens; alpha deploys run only through the operator-only host script documented in
   [docs/ALPHA-DEPLOY.md](/docs/ALPHA-DEPLOY.md), and agents are hard-denied from invoking it.
6. **Backing services use slot DNS names.** Containers join the repo's shared backing network
   (`podverse_local_network` or `metaboost_local_network`) on the worktree's managed slot. Use
   container-side service hostnames (`podverse_local_db`, `podverse_local_keyvaldb`,
   `podverse_local_mq`, `podverse_local_directory_filter`, `podverse_e2e_mailpit`; or
   `metaboost_local_postgres`, `metaboost_local_valkey`, `metaboost_e2e_mailpit`) and the
   slot-isolated env from `org-shared/worktree-env`. Never start duplicate per-worktree backing
   containers.
7. **Egress allowlist by default.** Outbound traffic goes through the per-session proxy. Never
   expand the allowlist with wildcards. Use the RSS fixture workflow for third-party feeds, or an
   explicit operator-approved `--allow-domain <host>` session flag with no persistence. Keep
   OpenCode `websearch` and other `webfetch` URLs human-gated (`ask`); the shared config only
   pre-approves scoped public Podverse GitHub API `webfetch` URLs. Pin one approved search provider
   when search is needed, and follow `web-docs-allowlist` for external docs: use existing knowledge
   first, then ask the operator which docs would help and whether to allowlist their exact URLs or
   domains instead of broadly searching the web.
7. **Local-first, explicit cloud burst.** `--target auto` (default) uses local slots/RAM first;
   cloud burst only with `SANDBOX_CLOUD_BURST=1` in `workstation.env` or explicit `--target cloud`.
   Cloud workspaces use the same OCI image, Tailscale `tag:agent-sandbox` restricted to OpenBao
   `dev-sandbox` (`:443`) and the Tailscale-only Coder OSS control plane `https://coder.podcastdj.com`
   (`tag:coder:443`), RAM-only 1-hour
   App token injection, 20-minute idle auto-stop, 7-day/merged-PR
   teardown, and AWS Budgets alerts. Follow `sandbox/cloud/coder-aws/README.md` for the operator
   rollout; live cloud rollout is an operator step, not an agent step.
8. **Final local harness lockdown.** Follow the inventory, force-through-sandbox,
   host-credential removal, human-only break-glass, and live-verification gate in
   [docs/AGENT-SANDBOX.md](../../docs/AGENT-SANDBOX.md#local-coding-harness-lockdown). Do not
   report a harness or the plan set complete on documentation alone.
9. **Container test flows.** Run narrow API integration and headless web/management-web
   Playwright E2E yourself inside `org-sandbox`, using the repo make targets, whenever the
   container test stack supports it; do not defer to the operator by default. The image includes
   Playwright Chromium pinned to the repo lockfile at `/opt/ms-playwright`
   (`PLAYWRIGHT_BROWSERS_PATH`) with no host Playwright or Docker socket. Hand off only genuinely
   operator-only steps (host hardware/devices/Maestro, BrowserStack/cloud, secrets/credentials, or
   an environment gap outside the agent's control) and report the exact missing capability instead
   of claiming operator-only. If the sandbox lacks support for a narrow check, treat it as a
   setup gap to fix/report, not an automatic operator handoff.
10. **Local host concurrency and cloud burst.** `SANDBOX_MAX_LOCAL_SANDBOXES` caps local
   sandboxes host-wide (default 8, all repos, excluding overseer); `SANDBOX_MIN_FREE_RAM_GB`
   (default 4 GB) gates new starts. If rejected, stop an idle sandbox or ask the operator; never
   bypass/raise. Heavy work (Chromium/Playwright E2E, full builds/lint/type-check, dev stacks, API
   integration) uses a machine-wide semaphore (default 2,
   `SANDBOX_MAX_HEAVY_JOBS`/`WORKTREE_MAX_CONCURRENT_E2E`): wrap with
   `worktree-slot exec-heavy -- <cmd...>` or `org-sandbox exec --heavy` (not both); prefer narrow
   checks. Clean up finished sandboxes, start small, watch host resources, and stop idle ones
   under pressure. Cloud burst stays off: never start AWS/Coder resources. Policy:
   [docs/AGENT-SANDBOX.md](../../docs/AGENT-SANDBOX.md#local-concurrency-and-host-stability).
11. **Bot host stays human-only.** Hermes bots run on the dedicated bot host (Air), not on the
   operator workstation. Coding agents never SSH to the bot host or hold its credentials. Interact
   with Hermes through Matrix/Element, change bot files through reviewed PRs, and hand maintenance
   steps to the operator as copy-pasteable commands or narrow reviewed scripts. The operator uses
   break-glass/operator SSH for host maintenance. Always-on bots run one hardened container per
   Hermes profile/role with no host home, SSH, config, Keychain, or Docker socket mounts; a per-bot
   data volume, `--internal` network, and egress allowlist proxy; memory/CPU limits and a
   `launchd`/Compose restart wrapper; and model containers separated from deterministic publisher
   credentials. Follow `hermes-one-job` and `org-pr-bots`.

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

## Verification

- Unit checks: `./sandbox/tests/run-unit-tests.sh`.
- Cloud template validation: `./sandbox/cloud/coder-aws/validate.sh`.
- Smoke: `./sandbox/tests/smoke-test.sh`.
- Integration: `./sandbox/tests/integration-test.sh` (live token check:
  `ORG_SANDBOX_LIVE_VERIFY=1 ./sandbox/tests/integration-test.sh`).
- Confirm inside the container that lint, type-check, targeted unit tests, supported API
  integration, and headless Playwright E2E pass without host Playwright or a Docker socket, host
  `~/.config/<repo>`, `~/.ssh`, and personal `gh` config are unreachable, feature-branch push via
  the App token works, and protected-branch pushes are rejected.
