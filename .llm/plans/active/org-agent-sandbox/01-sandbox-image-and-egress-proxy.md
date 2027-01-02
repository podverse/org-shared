# Plan 01: Hardened Org OCI Sandbox Image & Egress Allowlist Proxy

> **Status:** Merged in `podverse/org-shared#184` (closing `#182`).

## Goal

Build the reusable, hardened Linux OCI container image and lightweight local egress allowlist proxy
in `podverse/org-shared` so any Podverse organization repository can run CLI coding agents
(OpenCode primary; Cursor CLI / optional devcontainer fallback) with zero host filesystem exposure
and strict outbound network control.

## Target Repository

`podverse/org-shared` (branch: `feat/org-sandbox-image`)

## Deliverables

1. **Sandbox container image (`sandbox/image/Dockerfile` + build/versioning config):**
   - Non-root user (`agent`, UID/GID configurable via build args to avoid host bind-mount ownership
     friction on Linux/macOS).
   - Hardened container defaults documented and enforced by launcher flags:
     - `--cap-drop=ALL`, `--security-opt=no-new-privileges:true`
     - Read-only root filesystem where feasible, with writable `tmpfs` for `/tmp`, `/run/secrets`,
       and agent cache dirs
     - Never mounts `/var/run/docker.sock`, `~/.ssh`, `~/.aws`, `~/.kube`, or `~/.config/*`
   - Toolchain parity with CI: Node (matching `org-shared` / `podverse` engines), git, `gh`,
     Python 3, `ripgrep`, `jq`, Nix (or prebuilt toolchain layer matching `flake.nix` so builds/tests
     run without needing host Nix daemon access), Playwright Chromium runtime deps for headless E2E,
     and the OpenCode CLI (plus optional Cursor CLI hook).
   - Minimal `.devcontainer/devcontainer.json` template referencing the same image so Cursor / VS
     Code Dev Containers work as an optional fallback without maintaining a second image.

2. **Local egress allowlist proxy (`sandbox/egress-proxy/`):**
   - Lightweight containerized HTTP/HTTPS forward proxy (e.g., Squid or Envoy, ~20 MB RAM) running
     on a dedicated internal Docker network (`podverse_sandbox_internal` with `--internal`, i.e., no
     default route to the internet).
   - Agent containers attach *only* to the internal sandbox network + the repo's shared local backing
     network; all outbound HTTP/HTTPS goes through `HTTP_PROXY` / `HTTPS_PROXY` pointing at the
     egress proxy.
   - Version-controlled base allowlist (`sandbox/egress-proxy/allowlist.base.txt`):
     - GitHub (`github.com`, `api.github.com`, `objects.githubusercontent.com`)
     - LLM API endpoints configured by the operator (e.g., Anthropic, OpenAI, OpenCode/DeepSeek
       gateways—documented cleanly without secrets)
     - Package & build registries (`registry.npmjs.org`, `cache.nixos.org`, Playwright CDN)
     - Approved dev APIs (e.g., `api.podcastindex.org` when enabled)
   - Per-session escape hatch support: proxy supports a runtime/per-session extra-domain config
     populated only when the operator passes `--allow-domain <host>` to the host launcher (never
     persisted across runs, rejects `*` wildcards and IP literals).

3. **Third-party RSS fixture workflow docs (`sandbox/README.md`):**
   - Document the standard workflow for debugging quirky third-party RSS feeds: fetch once on the
     host outside the sandbox, sanitize and save as a local fixture in the worktree (or serve via
     the local test-assets server), and write an offline regression test.
   - Document `--allow-domain <host>` as the secondary escape hatch for rare live-endpoint tests.

4. **Automated tests (`sandbox/tests/`):**
   - Smoke test script verifying inside a launched container:
     - Runs as non-root (`id -u` != 0) with dropped capabilities.
     - Cannot read host home paths or Docker socket.
     - Allowed domain succeeds via proxy; non-allowlisted domain (e.g., `example.com`) is blocked
       with HTTP 403 / connection refused; direct egress bypassing the proxy fails because the
       sandbox network is `--internal`.
     - `--allow-domain` temporarily permits one explicit host and rejects wildcards (`*`).

## Verification

- Build the OCI image locally (`docker build`) and run `sandbox/tests/smoke-test.sh`.
- Verify `git diff --check` and any `org-shared` CI checks pass.
- Open PR into `podverse/org-shared` `main` (linked to its GitHub issue).
