# 02 — k.podcastdj.com private infrastructure LikeC4 maps

Implement in `podverse/k.podcastdj.com` on `feature/likec4-infra-architecture` in a sibling
worktree from `origin/main`. Open a PR into `main`; do not merge.

## Model & views (`docs/architecture/`)

Add a **private** LikeC4 project under `docs/architecture/` covering only next-gen infrastructure
(no v4 legacy services, no plaintext secrets):

- `spec.c4` — element kinds (`actor`, `environment`, `cluster`, `namespace`, `service`, `ingress`,
  `datastore`, `external`).
- `infra-level1.c4` — **Level 1 (System & Network Context)**:
  - Public edge (Cloudflare DNS / Cloudflare Tunnel / public domains)
  - Tailscale tailnet (operator devices, CI ephemeral nodes, Hermes Air, `openbao-tailscale`,
    admin/management surfaces)
  - K3s cluster (`al`), Argo CD GitOps (`podverse/k.podcastdj.com`), OpenBao, and environments
    (`alpha`, `beta`, `production`).
- `k3s-environments.c4` — **Level 2 drill-downs** for:
  - **Environments & Domains:** how `podverse` and `metaboost` alpha/beta/production workloads
    map to namespaces, ingress/tunnels, and domains.
  - **Platform Services:** Argo CD, OpenBao (Raft, audit, JWT OIDC for CI, AppRole/userpass),
    cert-manager, Tailscale operator, and observability/alerting.
  - **CI & Bot Access Boundaries:** GitHub Actions OIDC + Tailscale WIF (`tag:ci-openbao` →
    `tag:openbao:443` only) and Hermes Air (`tag:hermes-air` → `tag:openbao:443` only).
- `README.md` in `docs/architecture/` explaining how to view locally (`npx likec4 start
  docs/architecture`) and explicitly stating **never** publish this private repo’s diagrams to
  public GitHub Pages.

## Verification

- Validate the LikeC4 model (`npx --yes likec4 validate docs/architecture` if network/npx is
  available; otherwise verify syntax and note validation in handoff).
- Confirm zero plaintext secrets, tokens, or v4 legacy services are included.
- `git diff --check`
