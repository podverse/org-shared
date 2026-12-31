# Coder OSS + AWS EC2 Spot cloud burst reference template

This directory is the Plan 04 reference implementation for the `coder` adapter in
`sandbox/adapters/coder.mjs`. It runs an ephemeral AWS EC2 Spot workspace on ARM64
Graviton (`c7g.xlarge` default, typically ~$0.04–$0.08/hr Spot) with the **exact Plan 01
`org-sandbox` OCI image** plus a private, ephemeral backing-service Compose stack
(Postgres, Valkey, MQ, Meilisearch, Mailpit) and the same egress allowlist proxy.

Coder OSS Community Edition is free and self-hosted with $0 seat fees. The control
plane is tiny: host it on an existing homelab/Tailscale node for $0/mo, or on one
minimal `t4g.nano` (~$3/mo). Do not use Coder's paid cloud offering for this hobby
budget setup.

## What is in this directory

| Path | Purpose |
| ---- | ------- |
| `main.tf` / `variables.tf` / `versions.tf` | Coder OSS workspace template: ephemeral EC2 Spot instance, security group, Tailscale ephemeral `tag:agent-sandbox` key, strict IMDSv2, Coder agent |
| `docker-compose.yml.tftpl` | Ephemeral workspace Compose stack: Plan 01 sandbox image + egress proxy + Postgres/Valkey/RabbitMQ/Meilisearch/Mailpit, all backing services on an `internal: true` Docker network |
| `cloud-init.sh.tftpl` | Boots Docker Compose, joins Tailscale with the single-use tagged key, and starts the Coder agent |
| `bootstrap/` | Run **once** per AWS account for account-level guardrails: AWS Budgets alerts ($25/$50/$100 for a $100 budget) and the EC2 Spot service-linked role |
| `tailscale-acl.example.hujson` | Tailnet ACL fragment allowing `tag:agent-sandbox` to reach only OpenBao on 8200 |
| `terraform.tfvars.example` | Example operator variables (never commit real values or secrets) |
| `validate.sh` | Runs `tofu`/`terraform` `fmt -check`, `init -backend=false`, and `validate` for the template and bootstrap directories |

## Security parity with local Plan 01/02

- **Same OCI image:** the sandbox container uses `sandbox_image` (the Plan 01 image) and
  the egress proxy uses `egress_proxy_image`. CI publishes both to GHCR on `main` when
  their image inputs change (`.github/workflows/publish-sandbox-image.yml` and
  `.github/workflows/publish-sandbox-egress-proxy.yml`): both images build for
  `linux/amd64` and `linux/arm64`, with immutable `<VERSION>-<short-sha>` /
  `sha-<short-sha>` tags plus `:latest`. Keep both GHCR packages public so EC2 can pull
  without credentials, and pin `sandbox_image` / `egress_proxy_image` to an immutable tag
  or digest for reproducible workspaces. Local builds remain available with
  `./sandbox/image/build.sh` and `./sandbox/egress-proxy/egress-proxy.sh build`; normal
  updates do not need a manual `docker push`.
- **Hardened container flags:** the Compose sandbox container uses the same non-root UID/GID,
  `cap_drop: [ALL]`, `no-new-privileges`, read-only rootfs, RAM-only tmpfs for `/tmp`,
  `/run/secrets`, and caches, and never mounts `/var/run/docker.sock`, `~`, `~/.config/*`,
  `~/.ssh`, `~/.aws`, `~/.kube`, or host git config.
- **Network:** the sandbox attaches only to the Compose `internal: true` network. Outbound
  internet goes through the Plan 01 egress allowlist proxy on the same Compose stack. The VM
  has no inbound security-group ingress rules; IMDSv2 is required with hop limit 1 and the
  proxy blocks link-local metadata destinations.
- **Tailscale + OpenBao:** the VM joins the tailnet with a single-use, ephemeral,
  pre-authorized key tagged `tag:agent-sandbox` (expiry 3600s). Apply
  `tailscale-acl.example.hujson` (adapted to your tailnet) so `tag:agent-sandbox` can reach
  **only** OpenBao on port 8200 and nothing else on the tailnet. OpenBao keeps the canonical
  read-only `dev-sandbox` policy from `podverse/k.podcastdj.com`
  (`scripts/openbao/policies/dev-sandbox.hcl`) on `secret/data/dev/sandbox/*`; org-shared does
  not carry a copy. Never give a cloud workspace an operator/root token or access to
  `secret/data/infra/github/alpha-deploy`. Set `openbao_host` to your OpenBao MagicDNS name
  to allow that exact hostname through the egress proxy and populate `BAO_ADDR`.
- **GitHub App token:** the host launcher reads `secret/infra/github/agents/<handle>` with
  the host's daily per-person `workstation-<handle>` OpenBao login (or the
  `org-sandbox-broker-<handle>` AppRole for unattended token refreshes), mints the same
  1-hour `podverse-agent-<handle>` `ghs_` installation token, and injects it over
  `coder ssh` into the RAM-only `/run/secrets/gh-token` inside the workspace container. The
  App private key and OpenBao admin/operator token never enter the VM, Terraform state, or
  Coder parameters. The token refresher runs on the host and rewrites the token after 50
  minutes.
- **Dev `.env` files:** no host `~/.config/*` directory is copied to the cloud. After the
  branch is cloned, `sandbox/cloud/generate-local-env.mjs` creates fresh non-secret
  `dev/env-overrides/local/*.env` files from repo templates (`*.env.example`,
  `*.example.env`, `*.env.template`, etc.) and rewrites backing-service hosts to the
  Compose service aliases. External credentials still come from OpenBao/openbao injection.
- **Git identity:** the host passes the operator's `user.name`/`user.email` as workspace
  parameters; commits inside the cloud workspace use those values without mounting host
  git config.

## Operator rollout (live cloud rollout is intentionally not automated by launcher tests)

Complete these operator prerequisites once before using `--target cloud` or enabling
`SANDBOX_CLOUD_BURST=1`:

1. **Confirm CI-published images.** The path-filtered GHCR publish workflows run on `main`
   when their image inputs change (or run `workflow_dispatch` once); confirm both
   `org-sandbox` and `org-sandbox-egress-proxy` packages exist and are public (see above),
   and record the immutable image tags/digests for the Coder template parameters. No
   manual `docker push` is needed.
2. **Host Coder OSS.** Deploy the free self-hosted control plane on an existing
   homelab/Tailscale node ($0/mo) or a single `t4g.nano` (~$3/mo). Log in from the operator
   workstation and create the template from this directory, for example with the Coder CLI:
   ```bash
   export CODER_URL="https://coder.example.ts.net"
   export CODER_SESSION_TOKEN="<operator Coder session token>"
   coder templates create agent-sandbox-aws-spot --directory sandbox/cloud/coder-aws
   ```
   Coder's Terraform provider reads `CODER_URL` and `CODER_SESSION_TOKEN` from the
   environment; do not commit them or paste them into command history.
3. **Tailscale OAuth client + ACL.** Create a Tailscale OAuth client scoped to
   `tag:agent-sandbox` (and able to create auth keys), export
   `TAILSCALE_OAUTH_CLIENT_ID`/`TAILSCALE_OAUTH_CLIENT_SECRET` to the template
   environment, set `tailscale_tailnet`, and apply the ACL fragment in
   `tailscale-acl.example.hujson`. The cloud workspace must reach only OpenBao (`dev-sandbox`
   policy) and no other tailnet host.
4. **OpenBao policy.** Confirm the canonical read-only `dev-sandbox` policy from
   `podverse/k.podcastdj.com` (`scripts/openbao/policies/dev-sandbox.hcl`) is attached to
   your per-person `workstation-<handle>` user (and the `org-sandbox-broker-<handle>` AppRole
   if used for unattended refreshes), and confirm the daily `workstation-<handle>` login
   rather than `operator` authenticates host helper/launcher calls as documented in
   `sandbox/README.md`; the legacy shared `dev-sandbox` userpass user is being retired.
   Never place an operator/admin token on the cloud workspace.
5. **AWS account guardrails (once).**
   ```bash
   cd sandbox/cloud/coder-aws/bootstrap
   tofu init
   tofu apply -var budget_alert_email=you@example.com \
     -var monthly_budget_usd=100 -var create_spot_service_linked_role=true
   ```
   This creates AWS Budgets alerts at 25%, 50%, and 100% of the monthly limit (by default
   $25, $50, and $100) and the EC2 Spot service-linked role if requested. The operator may
   also create the role with:
   ```bash
   aws iam create-service-linked-role --aws-service-name spot.amazonaws.com
   ```
   Use a dedicated AWS account or adjust the budget limit if the account has other spend;
   cost allocation tags on workspace instances (`org.podverse.sandbox=cloud`) are available
   for tighter scoping.
6. **AWS Spot capacity / IAM.** The Terraform provider credentials used to push/run the
   template need EC2, EBS, IAM (optional service-linked role), Budgets (bootstrap), and
   CloudWatch permissions. The workspace instance itself has no AWS IAM instance profile,
   so compromising the sandbox container does not grant AWS API credentials. Pick a subnet
   with outbound internet or NAT (`subnet_id` optional; defaults to the default VPC), and
   request `c7g.xlarge` or `m7g.xlarge` Spot capacity. If capacity is unavailable, override
   `instance_type` and keep `ami_id` on ARM64 (or supply an x86 AMI and instance type).
7. **Host launcher configuration.** In `~/.config/podverse-org/workstation.env` (or env):
   ```bash
   SANDBOX_CLOUD_BURST=1
   SANDBOX_CLOUD_ADAPTER=coder
   SANDBOX_CODER_URL=https://coder.example.ts.net
   SANDBOX_CODER_TEMPLATE=agent-sandbox-aws-spot
   SANDBOX_MAX_CLOUD_WORKSPACES=3
   SANDBOX_MIN_FREE_RAM_GB=4
   SANDBOX_IDLE_TIMEOUT_MINUTES=20
   SANDBOX_IDLE_TEARDOWN_DAYS=7
   # Optional, for tailnet OpenBao reachability from the workspace:
   SANDBOX_OPENBAO_HOST=openbao.example.ts.net
   ```
   The operator workstation's `coder` CLI login is used on the host; keep its session token
   host-side. The launcher itself runs `coder create/show/ssh/stop/delete`.

## Guardrails and scale-to-zero

- **Local-first:** `org-sandbox up` defaults to `--target auto`: local `$0/mo` whenever a
  local worktree slot and free RAM (`SANDBOX_MIN_FREE_RAM_GB`) are available. Auto mode only
  bursts to cloud when local capacity is full **and** `SANDBOX_CLOUD_BURST=1` is set. With
  burst disabled it exits with an error and spends nothing; `--target cloud` is the explicit
  opt-in. `--target local` forces local.
- **Cap:** `SANDBOX_MAX_CLOUD_WORKSPACES` (default 3) rejects new cloud workspaces before
  provisioning.
- **Idle auto-stop:** the launcher spawns a detached idle watchdog for every cloud workspace
  and also reaps stale sessions on the next CLI command. Default inactivity timeout is **20
  minutes** (`SANDBOX_IDLE_TIMEOUT_MINUTES`), which calls `coder stop`; because the EC2
  instance uses `count = data.coder_workspace.me.start_count` and Spot one-time market
  options, stopping terminates the Spot instance and its ephemeral EBS volume (scale to
  zero). Active `org-sandbox exec` processes are protected while their host PID is alive.
- **Teardown:** after 7 days idle (`SANDBOX_IDLE_TEARDOWN_DAYS`) or when the branch's PR is
  reported `MERGED` by host `gh pr view`, the launcher destroys the Coder workspace and
  deletes local session state. `org-sandbox down` destroys immediately. The Terraform
  template also relies on Coder's workspace stop/destroy lifecycle and sets
  `delete_on_termination = true`.
- **Cloud workspace cap and cost visibility:** status shows `mode cloud` and workspace name;
  AWS Budgets alerts cover the hobby-project <$100/mo target.

## Workspace behavior and caveats

- **Branch source is GitHub.** A cloud workspace clones `github_repo`/`branch` from GitHub
  after the host mints the App token. Commit and push local work before bursting to cloud;
  uncommitted changes in the local worktree are not copied. The local worktree and the cloud
  workspace are separate checkouts of the same branch.
- **Ephemeral backing services.** Postgres/Valkey/RabbitMQ/Meilisearch/Mailpit run only for
  the life of the Spot instance; no host backing services or Docker socket are used. The
  Compose service network aliases match both Podverse and MetaBoost sandbox profiles.
- **`--with-dev-secrets`** still reads `secret/dev/sandbox/<repo>` on the host with the
  daily `workstation-<handle>` login (or `org-sandbox-broker-<handle>` AppRole) using the
  canonical read-only `dev-sandbox` policy, and writes only a RAM-only
  `/run/secrets/org-sandbox-dev.env` file inside the workspace container; values are not
  placed in Coder parameters or argv.
- **Generated `.env` files** are copied from templates into
  `dev/env-overrides/local/*.env` inside the cloud workspace only; commit a sanitized example
  template in the consumer repo if it needs default local values.

## Live operator smoke test (stop point for agent work)

After the operator rollout above, verify the unblocked implementation end-to-end:

```bash
./sandbox/bin/org-sandbox up --repo podverse --worktree ../podverse_feat_example --target cloud
./sandbox/bin/org-sandbox exec --worktree ../podverse_feat_example -- npm run lint
./sandbox/bin/org-sandbox exec --worktree ../podverse_feat_example -- npm test
# wait past SANDBOX_IDLE_TIMEOUT_MINUTES (or set it lower for the smoke), then confirm:
./sandbox/bin/org-sandbox status --json
# destroy cleanly:
./sandbox/bin/org-sandbox down --worktree ../podverse_feat_example
```

Record the workspace name, idle auto-stop result, budget alert email receipt, and clean
teardown evidence in the Plan 04 issue/PR before marking live rollout complete.

## Alternative providers

`local-docker` and `coder` both implement the contract in `sandbox/adapters/contract.mjs`
(`provision`, `exec`, `status`, `stop`, `destroy`, plus optional `writeFile` for RAM-only
secret injection). Hetzner Cloud, Fly.io Machines, or GitHub Codespaces can be added as a
new adapter module and registered in `sandbox/adapters/index.mjs`:

```js
// minimal shape
export const hetznerAdapter = {
  name: 'hetzner',
  mode: 'cloud',
  async provision(context) { /* create server, save state */ },
  async exec(state, command) { /* ssh/docker exec */ },
  async status(state) { /* running/stopped/missing */ },
  async stop(state) { /* stop or destroy compute */ },
  async destroy(state) { /* delete server + volume */ },
}
```

Route to the configured cloud adapter with `SANDBOX_CLOUD_ADAPTER=<name>`; the launcher
always enforces the cloud workspace cap and idle guardrails regardless of provider.
