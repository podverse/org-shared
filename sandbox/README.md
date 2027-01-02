# Org-Wide Containerized Agent Sandbox

Reusable hardened Linux OCI sandbox image and lightweight local egress allowlist proxy for running
CLI coding agents (OpenCode CLI primary; Cursor CLI and `.devcontainer/devcontainer.json` optional
fallback) across Podverse organization repositories without exposing the host filesystem or
unrestricted outbound internet access.

## Layout

| Path | Purpose |
| ---- | ------- |
| `sandbox/image/` | Hardened non-root OCI image (`Dockerfile`, `VERSION`, `entrypoint.sh`, `build.sh`) |
| `sandbox/egress-proxy/` | Lightweight Alpine/Squid allowlist-only forward proxy (`Dockerfile`, `allowlist.base.txt`, `validate-domain.sh`, `egress-proxy.sh`) |
| `sandbox/ingress-proxy/` | Minimal Alpine/`socat` localhost-only TCP ingress relay for OpenCode GUI sessions (`Dockerfile`, `entrypoint.sh`, `ingress-proxy.sh`) |
| `sandbox/bin/org-sandbox` | Host launcher CLI entrypoint (`sandbox/bin/org-sandbox.mjs`) |
| `sandbox/src/` | Host launcher modules for profiles, env materialization, secrets/tokens, container planning, serve/pairing readiness, Docker, state, local-first capacity routing, and idle guardrails |
| `sandbox/adapters/` | Provider-agnostic adapter contract and `local-docker` / `coder` implementations (`provision`, `exec`, `status`, `stop`, `destroy`) |
| `sandbox/cloud/coder-aws/` | Coder OSS + AWS EC2 Spot OpenTofu/Terraform reference template, ephemeral Compose backing stack, Tailscale/OpenBao wiring, and budget bootstrap |
| `sandbox/cloud/generate-local-env.mjs` | Cloud boot script that generates local-dev `.env` files from repo templates |
| `sandbox/desktop-plugins/` | OpenCode Desktop GUI plugins hosted by org-shared |
| `sandbox/link-global-desktop-plugins.sh` | Links the desktop GUI plugins into the host OpenCode config directory |
| `.devcontainer/devcontainer.json` | Optional Dev Container template sharing the same OCI image |
| `sandbox/tests/smoke-test.sh` | Automated Docker smoke test covering Plan 01 security and proxy invariants plus headless Playwright Chromium |
| `sandbox/tests/*.test.mjs`, `test_*.py` | Unit tests for image Playwright pinning, env materialization, container planning, ingress/serve readiness, secrets, and token wrapper |
| `sandbox/tests/integration-test.sh` | Docker integration test for host isolation, backing-service reachability, and token injection |
| `sandbox/tests/gui-ingress-integration-test.sh` | Docker integration test for per-session GUI ingress proxy, host pairing, multi-session isolation, and port collisions |

## Hardened Container Defaults

Every sandbox container runs with these defaults (enforced by the host launcher in Plan 02 and
`.devcontainer/devcontainer.json`):

- **Non-root user:** `agent` (UID/GID configurable via `AGENT_UID` / `AGENT_GID` build args).
- **Dropped privileges:** `--cap-drop=ALL` and `--security-opt=no-new-privileges:true`.
- **Minimum permissions everywhere:** Prefer the least privilege that works for the main container,
  helper containers/processes, and host-side implementation choices; never add permissions, mounts,
  capabilities, or network access without a concrete need. Never run the main long-lived `agent`
  container as root or use root `docker exec` inside it; it stays non-root with dropped
  capabilities. If a narrowly scoped helper truly needs elevated privileges to initialize a
  resource, isolate it to an ephemeral minimal helper with only the required target resources: no
  worktree or host home mounts, no Docker socket, no network unless required, read-only rootfs,
  `--cap-drop=ALL` plus only the specific capabilities it needs, and
  `--security-opt=no-new-privileges:true`. The main long-lived container stays non-root with dropped
  capabilities. Avoid over-engineering when no real security risk exists, but never silently broaden
  the sandbox. Full standard:
  [docs/AGENT-SANDBOX.md](../docs/AGENT-SANDBOX.md#minimum-permissions-standard).
- **Read-only root filesystem:** `--read-only` with writable `tmpfs` mounts for `/tmp`,
  `/run/secrets` (`0700`, RAM-only), and agent cache/config directories under `/home/agent/`
  (including `/home/agent/.agents` for global ABC skill links). The npm cache tmpfs is sized at
  `4g` so full monorepo root plus standalone mobile installs do not run out of cache space.
- **No sensitive host mounts:** Never mount `/var/run/docker.sock`, `~`, `~/.ssh`, `~/.aws`,
  `~/.kube`, or `~/.config/*`. The only org-shared mount is the narrow, read-only
  `llm/skills` directory at `/run/org-shared/llm/skills` for global `abc*` workflow skills.
- **Toolchain parity:** Node 26, `git`, `gh`, Python 3, `ripgrep`, `jq`, `make`, `openssl`,
  `sqlite3`, `postgresql-client`, Playwright Chromium runtime dependencies and a pinned Playwright
  browser install, and OpenCode v2 (`@opencode/cli`) as `opencode`.
  Optional Cursor CLI installation is available via `--build-arg INSTALL_CURSOR_CLI=true` and
  `--build-arg CURSOR_CLI_INSTALL_CMD="..."`.

## Local concurrency and cloud burst status

Local Docker is the only enabled sandbox target. Parallel sandboxes and heavy checks share the host
Docker VM and macOS memory, CPU, and disk; follow
[docs/AGENT-SANDBOX.md](../docs/AGENT-SANDBOX.md#local-concurrency-and-host-stability) for
batching, cleanup, and host-pressure rules.

A hard host-wide cap limits concurrently running local sandbox containers across all repos,
excluding the overseer. `SANDBOX_MAX_LOCAL_SANDBOXES` defaults to `8` and is read from
`~/.config/podverse-org/workstation.env` or the process environment; invalid values fall back to
`8` so the cap is never disabled. `org-sandbox up`/`spawn` and broker `POST /sandboxes/spawn`
reject new starts at the cap with the current count, cap, and cleanup/raise guidance; restarting or
reusing an already-counted container and starting the operator/overseer sandbox stay allowed.
Broker `GET /sandboxes` exposes `capacity.localSandboxes` (`maxCount`, `usedCount`,
`availableCount`, `freeRamGb`, `minFreeRamGb`) alongside the existing per-repo `capacity.repos` and
`capacity.guiPortRange` fields; `freeRamGb` is `null` when host memory cannot be read safely. Agents
must not bypass the cap or raise the setting; stop idle sandboxes or hand that decision to the
operator.

Before starting a new local container, `org-sandbox` checks host free memory against
`SANDBOX_MIN_FREE_RAM_GB` (default `4` GB, env or `workstation.env`; invalid values fall back to
`4`). On macOS/Linux it reads available host memory and rejects a new start with free/min RAM and
cleanup guidance when below the floor. Reusing an already-running container and the operator
overseer stay allowed.

Heavy container commands (Playwright/Chromium E2E, full build/type-check/lint, dev stacks, API
integration) share a machine-wide semaphore with default limit `2`, configured by
`SANDBOX_MAX_HEAVY_JOBS` or the `WORKTREE_MAX_CONCURRENT_E2E` alias in `workstation.env`/env, with
dead-PID lock reclamation. Use `worktree-slot exec-heavy -- <command...>` on the host or
`org-sandbox exec --heavy --worktree <path> -- <command...>` for a container command (use one, not
both); `worktree-slot exec-e2e` shares the same budget. Lightweight sandboxes remain unthrottled.

Cloud burst (Plan 04: Coder OSS + AWS EC2 Spot) is not enabled for agents yet: the
`podverse/k.podcastdj.com` control plane is deployed, but operator prerequisites, template
creation, AWS bootstrap, and live smoke remain. The Plan 04 local-first guardrails
(`SANDBOX_CLOUD_BURST` default off, `SANDBOX_MAX_CLOUD_WORKSPACES`, and idle stop/destroy
timeouts) take effect only after the operator completes rollout and live verification; never start
AWS/Coder workspaces or assume burst capacity.

## OpenCode GUI + Server Standard

OpenCode v2 (`@opencode/cli`) runs as `opencode` inside each sandbox container. Connect the
OpenCode GUI as a thin client to containerized servers bound strictly to `127.0.0.1:<port>` via
`org-sandbox up --serve-port <port>` and `org-sandbox serve --worktree <path>`. See
[docs/OPENCODE-GUI-SANDBOX-GUIDE.md](../docs/OPENCODE-GUI-SANDBOX-GUIDE.md) for the full
walkthrough.

Bundled TUI plugins live in `sandbox/image/plugins/` and are copied to
`/usr/local/share/org-sandbox/opencode/plugins` in the image. At container start, `entrypoint.sh`
links them into the writable `~/.config/opencode/plugins` directory (the config directory is a
tmpfs mount). `org-archive-tab-close` closes a session's CLI TUI tab when `session.archived`
fires, including after `@abcarchive`.

The launcher mounts only the org-shared checkout's `llm/skills` directory read-only at
`/run/org-shared/llm/skills`. At container start, `entrypoint.sh` links every `abc*` directory
that contains `SKILL.md` from that mount into `/home/agent/.agents/skills` (a tmpfs), matching
`llm/link-global-abc-skills.sh`. Non-`abc` skills are not linked globally, explicit-only
`metadata.opencode/autoinvoke: false` / `disable-model-invocation: true` stays in each skill, and
a repository-local `.agents/skills/<name>` wins over the global link with the same ID. This gives
non-consumer repositories such as `k.podcastdj.com` `@abcarchive` and the other ABC workflow
skills without adding org-shared as a submodule. A new `abc*` skill in the mounted checkout needs
a container restart/recreate to create its link; existing links read updated skill files through
the read-only mount without an image rebuild. Because this wiring is in `entrypoint.sh`, adopting
it on an existing host requires rebuilding/republishing the sandbox image and recreating existing
sandboxes (`org-sandbox down` then `org-sandbox up`).

OpenCode Desktop GUI plugins live in `sandbox/desktop-plugins/`. Run
`./sandbox/link-global-desktop-plugins.sh` from the org-shared checkout whenever a desktop plugin
is added to link them into `~/.config/opencode/plugins`, then enable them under **Settings >
Extensions > Plugins**. `org-pair-link` uses the `network` and `servers` capabilities to redeem
local pairing links (`http://127.0.0.1:<port>/auth/connect/<code>`), register the sandbox as an
ephemeral server, and open its session as a native top-level OpenCode Desktop tab. When the last
tab for that server closes, the server entry is removed and the session is archived
(non-destructive; available under Show archived sessions). `org-archive-tab-close` listens for
`session.archived` across all connected servers and closes the archived session's Desktop tab,
including after `@abcarchive`; Desktop tabs are client-side, so this host GUI plugin is needed in
addition to the container TUI plugin.

## Building Locally

Build all three images from the `org-shared` repository root:

```bash
./sandbox/image/build.sh
./sandbox/egress-proxy/egress-proxy.sh build
./sandbox/ingress-proxy/ingress-proxy.sh build
```

The hardened image and egress proxy are also published to GHCR by CI when their image inputs
change on `main`: `.github/workflows/publish-sandbox-image.yml` watches `sandbox/image/**` plus
`llm/build-global-core-rules.sh` and the five core rule files it assembles, and
`.github/workflows/publish-sandbox-egress-proxy.yml` watches the files copied into the proxy image.
Each workflow builds `linux/amd64` and `linux/arm64` and pushes immutable
`<VERSION>-<short-sha>` / `sha-<short-sha>` tags plus `:latest`. The `org-sandbox` and
`org-sandbox-egress-proxy` GHCR packages must stay public for credential-free cloud pulls. Use
`workflow_dispatch` only for an intentional republish; normal updates do not need a manual
`docker push`. The local build commands remain for development and smoke tests.

You do not need to rebuild `org-sandbox:local` or `org-sandbox-egress-proxy:local` just to adopt
the GUI ingress proxy; only `org-sandbox-ingress-proxy:local` is new. Existing sandbox sessions
do not need to be recreated just for ingress — running `org-sandbox serve --worktree <path> --port <port>`
automatically creates the per-session ingress proxy and starts an authenticated `opencode serve`
instance — though recreating with `org-sandbox down` + `org-sandbox up` removes any unused legacy
`-p` port-binding metadata from the agent container.

The image build defaults `PLAYWRIGHT_VERSION` to `1.66.1`, matched to the current
Podverse/MetaBoost `@playwright/test` lockfile resolution. Override it for a dependency bump with
`PLAYWRIGHT_VERSION=<version> ./sandbox/image/build.sh`, then rebuild the host image and rerun
`./sandbox/tests/smoke-test.sh`; the smoke test checks the pinned CLI version and launches
Chromium headless. Existing running sandboxes keep the old image until recreated.

When `entrypoint.sh` changes (including the global ABC skills links), rebuild the local image
with `./sandbox/image/build.sh` and recreate existing sandboxes with `org-sandbox down --worktree`
then `org-sandbox up`. On `main`, `.github/workflows/publish-sandbox-image.yml` publishes the new
image automatically; use `workflow_dispatch` only for an intentional republish, then update the
host image tag/pull and recreate sessions.

## Headless Playwright and container test flows

The image installs the pinned `playwright` CLI and Chromium at `/opt/ms-playwright`
(`PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright`), outside `/home/agent/.cache` so read-only rootfs
tmpfs mounts do not hide the browser. The launcher injects the same path into each container.

Run repo lint, type-check, builds, unit tests, API integration tests, and headless
web/management-web Playwright E2E inside the container with the repo's make targets, for example:

```bash
./sandbox/bin/org-sandbox exec --worktree ../worktrees/podverse_feat_example -- make test_deps
./sandbox/bin/org-sandbox exec --worktree ../worktrees/podverse_feat_example -- npm run test:e2e:api
./sandbox/bin/org-sandbox exec --worktree ../worktrees/podverse_feat_example -- make e2e_test_web_report_spec SPEC=apps/web/e2e/smoke.spec.ts
```

Agents run narrow API integration and web/management-web E2E themselves inside `org-sandbox`
whenever the container test stack supports it, using the repo make targets; do not defer to the
operator by default. Tests must not depend on host Playwright or `/var/run/docker.sock` (which is
never mounted). If a consumer make target or test service cannot run in the container, report the
exact missing capability as a setup gap to fix, not an operator-only handoff. Genuine operator-only
checks are host devices/Maestro, BrowserStack/cloud, secrets/credentials, or an environment gap
outside the container.

## Host Launcher (`org-sandbox`)

Run the launcher from the `org-shared` checkout (Node 26 via the repo flake):

```bash
./sandbox/bin/org-sandbox broker --port 48210
./sandbox/bin/org-sandbox up --repo podverse --worktree ../worktrees/podverse_feat_example --serve-port 4097
./sandbox/bin/org-sandbox up --repo podverse --worktree ../worktrees/podverse_feat_example --purpose "verify build"
./sandbox/bin/org-sandbox up --repo podverse --worktree ../worktrees/podverse_feat_example --keep --purpose "long-lived review"
./sandbox/bin/org-sandbox serve --worktree ../worktrees/podverse_feat_example --port 4097
./sandbox/bin/org-sandbox spawn --repo podverse --branch feat/example --serve-port 4097
./sandbox/bin/org-sandbox exec --worktree ../worktrees/podverse_feat_example -- npm run lint
./sandbox/bin/org-sandbox refresh-env --worktree ../worktrees/podverse_feat_example
./sandbox/bin/org-sandbox refresh-token --worktree ../worktrees/podverse_feat_example
./sandbox/bin/org-sandbox export-opencode-auth --worktree /path/to/org-shared
./sandbox/bin/org-sandbox down --worktree ../worktrees/podverse_feat_example
./sandbox/bin/org-sandbox status

# Human dev flow: container-owned Linux node_modules + slot loopback ports + dev/watch stack
./sandbox/bin/org-sandbox deps --worktree ../worktrees/podverse_feat_example
./sandbox/bin/org-sandbox dev up --repo podverse --worktree ../worktrees/podverse_feat_example --profile all --detach
./sandbox/bin/org-sandbox dev ports --worktree ../worktrees/podverse_feat_example
./sandbox/bin/org-sandbox dev logs --worktree ../worktrees/podverse_feat_example
./sandbox/bin/org-sandbox dev status --worktree ../worktrees/podverse_feat_example
./sandbox/bin/org-sandbox dev down --worktree ../worktrees/podverse_feat_example
```

`up` accepts `--target auto|local|cloud` (default `auto` = local-first), repeatable
`--allow-domain <host>` (validated by the Plan 01 domain validator and applied only to that
session's ephemeral proxy container), and `--with-dev-secrets` (host-side OpenBao dev-tier secret
injection). `status` reports each session's container/cloud workspace status, repo, slot, mode
(`local`/`cloud`), adapter, token expiry/refresh error, and worktree.

`spawn` syncs submodules after creating the worktree under `worktrees/` so consumer `org-shared` checkouts
match the branch's recorded commit. `broker` reuses a valid existing token file across restarts so
a running overseer sandbox stays connected.
`export-opencode-auth` exports `opencode auth export opencode` from a running authenticated
sandbox to `~/.config/podverse-org/sandbox/opencode-auth.json` (`0600`). `up` and `serve` import
that host file into the sandbox's slot-specific OpenCode data volume and remove the
temporary copy from `/run/secrets`, so every repo sandbox gets the OpenCode Go provider credential.
`refresh-token` mints a fresh 1-hour GitHub App token using the host AppRole Keychain credentials
when configured (or the current host `bao` token store otherwise) and writes it into
`/run/secrets/gh-token` inside the running container without restarting it.
The detached host refresher drops inherited `BAO_TOKEN`/`VAULT_TOKEN`/`OPENBAO_TOKEN` env so each
refresh uses the macOS Keychain AppRole or reads the host's current OpenBao token store; after a
new `bao login`, the retry loop recovers automatically or `refresh-token` forces it immediately.
It runs only on the host and takes no agent turn time. `status --json` and broker `GET /sandboxes`
include `githubTokenExpiresAt`, `githubTokenRefreshedAt`, `lastRefreshError`, and
`lastRefreshErrorAt`; the refresher stores a sanitized, truncated error on failure and clears it
on the next successful refresh.
Broker `GET /sandboxes` and `GET /sandboxes/<id>/summary` include runtime summary fields `status`,
`busy`, `activeCount`, `sessionCount`, `latestSession`, `archivedCount`, and
`latestArchivedSession`. The summary reads non-archived sessions from
`/api/session?archived=false` and archived sessions from `/api/session?archived=true`; an
archived-endpoint failure degrades to `archivedCount: 0` and `latestArchivedSession: null` without
making the summary unreachable. `latestArchivedSession` includes `id`, `title`, `updatedAt`,
`archivedAt` when available, and (for `/sandboxes/<id>/summary`) sanitized `lastUserText` and
`lastAssistantText` tails. A sandbox with no non-archived sessions (`sessionCount: 0`) is
inactive for stale-sandbox cleanup even when it has no archive, summary, or serve port;
archived-only sandboxes report their archived fields as informational evidence.
OpenCode session data (`/home/agent/.local/share/opencode`) is backed by a per-slot Docker named
volume so sessions survive `org-sandbox down`/`up` and image rebuilds without concurrent sandboxes
sharing one SQLite database. Slot 0 keeps `org-sandbox-opencode-data-<repo>` for compatibility;
slots 1 and above use `org-sandbox-opencode-data-<repo>-s<slot>`.

`up` also accepts repeatable `--allow-domain <host>` (validated by the Plan 01 domain validator and
applied only to that session's ephemeral proxy container), `--with-dev-secrets` (host-side
OpenBao dev-tier secret injection), `--purpose <text>` (optional intent note stored in host state,
sanitized and truncated to 200 characters), and `--keep` (mark a long-lived ad-hoc sandbox as
manual cleanup). `status` reports each session's container status, repo, slot, mode
(`local`/`cloud`), token expiry/refresh error, and worktree. Starting a non-overseer local sandbox
above `SANDBOX_MAX_LOCAL_SANDBOXES` (default `8`, also in
`~/.config/podverse-org/workstation.env`) or below `SANDBOX_MIN_FREE_RAM_GB` (default `4` GB) fails
with the current count/cap or free/min RAM and `org-sandbox down` or setting guidance.

### Sandbox lifecycle metadata and cleanup log

Each session record in the private host state directory (`~/.config/podverse-org/sandbox`, or
`ORG_SANDBOX_STATE_DIR`) persists `origin`, `purpose`, `cleanupPolicy`, `lastActivityAt`,
`createdAt`, and `updatedAt`. Defaults:

| How it started                    | `origin`   | `cleanupPolicy` |
| --------------------------------- | ---------- | --------------- |
| broker `spawn`                    | `spawn`    | `session`       |
| plain `up` (no ports/dev volumes) | `up`       | `ephemeral`     |
| `up --keep`                       | `up`       | `manual`        |
| `up --serve-port` (not spawn)     | `serve`    | `session`       |
| `dev up` / `devVolumes`           | `dev`      | `manual`        |
| broker overseer (`--broker-port`) | `overseer` | `never`         |

`lastActivityAt` is refreshed by `up`, `exec`, `serve`, `dev up`, `dev down`, `deps`,
`refresh-env`, and `refresh-token` (background token refreshes keep the previous activity time).
Lifecycle events (`created`, `stopped`, `cleaned`, and cleanup refusals) are appended as sanitized
JSONL to `<state-dir>/lifecycle.log` (`0600`) with timestamp, id, repo, branch, slot,
worktreePath, origin, purpose, and cleanupPolicy; secret/env values are never logged. Broker
`GET /sandboxes` and `GET /sandboxes/<id>/summary` expose `origin`, `purpose`, `cleanupPolicy`,
`createdAt`, `lastActivityAt`, `updatedAt`, and `devRunning`; legacy states missing these fields
derive `origin` as `overseer` for `brokerPort`, `dev` when dev state exists, `serve` for
`servePort`, otherwise `up`, with `cleanupPolicy` matching (`never`/`manual`/`session`/
`ephemeral`), `lastActivityAt` falling back to `updatedAt`/`createdAt`, and `devRunning` from
`state.dev.running`.

For stale cleanup, a non-overseer sandbox is active/kept while it has any non-archived OpenCode
session (`sessionCount > 0`), any in-flight work (`busy: true` or `activeCount > 0`), or
explicit protection (`origin: 'dev'`, `cleanupPolicy: 'manual'`, or `cleanupPolicy: 'never'`).
A non-overseer sandbox with `status: 'running'`, `busy: false`, `activeCount: 0`,
`sessionCount: 0`, and no protection (`origin` not `dev`, `cleanupPolicy` not `manual` or
`never`) is inactive and safe to auto `/down` then `/cleanup` regardless of `archivedCount`,
session summary, or `servePort`; no archived-session evidence is required, and ad-hoc `up`
sandboxes with no OpenCode server/session are cleaned once inactive.
`origin: 'dev'`/`cleanupPolicy: 'manual'` (including `purpose`-annotated manual sandboxes) stay
kept, and `cleanupPolicy: 'never'` is never auto-cleaned. Plain `up` defaults to ephemeral
cleanup metadata while `dev up` is persistent manual; use `--keep` for long-lived ad-hoc
sandboxes and `--purpose` to record intent.

`down` stops the container and proxies and removes the session from `status` and broker scans, but
retains minimal stopped-sandbox metadata (preserving `origin`, `purpose`, and `cleanupPolicy`) and
the `worktree-env` slot registry entry so `POST /sandboxes/<id>/cleanup` can still reclaim the
worktree after `/down`. Broker `GET /sandboxes` also returns `stoppedWorktrees`: linked worktrees
with `slot > 0` that still hold a `worktree-env` slot or stopped-session metadata, excluding
worktrees whose container is currently running or that are already listed in `sandboxes`. Each
entry contains `id` (derived with `makeSessionId`, so `POST /sandboxes/<id>/cleanup` accepts it
directly), `repo`, `slot`, `branch` (from stopped metadata, otherwise empty), `worktreePath`,
`stoppedAt` (or `null`), `origin` (from stopped metadata, otherwise `unknown`), `purpose`, and
`cleanupPolicy` (from stopped metadata, otherwise `ephemeral`), so managers can proactively reclaim
stopped linked worktrees while respecting `manual`/`never` protections. Cleanup only removes a
linked worktree when its container is stopped, `git status --porcelain` is clean, and `HEAD` is
merged into `origin/<trunk>` or has zero unpushed commits (reachable from a remote-tracking ref
under `refs/remotes/origin/*`); otherwise it returns `409` and leaves the worktree in place. A
broken or missing `.git` gitfile also returns `409` with an exact host repair command instead of
an unhandled `500`. A stopped slot entry whose worktree directory no longer exists is pruned from
the slot registry instead of leaving a dead slot behind. It never removes the primary checkout or
the overseer worktree. When a repo's worktree slots are full, `POST /sandboxes/spawn` scans the
`worktree-env` slot registry and stopped-session metadata and auto-reclaims stopped, clean,
merged-or-zero-unpushed linked worktrees before spawning.

Every `up` enforces the single-worktree boundary:

- Only the canonical `--worktree` directory is mounted at `/workspace` (read-write).
- Linked worktrees additionally mount only their `.git` common dir at `/run/git/common` and
  worktree gitdir at `/run/git/common/worktrees/<name>` (matching Git's relative `commondir`
  layout), with `GIT_DIR`, `GIT_COMMON_DIR`, and `GIT_WORK_TREE` set inside the container. For
  repositories with submodules, the same worktree and common git dir are also aliased at their
  host layout paths (`/<repo>/.git` and `/<worktree>`) so relative submodule `.git` files resolve
  without exposing any other host path.
- Host shared git config files (`config` and any per-worktree `config.worktree`) and existing
  per-submodule admin config files (`modules/<name>/config` and `config.worktree`, including
  linked-worktree and shared common-dir paths) are mounted read-only, while container startup
  builds an ephemeral writable git common-dir overlay under `/tmp/org-sandbox-git/common` with
  symlinks for objects/refs/worktrees and a local copy of `config`. Container-side
  `git config --local` writes (for example `core.hooksPath` during `npm prepare`) succeed
  without mutating host git config.
- Submodule `.git` gitfiles inside the worktree and their linked-worktree alias paths are also
  mounted read-only so container-side git cannot rewrite host gitdir pointers with
  `/run/git/common/...` paths or leak `core.worktree = /workspace` into host submodule config.
- `~`, `~/.config/*`, `~/.ssh`, `~/.aws`, `~/.kube`, `~/.gitconfig`, and `/var/run/docker.sock` are
  never mounted.
- Host `git config user.name` and `user.email` are passed as `GIT_AUTHOR_*` and `GIT_COMMITTER_*`
  environment variables without mounting host git config.

## Local-First Routing, Cloud Burst & Adapters

`org-sandbox` always prefers the local `$0/mo` Docker lane when capacity is available and bursts
only when local capacity is exhausted (or when explicitly requested). Configuration lives in
`~/.config/podverse-org/workstation.env` (with process env overrides):

| Setting | Default | Purpose |
| ------- | ------- | ------- |
| `SANDBOX_CLOUD_BURST` | `0` (off) | Set to `1` to allow `--target auto` to route to cloud when local capacity is full |
| `SANDBOX_MIN_FREE_RAM_GB` | `4` | Auto-mode RAM headroom threshold; set `0` to disable the RAM check |
| `SANDBOX_MAX_CLOUD_WORKSPACES` | `3` | Hard cap on concurrent cloud workspaces |
| `SANDBOX_CLOUD_ADAPTER` | `coder` | Cloud adapter name from `sandbox/adapters/` |
| `SANDBOX_IDLE_TIMEOUT_MINUTES` | `20` | Cloud idle auto-stop threshold |
| `SANDBOX_IDLE_TEARDOWN_DAYS` | `7` | Cloud idle/instance destroy threshold |
| `SANDBOX_CODER_TEMPLATE` | `agent-sandbox-aws-spot` | Coder template name |

Routing behavior:

- `--target auto` (default): uses `local-docker` when this worktree already owns a local slot, or
  when the repo has a free worktree slot and free RAM meets `SANDBOX_MIN_FREE_RAM_GB`. If local
  capacity is unavailable and `SANDBOX_CLOUD_BURST=1`, it routes to the configured cloud adapter
  (subject to `SANDBOX_MAX_CLOUD_WORKSPACES`). If cloud burst is disabled, it exits with an error
  and never silently spends cloud money.
- `--target local`: forces local execution (slot acquisition still enforces `WORKTREE_MAX_SLOTS`).
- `--target cloud`: explicitly opts into cloud execution even when local capacity exists.

The adapter contract lives in `sandbox/adapters/contract.mjs`: `provision`, `exec`, `status`,
`stop`, `destroy` (plus optional `writeFile` for RAM-only secret injection). `local-docker`
implements the Plan 02 local flow; `coder` targets self-hosted Coder OSS Community Edition
(`$0` seat fees) with `coder create/show/ssh/stop/delete`. To add another provider (Hetzner Cloud,
Fly.io Machines, GitHub Codespaces), implement the contract and register it in
`sandbox/adapters/index.mjs`; see `sandbox/cloud/coder-aws/README.md`.

Cloud provider setup, the AWS EC2 Spot Terraform/OpenTofu template, Tailscale ephemeral
`tag:agent-sandbox` key + ACL allowing only OpenBao (`:443`) and the Tailscale-only Coder OSS
control plane `https://coder.podcastdj.com` (`tag:coder:443`), budget alerts ($25/$50/$100 for a $100 budget), and
the live operator smoke test are documented in
[`sandbox/cloud/coder-aws/README.md`](cloud/coder-aws/README.md).

Cloud guardrails are mandatory in the launcher:

- A detached idle watchdog stops cloud workspaces after 20 minutes of inactivity (active
  `org-sandbox exec` processes are protected while alive) and reaps idle sessions on the next CLI
  command.
- Workspaces are destroyed after 7 days idle or when the branch PR is reported merged; `down`
  destroys immediately.
- Cloud workspaces clone the pushed branch from GitHub into the ephemeral `/workspace`; commit and
  push before bursting. Local-dev `.env` files are regenerated from repo templates on boot;
  `~/.config/*` is never copied. The same 1-hour `podverse-agent-<handle>` App token is injected
  into RAM-only `/run/secrets/gh-token`.

## Human Dev Flow (`dev`, `deps`, Slot Ports & Container `node_modules`)

`org-sandbox dev` adds the persistent human-development lifecycle while preserving
`up`/`exec`/`refresh-env`/`down`/`status`:

- `dev up --repo <podverse|metaboost> --worktree <path> [--profile <all|main|management|workers|web|storybook|mcp>] [--detach]`
  ensures the worktree container has container-owned Linux `node_modules` volumes, materializes
  host overrides, starts a loopback-only multi-port ingress relay for the worktree slot, and
  starts the repo's normal dev/watch command inside the container (`npm run dev:all:watch` for
  both repos by default; MetaBoost `--profile storybook` uses its slot-isolated Storybook port).
  Podverse `--profile web` runs test-assets and the web runtime-config sidecar, waits for
  `/runtime-config` on `WEB_SIDECAR_PORT`, and then starts web watch; the profile stops all
  three together if the sidecar or web exits.
  `--command <cmd>` overrides the repo command; `--detach` returns after starting and logs to
  `/tmp/org-sandbox-dev.log` in the container.
- `dev logs|status|ports|down --worktree <path>` tails the dev log, prints status, prints
  host-browser loopback URLs, or stops the dev process and unpublishes its ports without
  removing the container.
- `deps --worktree <path> [--repo <name>] [--refresh]` provisions or refreshes container-owned
  Linux `node_modules` inside the container only. It uses the repo's
  `scripts/dev/deps-init.sh --ci --skip-clean` when present (otherwise `npm ci`) so the committed
  Linux lockfiles are respected and no host `node_modules` tree is populated. The install clears
  `node_modules/.org-sandbox-deps-installed` first and writes that success sentinel only after the
  full install command exits 0, so a partial or failed install is never treated as current.

### Consumer repo env setup prerequisite

`dev up` materializes and rewrites host overrides into `dev/env-overrides/local`, but it does not
create a consumer repo's baseline env files from repo templates. Before the first `dev up` in a
Podverse worktree (and after a fresh worktree or env template change), run the repo's env setup
inside the container:

```bash
./sandbox/bin/org-sandbox deps --worktree ../worktrees/podverse_feat_example
./sandbox/bin/org-sandbox exec --worktree ../worktrees/podverse_feat_example -- make local_env_worktree_setup
```

This generates `infra/config/local/*.env` and app env files (`apps/web/.env.local`,
`apps/web/sidecar/.env`, `apps/api/.env`, and so on), including baseline values such as
`OTEL_SERVICE_NAME`. Without it, a dev profile can start with missing runtime or observability
env and fail instrumentation. Run `make local_db_init` inside the container too when the slot
databases need migrations (see the consumer repo's `docs/development/CONTAINER-DEV-FLOW.md`).

### Slot-isolated loopback ports

Every published port comes from the worktree's `worktree-env` slot (`REPO_PROFILES` slot `0`
legacy defaults; linked slot `N` uses `slotBasePort + N*100 + offset`). Each port keeps the exact
same number inside the container and is published only on host `127.0.0.1` through a hardened
multi-port ingress relay container (same image/hardening as the GUI ingress proxy). Podverse
includes `test-assets` (`+60`), MCP (`+20`), all API/web/management/sidecar/E2E/Vitest ports;
MetaBoost includes Storybook (`slot 0` `6006`, linked `+80`). Container dev servers bind
`0.0.0.0` inside the container; host exposure stays loopback-only. Backing services are never
published by sandbox dev flow; they stay on the shared backing network via Docker DNS names.

### Container-owned Linux `node_modules`

`dev up` and `deps` create one Docker named volume per root/workspace/mobile `node_modules` path
(including Podverse standalone `apps/mobile/node_modules`) and mount those volumes over the
worktree paths only inside the container. Before the sandbox container starts (and when reusing
an existing running dev session), a hardened one-shot helper mounts only those volumes and
idempotently chowns them to the sandbox image's agent UID:GID, repairing fresh or pre-existing
root-owned volumes without adding Docker socket access to the non-root sandbox container. Volumes
are labeled with the repo and canonical worktree path; `status` reports container ownership.
`org-sandbox down` stops the container but
keeps the volumes so a recreate reuses the Linux install; `remove-worktree.sh` removes the
worktree's node_modules volumes by default (pass `--keep-sandbox-volumes` to keep them). Empty
mount-point directories left on the host are removed on `down`; non-empty standalone mobile
dependencies on the macOS host (the native mobile exception) are left untouched. There is no
host root `node_modules` install path.

### Host-browser `.env` and `org-dev-env` bridging

Container-mode materialization rewrites backing services to Docker DNS names
(`podverse_local_db`, `podverse_local_keyvaldb`, `podverse_local_mq`,
`podverse_local_directory_filter`, `podverse_e2e_mailpit`, `metaboost_local_postgres`,
`metaboost_local_valkey`, `metaboost_e2e_mailpit`) and translates backing host ports to the
in-network port. The container environment also injects backing host/port overrides so generated
app `.env` files using `localhost` cannot override them at runtime. Browser-facing values keep
the host-reachable `http://localhost:<slot-port>` origin: API/web/management URLs, CORS
allowlists, cookie domains (`COOKIE_DOMAIN`/`API_COOKIE_DOMAIN=localhost`), OAuth/terms/asset URLs,
`RUNTIME_CONFIG_URL`, Next `NEXT_PUBLIC_*` host/port values, MCP API base URL, and test-assets
URLs. Legacy slot-0 app ports in host overrides are rewritten to the current slot port for linked
worktrees.

Every `podverse`/`metaboost` container also starts a tiny Node loopback bridge inside the
container: `http://localhost:<DEV_ENV_PORT>` (default `4300`) forwards to the shared
`org-dev-env` container (`org-dev-env:<DEV_ENV_PORT>`) over the repo's backing network. The host
browser reaches the same server at `http://127.0.0.1:<DEV_ENV_PORT>` via the published container
port. `DEV_ENV_PORT` is honored when creating, reusing, or refreshing a container; `refresh-env`,
`up`, and `dev up` start the bridge when it is missing and restart it if the configured port
changed.

## Materialized `.env` Files & Slot Wiring

The launcher acquires/reuses the worktree's managed slot through `org-shared/worktree-env` and
writes the slot registry into RAM-only `/run/secrets/worktree-env` for container-side setup
scripts. `worktree-env` treats a registered slot as stale when its worktree directory is missing or
is no longer a git checkout (missing `.git` file/dir), so leftover non-git directories do not pin
slots.

Before starting the container, `up` (and `refresh-env`) reads non-secret defaults from
`~/.config/<repo>/local-env-overrides/*.env` on the host and writes real (non-symlink) files into
the worktree's gitignored `dev/env-overrides/local/*.env`. Existing symlinks are removed and
replaced; symlinks escaping the host overrides directory or worktree are rejected. Sensitive
filenames (for example `v4-database-url`, alpha/beta/prod credential names, private keys) and
private-key/token content are skipped with a warning and never copied.

Container-side backing-service hosts are rewritten from localhost/loopback to the shared Docker
service names:

| Repo | Container-side Docker DNS targets |
| ---- | ------------------------------------------------- |
| `podverse` | `podverse_local_db:5432`, `podverse_local_keyvaldb:6379`, `podverse_local_mq:5672` (host `5684`), `podverse_local_directory_filter:7700`, `podverse_e2e_mailpit:1025`/`8025` |
| `metaboost` | `metaboost_local_postgres:5432` (host `5532`), `metaboost_local_valkey:6379` (host `6479`), `metaboost_e2e_mailpit:1025`/`8025` |

App-facing URLs such as `http://localhost:3000` are left unchanged. The container joins
`podverse_sandbox_internal` plus the repo's shared local backing network (for example
`podverse_local_network`), and `NO_PROXY` includes the backing service hostnames.

## Tiered OpenBao Secrets & GitHub App Token Injection

The canonical read-only dev-tier policy template lives in `podverse/k.podcastdj.com` at
`scripts/openbao/policies/dev-sandbox.hcl`; org-shared does not carry a copy. An OpenBao
administrator applies it from the `k.podcastdj.com` checkout with that repo's `configure.sh`
(admin/break-glass action). Do not install a second divergent copy from org-shared.

The `dev-sandbox` policy grants only `read` on `secret/data/dev/sandbox/*`. Store safe dev-tier
external keys for a repo at `secret/dev/sandbox/<repo>` with environment-shaped key names (for
example `PODCAST_INDEX_AUTH_KEY` and `PODCAST_INDEX_SECRET_KEY` under
`secret/dev/sandbox/podverse`). When `--with-dev-secrets` is passed, `up` reads those keys on the
host and injects them into the container environment without writing them to disk or passing values
in argv. Default `up` injects zero external API secrets.

Per-operator `podverse-agent-<handle>` App credentials stay on the host and are read from the
existing `secret/infra/github/agents/<handle>` path (`AGENT_GITHUB_APP_PATH`) through
`llm/scripts/github-app-command.py` (#176/#177). The host mints a 1-hour `ghs_` installation token
and writes only that ephemeral token into the container's RAM-only `/run/secrets/gh-token`; `gh`
and git use wrappers/credential helpers that read the token from that file, GitHub SSH remotes are
rewritten to HTTPS inside the container, and a host refresh hook replaces the token after 50
minutes. The App private key and host OpenBao token never enter the container, and host
`~/.config/gh` is never mounted. Alpha deploy credentials, kubeconfig, and admin OpenBao
tokens stay on the host; the operator-only alpha deploy wrapper refuses containers and agents
are hard-denied from running it. `podverse-alpha-deploy` is explicitly rejected by the launcher
and token wrapper and stays host/CI-only.

Unattended host token refreshes use the least-privilege AppRole
`org-sandbox-broker-<handle>` from `podverse/k.podcastdj.com`. When macOS Keychain entries exist
under `org-sandbox-openbao-approle.role-id` and `org-sandbox-openbao-approle.secret-id` for the
handle derived from `AGENT_GITHUB_APP_PATH` (or `ORG_SANDBOX_APPROLE_HANDLE`), the host loader
reads `role_id` and `secret_id` with `security find-generic-password -w`, logs in via
`bao write -format=json auth/approle/login -` with JSON on stdin (never argv or logs), and passes
the short-lived token only in memory for the child `bao kv get` process. The AppRole token is
never written to `~/.vault-token`, host config, or any container environment; containers receive
only the minted 1-hour `ghs_` token in `/run/secrets/gh-token`. If Keychain entries are absent,
the launcher falls back cleanly to the existing `workstation-<handle>` host `bao` token store.
Provision the AppRole in `k.podcastdj.com` with `scripts/openbao/broker-approle.sh --handle
mitchdowney --store-keychain` and rotate its 90-day `secret_id` with `--rotate-secret-id
--store-keychain` as documented in `docs/k8s/OPENBAO.md`; never print or copy AppRole values.

Host-side OpenBao and token-minting commands (`bao login`, `github-app-command.py`,
`github-app-token.py`, `org-sandbox refresh-token`, and the Fish `orgpull` wrapper) are
human-only. Never run them from an agent shell or expose host OpenBao access to agents. Routine
helper calls, sandbox token minting, `--with-dev-secrets`, and `orgpull` use the daily
`workstation-<handle>` login; OpenBao administration, `configure.sh`/policy changes, secret
rotation/metadata, snapshots, break-glass, and admin-only deploy helpers keep `operator` (or a
per-person admin user with `openbao-operator`) and are labelled admin/break-glass.
`/run/secrets/gh-token` inside the container is readable by the sandbox `agent` user so the `gh`
and git wrappers can use it; it is a 1-hour installation token scoped to installed repositories,
not the App private key or OpenBao token. Never print it or copy it into repo files, chat, or
PRs.

If `AGENT_GITHUB_APP_PATH` is unset, `up` starts the container without GitHub token injection and
prints a warning, so local/offline work remains usable. Set it and log in with your daily
workstation user (`workstation-<handle>`) that can read that path (hidden password prompt; the CLI
stores the short-lived token):

```bash
bao login -no-print -method=userpass username=workstation-<handle>
```

Admin/break-glass actions use `operator` (or a per-person admin user with the `openbao-operator`
policy), not the daily workstation user. Plain `bao login -no-print` defaults to token auth and
asks for an existing token, which is not a userpass password. Use that only for a bootstrap/root
token or when you already have an OpenBao token to use; do not paste the password at a token
prompt.

## Network Isolation, Egress Allowlist Proxy & GUI Ingress Proxy

Outbound internet access from sandbox containers is restricted by combining two Docker networks:

1. **`podverse_sandbox_internal`** (`docker network create --internal`): has no default route to
   the internet. Agent containers attach here and cannot make direct outbound connections.
2. **`podverse_sandbox_egress`** (standard bridge): only per-session egress proxy containers attach
   here.

### Why GUI Access Uses a Dedicated Per-Session Ingress Proxy

Docker publishes `-p` host ports through a container's default-gateway network. Containers attached
exclusively to an `--internal` Docker network (`podverse_sandbox_internal`) have no default gateway,
so Docker accepts `-p 127.0.0.1:<port>:<port>` on the agent container without ever activating the
host port mapping (upstream Moby discussion #53256).

To preserve strict outbound isolation while allowing OpenCode Desktop on macOS to connect:

- **Inbound GUI path:**
  `OpenCode Desktop (macOS)` -> `127.0.0.1:<port>` -> `org-sandbox-ingress-<session>` (minimal
  Alpine/`socat` TCP relay dual-homed on `podverse_sandbox_ingress` + `podverse_sandbox_internal`)
  -> `opencode serve` inside `org-sandbox-<session>` on `<port>`.
- **Outbound agent path (unchanged):**
  `org-sandbox-<session>` -> `org-sandbox-egress-<session>` (Squid allowlist proxy) ->
  `podverse_sandbox_egress` -> approved external destinations.

Security properties of `org-sandbox-ingress-<session>`:

- Created **only** when `--serve-port` or `org-sandbox serve` is used.
- Publishes exclusively to `127.0.0.1:<port>` (never `0.0.0.0`).
- Runs as unprivileged user `ingress`, `--cap-drop=ALL`, `--security-opt=no-new-privileges:true`,
  `--read-only`, `--memory=64m`, `--pids-limit=64`.
- Has zero bind mounts, zero volumes, zero Docker socket access, and zero secret/credential env vars.
- Forwards TCP traffic to one fixed target container and port only; it is not an HTTP/SOCKS proxy
  and cannot be used by another sandbox as an outbound relay.
- Uses its own dedicated `podverse_sandbox_ingress` bridge network separate from
  `podverse_sandbox_egress`.
- Automatically removed on `org-sandbox down` or partial `org-sandbox up` failures.

### OpenCode Desktop Pairing & Expected `org-sandbox serve` Behavior

In `@opencode/cli` v2.6.7, `opencode pair --url <url>` spawns/queries a separate background
`opencode serve --service` instance on a random port and only uses `--url` to format the printed
link, causing pairing codes to fail with `401 Pairing link expired or already used` against the
target server.

Instead, `org-sandbox serve`:

1. Ensures the session's `org-sandbox-ingress-<session>` container is running and publishing
   `127.0.0.1:<port>`.
2. Generates a random 32-byte server password stored only in RAM-only
   `/run/secrets/opencode-serve-password` (`0600`) inside the sandbox container (never in CLI argv,
   host disk, or logs) and starts `opencode serve --hostname 0.0.0.0 --port <port>` detached with
   `OPENCODE_SERVER_PASSWORD`.
3. Runs bounded host-side readiness checks against `GET http://127.0.0.1:<port>/api/config` using
   HTTP Basic auth (`opencode:<password>`), verifying the sandbox container, ingress proxy, JSON API
   response (not SPA HTML), and session ownership.
4. Calls `POST http://127.0.0.1:<port>/api/pair` against that verified server to mint a one-time
   pairing URL (`http://127.0.0.1:<port>/auth/connect/<code>`), prints it, and returns cleanly to
   your terminal prompt while the detached `opencode serve` process stays running.
5. On repeated `org-sandbox serve` invocations, reuses the running server without starting duplicate
   processes and mints a fresh one-time pairing link.

### Diagnosing Port Collisions, Connectivity & Verifying Isolation

- **Port collision:** `org-sandbox up --serve-port <port>` and `org-sandbox serve` check both active
  `org-sandbox` sessions and `127.0.0.1:<port>` availability up front. Inspect port owners with
  `./sandbox/bin/org-sandbox status --json` or `lsof -nP -iTCP:<port> -sTCP:LISTEN`.
- **Connectivity check:** Verify the ingress proxy port mapping (`docker port org-sandbox-ingress-<session>`)
  and confirm `curl --noproxy '*' -i http://127.0.0.1:<port>/api/config` returns `HTTP/1.1 401`
  JSON (`Authentication required`), which confirms the host reaches the containerized OpenCode API.
- **Verify agent isolation:** Confirm the agent container has no published ports (`docker port org-sandbox-<session>`
  is empty), is attached to `podverse_sandbox_internal` (`Internal=true`), and blocks direct egress
  (`org-sandbox exec --worktree <path> -- curl --noproxy '*' --max-time 5 https://1.1.1.1` fails).

> **Security note on backing networks (`podverse` / `metaboost`):** Profiles with `backingNetwork`
> currently attach the agent container to `podverse_local_network` or `metaboost_local_network`,
> which are created as standard non-internal bridges (`Internal=false`) by `dev-env`. An agent
> container attached to a non-internal backing network can reach external IPs if it bypasses
> `HTTP_PROXY` (`--noproxy '*'`). Isolating `dev-env` backing networks as `--internal` (or routing
> backing services without a default gateway) is tracked separately so this GUI ingress fix stays
> scoped.

The egress proxy container (`org-sandbox-egress-proxy`) is dual-homed on both networks and listens
on port `3128`. Agent containers set:

- `HTTP_PROXY=http://org-sandbox-egress-proxy:3128`
- `HTTPS_PROXY=http://org-sandbox-egress-proxy:3128`
- `NO_PROXY=localhost,127.0.0.1,.local` (plus local backing service container names)

The proxy enforces `sandbox/egress-proxy/allowlist.base.txt` (GitHub, configured LLM APIs, package
and Playwright registries), restricts destination ports to `80`/`443`, and blocks private,
loopback, link-local, and cloud metadata IP ranges to prevent SSRF / DNS rebinding. The container
runs read-only as the non-root `squid` user under a `128m` memory limit with no capabilities.
`sandbox/egress-proxy/squid.conf.template` bounds Squid 7.8 startup memory explicitly
(`max_filedescriptors 1024`, `cache_mem 16 MB`) because Squid sizes its file-descriptor tables
from Docker's very high default `nofile` limit and would otherwise be OOM-killed at startup; the
template also omits obsolete directives such as `dns_v4_first`, and the entrypoint validates the
rendered config with `squid -k parse` before starting Squid.

OpenCode's `websearch` and `webfetch` tools are also human-gated with `ask` rules in `opencode.json`.
Do not change them to blanket `allow` or enable a random search provider. When search is needed,
pin one approved provider with `websearch.provider` and allow only its API FQDN through the
session proxy (`--allow-domain`) or the reviewed base allowlist. Fetched content is untrusted
data. The built-in search providers are cloud APIs; do not add a separate local search service
without an explicit need.

For current external documentation (a new framework, library, API, or release), agents follow
`web-docs-allowlist`: use existing knowledge and repo docs first; if those are insufficient, stop
and ask the operator what specific docs would help and whether to allowlist exact URLs or domains
instead of broadly searching the web. Approved documentation domains can be persisted so they
work out of the box: put scoped `webfetch` URL allow rules after the `ask` rules in `opencode.json`
(rendered from `llm/hooks/shell_approval.py`) and add exact hostnames to
`sandbox/egress-proxy/allowlist.base.txt`. OpenCode URL rules may use a path wildcard (the shared
config pre-approves public Podverse GitHub API reads at `https://api.github.com/repos/podverse/*`,
`/orgs/podverse/*`, and `/users/podverse/*`), but the sandbox network allowlist is exact-hostname
only with no domain wildcards. No unapproved domains.

Start and stop the default base-allowlist proxy:

```bash
./sandbox/egress-proxy/egress-proxy.sh up
./sandbox/egress-proxy/egress-proxy.sh status
./sandbox/egress-proxy/egress-proxy.sh down
```

## Third-Party RSS Feed Debugging Workflow

Normal development and E2E tests use seeded data and the local test-assets server without hitting
external hosts. When debugging a quirky third-party RSS feed:

### Standard workflow (preferred — deterministic offline fixture)

1. **Fetch once on the host** (outside the sandbox container):
   ```bash
   curl -fsSL "https://feeds.example.org/show.xml" -o /tmp/raw-feed.xml
   ```
2. **Sanitize the payload** before saving it in the repository: remove any private tokens, auth
   query strings, or personal email addresses while keeping the XML structure that reproduces the
   bug.
3. **Save as a local fixture** in the target worktree (or serve it via the repo's local
   test-assets server) and add an offline unit/integration regression test that exercises the parser
   against the fixture.

### Secondary escape hatch (`--allow-domain <host>`)

For rare cases where a live external endpoint must be queried directly from inside a sandbox
session, pass `--allow-domain <host>` to allow one explicit FQDN for that session only:

```bash
./sandbox/egress-proxy/egress-proxy.sh up --name org-sandbox-egress-proxy-session --allow-domain feeds.example.org
```

Rules enforced by `sandbox/egress-proxy/validate-domain.sh` and the proxy entrypoint:

- **Never persisted:** extra domains live only in the ephemeral proxy container's runtime
  environment and disappear when the container stops.
- **No wildcards or IP literals:** `*`, `*.example.com`, `.example.com`, IPv4/IPv6 addresses,
  schemes, paths, ports, and single-label hostnames (`localhost`) are rejected.
- **Isolated per session:** when passing `--allow-domain`, use a dedicated `--name` so other
  concurrent sandbox sessions do not inherit the temporary domain.

## Tests

Run the unit tests (including capacity routing, adapter contract, Coder adapter command
generation, and idle guardrails):

```bash
./sandbox/tests/run-unit-tests.sh
```

Validate the Coder OSS + AWS Spot template (needs `tofu` or `terraform` and network access to the
provider registry):

```bash
./sandbox/cloud/coder-aws/validate.sh
```

Run the Docker integration tests (use isolated temporary state/worktree directories):

```bash
./sandbox/tests/integration-test.sh
./sandbox/tests/gui-ingress-integration-test.sh
```

The live GitHub App token check is gated on host OpenBao setup. After an administrator applies the
canonical `dev-sandbox` policy from `k.podcastdj.com` with that repo's `configure.sh`, creates the
per-person `workstation-<handle>` user (with the optional `dev-sandbox` policy) or the
`org-sandbox-broker-<handle>` AppRole (the legacy shared dev-sandbox userpass user is being
retired), completes the `podverse-agent-<handle>` App setup from #176/#177, and you log in with
the daily workstation user (`bao login -no-print -method=userpass username=workstation-<handle>`),
run:

```bash
ORG_SANDBOX_LIVE_VERIFY=1 ./sandbox/tests/integration-test.sh
```

Live verification also includes confirming `org-sandbox up` plus
`org-sandbox exec --worktree <test-worktree> -- npm run lint` works cleanly against a test
worktree of the target repository. The sandbox is Linux, so a worktree carrying macOS-installed
`node_modules` can hit native-platform errors (for example `@esbuild/darwin-arm64` or missing
`@typescript/typescript-linux-arm64`); install dependencies inside the container or use a
Linux-prepared worktree before the lint smoke.

## Smoke Tests

Run the Plan 01 automated smoke test suite (builds missing images automatically, or pass
`--build` to force a fresh rebuild):

```bash
./sandbox/tests/smoke-test.sh
```
