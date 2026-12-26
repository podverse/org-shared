---
name: infra-k8s
description: Use when editing infra/k8s manifests. Numeric schema fields stay unquoted, secrets stay in SOPS, and image tags are set in overlays.
---

# Kubernetes manifests

Prettier formats `infra/k8s` YAML with the repo's Kubernetes overrides. Leave that tree out of `.prettierignore`.

## ConfigMap env sources

Prefer `configMapGenerator` plus `base/<component>/source/*.env`, and overlay merge fragments. Sync keys with `infra/config/env-templates/<component>.env.example` and the app `.env.example`. Values in `source/*.env` are unquoted. See the `env-file-formatting` skill.

Section headers look like `##### App / General #####`. A sensitive var gets a `# in secrets` comment, and the value lives in a SOPS file. When several consecutive lines have that comment, align it in one column. A comment may name the source, such as `# Mapped from apps/api/.env.example`.

## Value types

A string field may be a double-quoted scalar. An integer or float field (`replicas`, `containerPort`, probe `periodSeconds`, `failureThreshold`) is an unquoted YAML number. Do not write `"123"` for those.

`env[].value` is a string in the Kubernetes API. `value: "5432"` is valid there.

## Names and images

Numbered prefixes order a component base: `01-configmap.yaml`, `02-service.yaml`, `03-deployment.yaml` or `03-statefulset.yaml`. `base/db/` uses `service.yaml` and `statefulset.yaml` only. Init files under `source/` use four-digit prefixes (`0000_…`, `0001_…`) so they sort in execution order. The StatefulSet `mountPath` basenames under `/docker-entrypoint-initdb.d/` match those filenames.

Build with `kustomize build --load-restrictor LoadRestrictionsNone` because bases live outside overlay folders.

A base deployment names the image without a real tag. The overlay sets the tag in `kustomization.yaml` under `images:`.

## Secrets

Do not commit a decrypted secret. Encrypt with SOPS. Create secrets with the scripts in `infra/k8s/scripts/secret-generators/`. Reference them with `secretRef` in the Deployment `envFrom`.

Each product keeps its own k8s skill. `infra/k8s/INFRA-K8S.md` holds the shared workflow.

For public versus Tailscale-only exposure, Cloudflare Tunnel rules, LAN/firewall policy, and
Tailscale ACL boundaries, read the `infra-network-exposure` skill and the
[`k.podcastdj.com` network exposure record](https://github.com/mitchdowney/k.podcastdj.com/blob/main/docs/k8s/NETWORK-EXPOSURE.md)
before adding ingress or DNS.

For secret/token/certificate expiry, OpenBao KV `custom_metadata`, and unused-credential review,
read the `secret-expiry-tracking` skill before adding or rotating credentials.
