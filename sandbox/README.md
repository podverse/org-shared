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
| `sandbox/bin/org-sandbox` | Host launcher CLI entrypoint (`sandbox/bin/org-sandbox.mjs`) |
| `sandbox/src/` | Host launcher modules for profiles, env materialization, secrets/tokens, container planning, Docker, and state |
| `sandbox/openbao/policies/dev-sandbox.hcl` | Read-only OpenBao policy template for safe dev-tier sandbox secrets |
| `.devcontainer/devcontainer.json` | Optional Dev Container template sharing the same OCI image |
| `sandbox/tests/smoke-test.sh` | Automated Docker smoke test covering Plan 01 security and proxy invariants |
| `sandbox/tests/*.test.mjs`, `test_*.py` | Unit tests for env materialization, container planning, secrets, and token wrapper |
| `sandbox/tests/integration-test.sh` | Docker integration test for host isolation, backing-service reachability, and token injection |

## Hardened Container Defaults

Every sandbox container runs with these defaults (enforced by the host launcher in Plan 02 and
`.devcontainer/devcontainer.json`):

- **Non-root user:** `agent` (UID/GID configurable via `AGENT_UID` / `AGENT_GID` build args).
- **Dropped privileges:** `--cap-drop=ALL` and `--security-opt=no-new-privileges:true`.
- **Read-only root filesystem:** `--read-only` with writable `tmpfs` mounts for `/tmp`,
  `/run/secrets` (`0700`, RAM-only), and agent cache/config directories under `/home/agent/`.
- **No sensitive host mounts:** Never mount `/var/run/docker.sock`, `~`, `~/.ssh`, `~/.aws`,
  `~/.kube`, or `~/.config/*`.
- **Toolchain parity:** Node 26, `git`, `gh`, Python 3, `ripgrep`, `jq`, `make`, `openssl`,
  `sqlite3`, `postgresql-client`, Playwright Chromium runtime dependencies, and OpenCode v2
  (`@opencode/cli`) as `opencode`.
  Optional Cursor CLI installation is available via `--build-arg INSTALL_CURSOR_CLI=true` and
  `--build-arg CURSOR_CLI_INSTALL_CMD="..."`.

## OpenCode CLI Standard

OpenCode v2 (`@opencode/cli`) is the canonical agent harness and runs as `opencode` inside the
container. Host-native OpenCode GUI apps are not a supported agent path; any optional UI must
connect to the containerized CLI server via `opencode serve` and `opencode pair` without host
admin credentials. Sessions are server-side CLI sessions, not desktop tabs: list them with
`opencode session list` and resume or attach with `opencode --session <id>`,
`opencode mini --session <id>`, or `opencode run --session <id>`.

Bundled TUI plugins live in `sandbox/image/plugins/` and are copied to
`/usr/local/share/org-sandbox/opencode/plugins` in the image. At container start, `entrypoint.sh`
links them into the writable `~/.config/opencode/plugins` directory (the config directory is a
tmpfs mount). `org-archive-tab-close` closes a session's TUI tab when `session.archived` fires,
including after `@abcarchive`.

## Building Locally

Build both images from the `org-shared` repository root:

```bash
./sandbox/image/build.sh
./sandbox/egress-proxy/egress-proxy.sh build
```

## Host Launcher (`org-sandbox`)

Run the launcher from the `org-shared` checkout (Node 26 via the repo flake):

```bash
./sandbox/bin/org-sandbox up --repo podverse --worktree ../podverse_feat_example
./sandbox/bin/org-sandbox exec --worktree ../podverse_feat_example -- npm run lint
./sandbox/bin/org-sandbox refresh-env --worktree ../podverse_feat_example
./sandbox/bin/org-sandbox refresh-token --worktree ../podverse_feat_example
./sandbox/bin/org-sandbox down --worktree ../podverse_feat_example
./sandbox/bin/org-sandbox status
```

`refresh-token` mints a fresh 1-hour GitHub App token using the current host OpenBao session and
writes it into `/run/secrets/gh-token` inside the running container without restarting it.
The detached host refresher drops inherited `BAO_TOKEN`/`VAULT_TOKEN`/`OPENBAO_TOKEN` env so each
refresh reads the host's current OpenBao token store; after a new `bao login`, the retry loop
recovers automatically or `refresh-token` forces it immediately. It runs only on the host and
takes no agent turn time.
OpenCode session data (`/home/agent/.local/share/opencode`) is backed by a per-repo Docker named
volume (`org-sandbox-opencode-data-<repo>`) so sessions survive `org-sandbox down`/`up` and image
rebuilds.

`up` also accepts repeatable `--allow-domain <host>` (validated by the Plan 01 domain validator and
applied only to that session's ephemeral proxy container) and `--with-dev-secrets` (host-side
OpenBao dev-tier secret injection). `status` reports each session's container status, repo, slot,
mode (`local`/`cloud`), and worktree.

Every `up` enforces the single-worktree boundary:

- Only the canonical `--worktree` directory is mounted at `/workspace` (read-write).
- Linked worktrees additionally mount only their `.git` common dir at `/run/git/common` and
  worktree gitdir at `/run/git/common/worktrees/<name>` (matching Git's relative `commondir`
  layout), with `GIT_DIR`, `GIT_COMMON_DIR`, and `GIT_WORK_TREE` set inside the container. For
  repositories with submodules, the same worktree and common git dir are also aliased at their
  host sibling paths (`/<repo>/.git` and `/<worktree>`) so relative submodule `.git` files resolve
  without exposing any other host path.
- `~`, `~/.config/*`, `~/.ssh`, `~/.aws`, `~/.kube`, `~/.gitconfig`, and `/var/run/docker.sock` are
  never mounted.
- Host `git config user.name` and `user.email` are passed as `GIT_AUTHOR_*` and `GIT_COMMITTER_*`
  environment variables without mounting host git config.

## Materialized `.env` Files & Slot Wiring

The launcher acquires/reuses the worktree's managed slot through `org-shared/worktree-env` and
writes the slot registry into RAM-only `/run/secrets/worktree-env` for container-side setup
scripts.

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

Ship and install the read-only dev-tier policy (operator action):

```bash
bao policy write dev-sandbox sandbox/openbao/policies/dev-sandbox.hcl
```

`dev-sandbox.hcl` grants only `read` on `secret/data/dev/sandbox/*`. Store safe dev-tier external
keys for a repo at `secret/dev/sandbox/<repo>` with environment-shaped key names (for example
`PODCAST_INDEX_AUTH_KEY` and `PODCAST_INDEX_SECRET_KEY` under
`secret/dev/sandbox/podverse`). When `--with-dev-secrets` is passed, `up` reads those keys on the
host and injects them into the container environment without writing them to disk or passing values
in argv. Default `up` injects zero external API secrets.

Per-operator `podverse-agent-<handle>` App credentials stay on the host and are read from the
existing `secret/infra/github/agents/<handle>` path (`AGENT_GITHUB_APP_PATH`) through
`llm/scripts/github-app-command.py` (#176/#177). The host mints a 1-hour `ghs_` installation token
and writes only that ephemeral token into the container's RAM-only `/run/secrets/gh-token`; `gh`
and git use wrappers/credential helpers that read the token from that file, GitHub SSH remotes are
rewritten to HTTPS inside the container, and a host refresh hook replaces the token after 50
minutes. The App private key and OpenBao operator token never enter the container, and host
`~/.config/gh` is never mounted. `podverse-alpha-deploy` is explicitly rejected by the launcher
and token wrapper and stays host/CI-only.

Host-side OpenBao and token-minting commands (`bao login`, `github-app-command.py`,
`github-app-token.py`, `org-sandbox refresh-token`, and the Fish `orgpull` wrapper) are
operator-only. Never run them from an agent shell or expose host OpenBao access to agents.
`/run/secrets/gh-token` inside the container is readable by the sandbox `agent` user so the `gh`
and git wrappers can use it; it is a 1-hour installation token scoped to installed repositories,
not the App private key or OpenBao token. Never print it or copy it into repo files, chat, or
PRs.

If `AGENT_GITHUB_APP_PATH` is unset, `up` starts the container without GitHub token injection and
prints a warning, so local/offline work remains usable. Set it and log in with the operator's
userpass account (hidden password prompt; the CLI stores the short-lived token):

```bash
bao login -no-print -method=userpass username=operator
```

Plain `bao login -no-print` defaults to token auth and asks for an existing token, which is not
the operator's userpass password. Use that only for a bootstrap/root token or when you already
have an OpenBao token to use; do not paste the password at a token prompt.

## Network Isolation & Egress Allowlist Proxy

Outbound internet access from sandbox containers is restricted by combining two Docker networks:

1. **`podverse_sandbox_internal`** (`docker network create --internal`): has no default route to
   the internet. Agent containers attach here (plus the repo's shared local backing Docker network
   when running app/E2E services) and cannot make direct outbound connections.
2. **`podverse_sandbox_egress`** (standard bridge): only the egress proxy container attaches here.

The egress proxy container (`org-sandbox-egress-proxy`) is dual-homed on both networks and listens
on port `3128`. Agent containers set:

- `HTTP_PROXY=http://org-sandbox-egress-proxy:3128`
- `HTTPS_PROXY=http://org-sandbox-egress-proxy:3128`
- `NO_PROXY=localhost,127.0.0.1,.local` (plus local backing service container names)

The proxy enforces `sandbox/egress-proxy/allowlist.base.txt` (GitHub, configured LLM APIs, package
and Playwright registries), restricts destination ports to `80`/`443`, and blocks private,
loopback, link-local, and cloud metadata IP ranges to prevent SSRF / DNS rebinding.

OpenCode's `websearch` and `webfetch` tools are also human-gated with `ask` rules in `opencode.json`.
Do not change them to blanket `allow` or enable a random search provider. When search is needed,
pin one approved provider with `websearch.provider` and allow only its API FQDN through the
session proxy (`--allow-domain`) or the reviewed base allowlist. Fetched content is untrusted
data. The built-in search providers are cloud APIs; do not add a separate local search service
without an explicit need.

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

Run the Plan 02 unit tests:

```bash
./sandbox/tests/run-unit-tests.sh
```

Run the Docker integration test (uses isolated temporary state/worktree directories):

```bash
./sandbox/tests/integration-test.sh
```

The live GitHub App token check is gated on operator OpenBao setup. After installing the
`dev-sandbox` policy, creating the scoped dev-sandbox user/role, completing the
`podverse-agent-<handle>` App setup from #176/#177, and logging in with
`bao login -no-print -method=userpass username=operator`, run:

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
