---
name: infra-network-exposure
description: Use when deciding public versus Tailscale-only exposure for Podverse/MetaBoost services, when adding Cloudflare Tunnel or DNS records, or when reviewing homelab network, firewall, and Tailscale ACL boundaries.
---

# Infrastructure network exposure and Tailscale boundaries

These decisions are already settled. Read the canonical homelab matrix at
[`k.podcastdj.com/docs/k8s/NETWORK-EXPOSURE.md`](https://github.com/mitchdowney/k.podcastdj.com/blob/main/docs/k8s/NETWORK-EXPOSURE.md)
before asking the operator again.

## Rules

- **Public internet is narrow:** public exposure is only for product web/API and for MCP when
  that product's alpha web/API are public. Podverse alpha web/API (`alpha.podcastdj.com`,
  `api-alpha.podcastdj.com`) and `mcp-alpha.podcastdj.com` are intentional Cloudflare Tunnel
  hosts. MCP follows its product web/API exposure: public while alpha web/API are public,
  Tailscale-only if they move.
- **Admin and sensitive surfaces are Tailscale-only:** management web/API, OpenBao, Argo CD,
  Grafana, Forgejo, and Garage/S3 use DNS-only `A`/`CNAME` records to tailnet addresses (or a
  Tailscale LoadBalancer/Ingress) and never a Cloudflare Tunnel hostname. Do not add them to a
  public tunnel.
- **MetaBoost alpha** is Tailscale-only for all four alpha web/API/management hosts. A public
  MetaBoost alpha requires an explicit Cloudflare Tunnel hostname and a matrix update; never make
  an accidental public DNS record.
- **Home LAN is semi-trusted:** HTTP/HTTPS (`80`/`443`) stays open for LAN home services, but
  Kubernetes control-plane/etcd/kubelet ports and SSH are Tailscale-only (`tailscale0` is the
  trusted firewall interface). A DNS-only tailnet `A` record blocks public internet DNS, not a LAN
  device reaching the node IP directly with a `Host` header; do not assume it does. If the LAN
  trust model changes, add a Traefik allowlist or move admin ingresses to Tailscale-only binding.
- **Local billing webhook tunnel is kept:** `billing-local.podcastdj.com` uses the local
  `podverse-local` Cloudflare Tunnel (not the cluster `podcastdj` tunnel), returns HTTP 530 while
  the connector is stopped, and exists only for rare sandbox vendor-webhook testing. Start it for
  an active test window and stop it after; never point it at alpha/production data or a cluster
  origin, and never commit `~/.cloudflared` credentials.
- **Cluster public ingress** goes only through `external-infra/cloudflared`, version-pinned with no
  mounted service-account token and a NetworkPolicy limited to DNS, Cloudflare edge, and its actual
  origins. Adding a public hostname is an intentional decision that updates the matrix and
  NetworkPolicy if origins change.
- **Tailscale ACLs are the tailnet control:** the node trusts `tailscale0` on all ports (Kubernetes
  API, etcd, kubelet, SSH, admin ingress), so never assume default all-to-all. Required grants
  include `tag:ci-openbao` reaching only `tag:openbao:443`. Verify with a read-only trust
  credential (`policy_file:read` plus required read scopes), never a write token. Store that
  OAuth client's `client_id`/`client_secret` in OpenBao (not GitHub Actions or repo files); see
  the matrix and `k.podcastdj.com/docs/k8s/OPENBAO.md`. Give each Tailscale credential a short,
  operator-friendly (<=50 characters, plain ASCII letters/digits only when the UI requires
  alphanumeric) name/description by purpose (for example read-only ACL audit, CI workload
  identity federation, or cluster operator) rather than repeating its visible scopes, so the
  operator can identify it in the admin console.
