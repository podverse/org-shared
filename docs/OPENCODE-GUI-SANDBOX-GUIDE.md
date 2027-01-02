# OpenCode GUI + Containerized Sandbox Guide

This guide walks from a clean workstation (without OpenCode installed) to a running OpenCode GUI connected to containerized `org-sandbox` agents, overseen by `abcagentmanager`, with two parallel worktree sessions.

## Architecture at a glance

- **Coding agents run inside `org-sandbox` containers:** each worktree gets its own hardened Linux OCI container (non-root `agent`, read-only rootfs, per-session egress proxy, 1-hour GitHub App token, no `~/.ssh` / `~/.config` / Docker socket).
- **OpenCode GUI connects as a thin client:** each sandbox runs `opencode serve` inside its `--internal` container, reachable on the host strictly via a hardened per-session localhost TCP ingress proxy (`127.0.0.1:<port>` -> `org-sandbox-ingress-<session>` -> `org-sandbox-<session>:<port>`). `org-sandbox serve` verifies host-side API readiness and mints a one-time pairing URL directly from that server (`POST /api/pair`) — no host credentials are ever needed in the GUI.
- **`abcagentmanager` acts as a read-only overseer:** a loopback-only host broker (`org-sandbox broker`) is bridged into the `--internal` overseer container via a dedicated single-port TCP relay (`org-sandbox-broker-<session>`). This lets `abcagentmanager` list running sandboxes and slot capacity (`GET /sandboxes`), read truncated session summaries (`GET /sandboxes/:id/summary`), spawn isolated worktree sandboxes with auto-assigned GUI ports (`48000–48199`) and clickable pairing links (`POST /sandboxes/spawn`), refresh expired pairing links (`POST /sandboxes/:id/pair`), and tear down finished sandboxes on your explicit request (`POST /sandboxes/:id/down`) — without giving any container Docker or host access.

---

## Step 1: Install OpenCode and prerequisites

1. **Docker** (Docker Desktop or OrbStack) and **OpenBao CLI** (`bao`) must be installed on your host.
2. **OpenCode CLI (via the repo Nix flake):** from the `org-shared` root, load the flake environment and verify `opencode` and `node`:

```bash
eval "$(direnv export zsh)"
opencode --version
node --version
```

3. **OpenCode GUI (thin client):** install the OpenCode desktop/web client from [opencode.ai](https://opencode.ai). Do not sign in with host admin credentials or point it at host repositories directly; you will pair it with containerized `opencode serve` URLs on `127.0.0.1`.

---

## Step 2: Build the sandbox images and authenticate OpenBao

From your `org-shared` checkout:

```bash
./sandbox/image/build.sh
./sandbox/egress-proxy/egress-proxy.sh build
./sandbox/ingress-proxy/ingress-proxy.sh build
```

Link the OpenCode Desktop workflow plugins into the host OpenCode config once per computer, and
re-run the script after pulling a release that adds a desktop plugin (then relaunch OpenCode
Desktop once so it discovers newly added plugin folders):

```bash
./sandbox/link-global-desktop-plugins.sh
```

Log in to OpenBao first with your daily workstation user (`workstation-<handle>`) that can read
`secret/infra/github/agents/<handle>` and, when granted, `secret/dev/sandbox/*` (run this command
by itself so it can prompt for your password):

```bash
bao login -no-print -method=userpass username=workstation-<handle>
```

OpenBao administration, `configure.sh`/policy changes, secret rotation/metadata, snapshots,
break-glass, and admin-only deploy helpers keep the `operator` login (or a per-person admin user
with the `openbao-operator` policy) and are labelled admin/break-glass.

Then verify your handle and persist `AGENT_GITHUB_APP_PATH` once in Fish (do not hardcode a personal handle in a shared Nix flake):

```bash
bao kv list secret/infra/github/agents
set -Ux AGENT_GITHUB_APP_PATH secret/infra/github/agents/<your-handle>
```

---

## Step 3: Start the host-side sandbox broker

In a dedicated host terminal tab, start the loopback-only broker from `org-shared`:

```bash
./sandbox/bin/org-sandbox broker --port 48210
```

This listens strictly on `http://127.0.0.1:48210` and writes a random 32-byte bearer token to `~/.config/podverse-org/sandbox/broker.token` (`0600`). Keep this tab running while you work. To restart the broker after updating `org-shared`, stop it with `Ctrl-C` and rerun the same command; a valid existing token is reused so the running overseer sandbox stays connected.

---

## Step 4: Start the `abcagentmanager` overseer and connect OpenCode GUI

Start a sandbox for `org-shared` wired to the broker (`--broker-port 48210`) and exposing a loopback GUI port (`--serve-port 4096`):

```bash
./sandbox/bin/org-sandbox up \
  --repo org-shared \
  --worktree /path/to/org-shared \
  --serve-port 4096 \
  --broker-port 48210
```

Start `opencode serve` inside that sandbox, verify host-side reachability through the per-session ingress proxy, and print a one-time pairing link:

```bash
./sandbox/bin/org-sandbox serve --worktree /path/to/org-shared --port 4096
```

`org-sandbox serve` returns to your terminal prompt once the server is verified reachable on `http://127.0.0.1:4096` (the detached `opencode serve` process stays running inside the container). Open the printed `http://127.0.0.1:4096/auth/connect/<code>` pairing link in **OpenCode Desktop** (or your browser) within 5 minutes. To generate a fresh pairing link later without restarting the server, re-run the same `org-sandbox serve` command.

Enable the `Org Pair Link` and `Org Archive Tab Close` plugins under **Settings > Extensions > Plugins** and approve `Org Pair Link`'s `network` and `servers` capabilities (`Org Archive Tab Close` needs no privileged capabilities). With `Org Pair Link` active, left-clicking a pairing link in OpenCode chat redeems the one-time token, registers the sandbox as an ephemeral server, and opens its session directly as a native top-level tab. When you close its last tab, the server entry is removed and the session is archived (hidden from recent search, still under **Show archived sessions**). With `Org Archive Tab Close` active, archiving a session (including via `@abcarchive`) closes its Desktop tab automatically. You can still paste the URL into the server address field manually.

In that GUI session, invoke `@abcagentmanager` to scan active PRs, plans, and running sandboxes.

Once the `org-shared` sandbox has OpenCode provider access connected, export it once on the host so every repo sandbox is seeded with the same OpenCode Go credential:

```bash
./sandbox/bin/org-sandbox export-opencode-auth --worktree /path/to/org-shared
```

This writes `~/.config/podverse-org/sandbox/opencode-auth.json` (`0600`) without printing secrets. `org-sandbox up` and `serve` automatically import it into each sandbox's OpenCode data volume and remove the temporary copy from `/run/secrets`.

---

## Step 5: Run two parallel hypothetical sessions

Start with a small batch and add sessions as earlier work completes. Heavy E2E/Playwright/browser,
dev-stack, build-heavy, or lint-heavy sessions share the host's aggregate memory, CPU, disk, and
Docker VM; wrap them with `worktree-slot exec-heavy -- <command...>` or
`org-sandbox exec --heavy --worktree <path> -- <command...>` (default limit 2 machine-wide) and
watch host load rather than filling every slot. New local sandbox starts also require
`SANDBOX_MIN_FREE_RAM_GB` (default 4 GB) host free RAM. If the host is under pressure or freezes,
stop or reduce idle sandboxes, prioritize the critical path, and do not restart every interrupted
session at once. Cloud burst is not enabled yet (operator rollout pending), so do not start
AWS/Coder workspaces or assume burst capacity. See
[AGENT-SANDBOX.md](AGENT-SANDBOX.md#local-concurrency-and-host-stability).

Below is a full walkthrough with two isolated worktrees running side by side:

- **Session A:** `podverse` on branch `feat/podcast-search-filter` (GUI port `4097`)
- **Session B:** `metaboost` on branch `fix/invoice-tax-rounding` (GUI port `4098`)

### Option A: Spawn via `abcagentmanager` (overseer)

Ask `abcagentmanager` to spin up both tasks. Using `ORG_SANDBOX_BROKER_URL` and `/run/secrets/broker-token`, it checks slot capacity via `GET /sandboxes`, calls `POST /sandboxes/spawn` on the host broker (auto-assigning collision-free GUI ports from `48000–48199`), seeds each prompt directly into that sandbox's `opencode serve` session, and prints clickable one-time `pairUrl` links for you to open in OpenCode Desktop. When a session is done, ask `abcagentmanager` to tear down the sandbox (`POST /sandboxes/:id/down`) or run `org-sandbox down --worktree <path>` on the host.

### Option B: Spawn directly from your host terminal

You can also invoke the exact same command directly on the host:

```bash
./sandbox/bin/org-sandbox spawn \
  --repo podverse \
  --branch feat/podcast-search-filter \
  --serve-port 4097 \
  --prompt "Add category filter to podcast search results and cover with unit tests."

./sandbox/bin/org-sandbox spawn \
  --repo metaboost \
  --branch fix/invoice-tax-rounding \
  --serve-port 4098 \
  --prompt "Fix half-up rounding on multi-line invoice tax totals and add regression tests."
```

Each `spawn` command:

1. Fetches `origin` and creates the worktree under `worktrees/` (`../worktrees/podverse_feat_podcast_search_filter` and `../worktrees/metaboost_fix_invoice_tax_rounding`).
2. Starts a dedicated `org-sandbox` container + egress proxy for each worktree.
3. Starts `opencode serve` on `127.0.0.1:4097` and `127.0.0.1:4098` and prints each pairing link.
4. Starts the initial OpenCode session with your prompt.

### Connect both sessions in the OpenCode GUI

1. Open the pairing link for `http://127.0.0.1:4097` in the OpenCode GUI to watch and steer **Session A (`podverse`)**.
2. Open the pairing link for `http://127.0.0.1:4098` in the OpenCode GUI to watch and steer **Session B (`metaboost`)**.
3. Keep your **overseer (`http://127.0.0.1:4096`)** tab open to ask `abcagentmanager` what is running, what is blocked, and what should start next.

Check all running sandboxes at any time from the host:

```bash
./sandbox/bin/org-sandbox status
```

---

## Step 6: Archive and tear down when a session finishes

1. In the finished session's OpenCode GUI tab, run `@abcarchive`. Once the PR is pushed and ready, `@abcarchive` archives the session and closes its tab.
2. From the host, stop the container and remove the worktree:

```bash
./sandbox/bin/org-sandbox down --worktree ../worktrees/podverse_feat_podcast_search_filter
```
