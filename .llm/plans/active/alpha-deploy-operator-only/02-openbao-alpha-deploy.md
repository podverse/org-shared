# 02 OpenBao environment-scoped alpha deploy automation

## Goal

Design least-privilege OpenBao access for environment-scoped deploy automation (alpha, beta,
production), with alpha implemented in a companion change in `podverse/k.podcastdj.com`. Preserve
per-person human identity and human break-glass/admin access; never add shared static userpass
accounts.

## Design

- One policy and one AppRole per environment: `alpha-deploy`, `beta-deploy`, `prod-deploy`
  (only `alpha-deploy` is created in this batch). The AppRole is named
  `alpha-deploy-automation` for alpha.
- Each environment policy can read only its own deploy credential path:
  `secret/data/infra/github/<env>-deploy`. Agent, bot, and other-environment paths remain denied.
  Policies do not grant admin, secret write, metadata write, auth, or policy management.
- Keep the GitHub App credential at `secret/infra/github/alpha-deploy` with required keys
  `app_id` and `github_app_pem`. Set metadata on the path: `owner`, `purpose`,
  `environment=alpha`, `rotation_due_at`, `rotation_interval_days`, `max_ttl_seconds`, and
  `verification_method`. Record rotation/expiry so the token and App key have explicit expiry
  ownership.
- The host wrapper checks the operator's OpenBao token policies include `openbao-operator`
  (human admin/break-glass) or the new scoped `alpha-deploy` policy. A daily workstation
  `workstation-<handle>` token does not qualify. Existing per-person admin users and the
  `operator` break-glass login stay, but automation does not depend on a shared static userpass
  account; unattended paths use the confined AppRole and short-lived tokens capped by TTL.
- The `podverse-alpha-deploy` GitHub App stays installed only on `podverse/podverse`,
  `podverse/metaboost`, `podverse/k.podcastdj.com`, and `podverse/metaboost.cc`, with the
  Ruleset bypass only on the two product repos and no access to `org-shared` or `partytime`.
- Deploy tokens are host/CI-only. Coding containers never receive the App private key, the
  deploy credential, kubeconfig, or admin/operator OpenBao tokens.

## Companion implementation (`podverse/k.podcastdj.com`)

Create only the alpha resources in this batch:

- policy `alpha-deploy` scoped to reading `secret/data/infra/github/alpha-deploy` and required
  token introspection;
- AppRole `alpha-deploy-automation` bound to the `alpha-deploy` policy with a bounded token TTL;
- path metadata on `secret/infra/github/alpha-deploy` covering ownership, rotation/expiry, and
  verification method, verified without printing secret values.

Beta and production stay design-only until their environments and credentials exist. Runbook
documentation in `org-shared` records the setup contract and verification commands.
