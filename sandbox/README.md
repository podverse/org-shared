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
| `.devcontainer/devcontainer.json` | Optional Dev Container template sharing the same OCI image |
| `sandbox/tests/smoke-test.sh` | Automated Docker smoke test covering security invariants, proxy allow/deny, and `--allow-domain` |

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
  `sqlite3`, `postgresql-client`, Playwright Chromium runtime dependencies, and `opencode` CLI.
  Optional Cursor CLI installation is available via `--build-arg INSTALL_CURSOR_CLI=true` and
  `--build-arg CURSOR_CLI_INSTALL_CMD="..."`.

## Building Locally

Build both images from the `org-shared` repository root:

```bash
./sandbox/image/build.sh
./sandbox/egress-proxy/egress-proxy.sh build
```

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

## Smoke Tests

Run the automated smoke test suite (builds missing images automatically, or pass `--build` to
force a fresh rebuild):

```bash
./sandbox/tests/smoke-test.sh
```
