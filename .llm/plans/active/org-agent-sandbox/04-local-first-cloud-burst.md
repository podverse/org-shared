# Plan 04: Local-First Capacity Routing & Ephemeral Cloud Burst (Coder OSS + AWS)

> **Status:** Complete — merged in `podverse/org-shared#221` at
> `9ccb2eed9a7d9d5dae1f70b204ae7f44f4e687ab` (2027-01-02; issue `#216` closed). Live cloud
> rollout and smoke verification passed 2027-01-02: Tailscale ACL/tag ownership
> (`tag:openbao:443`/`tag:coder:443`), Coder OSS at `https://coder.podcastdj.com` over
> Tailscale-only TLS (DNS-only A record to `Service/coder-tailscale`, cert-manager
> `Certificate/coder-tls`), SOPS/OpenBao secret paths, scoped AWS provisioner IAM + account-wide
> budget guardrail `podverse-org-monthly-guardrail` (`$100/mo`, 25/50/100% alerts, forecast-100%
> hard-stop action), ARM64 `agent-sandbox-aws-spot` template with pinned GHCR images, host
> launcher configuration, EC2 Spot provisioning, `org-sandbox exec` unit tests (188 Node + 10
> Python), and clean `down` teardown with 0 EC2 instances remaining verified. Plan set stays
> active for remaining Plans 05–06 gates.

## Goal

Extend `org-sandbox` so coding agents **always run locally ($0/mo)** whenever the workstation has
available worktree slots and RAM headroom, and seamlessly burst to ephemeral cloud workspaces
running the **exact same Plan 01 OCI image** when local capacity is exceeded (or when `--cloud` is
explicitly requested for heavy parallel builds/E2E)—without vendor lock-in and engineered for an
open-source hobby budget (<$100/mo).

## Target Repository

`podverse/org-shared` (branch: `feat/org-sandbox-cloud-burst`)

## Deliverables

1. **Local-first capacity router in `org-sandbox` (`sandbox/bin/org-sandbox.mjs`):**
   - Add `--target auto|local|cloud` (default: `auto` = local-first).
   - In `auto` mode, check:
     - Active local worktree slots vs. `WORKTREE_MAX_SLOTS` (`~/.config/podverse-org/workstation.env`)
     - Available workstation RAM headroom (configurable threshold, e.g., `SANDBOX_MIN_FREE_RAM_GB`)
   - If local capacity is available, launch locally ($0/mo).
   - If local capacity is full (and cloud burst is enabled in `workstation.env`), prompt or route to
     the configured cloud adapter (never silently spend cloud money unless the operator enabled
     `SANDBOX_CLOUD_BURST=1` or explicitly passed `--target cloud`).

2. **Provider-agnostic cloud adapter interface (`sandbox/adapters/`):**
   - Define a minimal adapter contract (`provision`, `exec`, `status`, `stop`, `destroy`) so
     `org-sandbox` has **zero vendor lock-in**.
   - Implement two adapters:
     - `local-docker` (existing Plan 02 local implementation, refactored cleanly behind the adapter).
     - `coder` (primary cloud reference adapter targeting **Coder OSS Community Edition**—free,
       self-hosted, $0 seat fees).
   - Document how alternative providers (Hetzner Cloud, Fly.io Machines, GitHub Codespaces) plug
     into the same adapter contract if needed later.

3. **Coder OSS + AWS EC2 Spot reference template (`sandbox/cloud/coder-aws/`):**
   - Terraform/OpenTofu template for **Coder OSS** launching ephemeral **AWS EC2 Spot** instances
     (e.g., `c7g.xlarge` / `m7g.xlarge` ARM64 Graviton Spot—typically ~$0.04–$0.08/hr) running the
     exact Plan 01 OCI image + ephemeral backing services (Postgres/Valkey/MQ/Meilisearch via Docker
     Compose inside the ephemeral VM).
   - **Self-hosted control plane cost minimization:** Document hosting the tiny Coder OSS server on
     an existing homelab/Tailscale node ($0/mo) or a single minimal `t4g.nano` (~$3/mo).
   - **Security parity with local:**
     - Instance joins the Tailscale tailnet using a short-lived, tagged ephemeral Tailscale auth key
       (`tag:agent-sandbox`) with Tailscale ACLs restricting it *only* to OpenBao (`dev-sandbox`
       policy) and nothing else on the tailnet.
     - Same egress allowlist proxy runs inside the cloud workspace (or AWS VPC egress rule).
     - Generates fresh local-dev `.env` files from repo templates on boot (no `~/.config/*` needed).
     - Uses the same 1-hour `podverse-agent-<handle>` GitHub App token minted via OpenBao.

4. **Budget guardrails & scale-to-zero:**
   - Mandatory idle auto-stop (default: **20 minutes** of inactivity) and automatic volume/instance
     teardown after PR merge or 7 days idle.
   - Document AWS Budgets alert setup (e.g., email/alert at $25, $50, and $100/mo) and max
     concurrent cloud workspace cap (`SANDBOX_MAX_CLOUD_WORKSPACES=3`).

## Operator Prerequisites (for live cloud rollout)

- Deploy Coder OSS control plane (homelab or `t4g.nano`), configure AWS Spot IAM role + AWS Budgets
  alerts, and add `tag:agent-sandbox` to Tailscale ACLs (allowing only OpenBao `dev-sandbox`).

## Verification

- Unit tests for `auto` local-first routing (local chosen when slot/RAM available; cloud chosen only
  when full + `SANDBOX_CLOUD_BURST=1` or explicit `--target cloud`).
- `terraform validate` / `tofu validate` on `sandbox/cloud/coder-aws/` template.
- Operator smoke test (passed 2027-01-02 with `--repo org-shared --target cloud`):
  `org-sandbox up ... --target cloud` provisioned an ephemeral EC2 Spot workspace, `org-sandbox
  exec` ran the sandbox unit tests (188 Node + 10 Python), and `org-sandbox down` destroyed cleanly
  with 0 EC2 instances remaining; idle-watchdog guardrails remain configured (20m auto-stop,
  7d/merged-PR teardown).
- Open PR into `podverse/org-shared` `main` (linked to its GitHub issue).
