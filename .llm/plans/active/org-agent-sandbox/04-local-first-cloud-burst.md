# Plan 04: Local-First Capacity Routing & Ephemeral Cloud Burst (Coder OSS + AWS)

> **Status:** Implemented in open draft PR `podverse/org-shared#221` (issue `#216`, branch
> `feat/org-sandbox-cloud-burst`, head `7ccc13e`, draft, `check` passing, `blocked` label,
> `mergeStateStatus` `DIRTY`/`CONFLICTING` against current `main` `7de668c` after `#331`), not a
> fresh Prompt 04 branch. Unit tests and OpenTofu validation passed; earlier conflicts with
> `main` were resolved and wording is aligned to the per-person `workstation-<handle>` /
> `org-sandbox-broker-<handle>` flow. The only remaining blocker is operator-only live cloud
> rollout/smoke verification, with a future refresh needed before merge.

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
- Operator smoke test: `org-sandbox up --repo podverse --target cloud` spins up, runs lint + unit
  tests, auto-stops after idle timeout, and destroys cleanly.
- Open PR into `podverse/org-shared` `main` (linked to its GitHub issue).
