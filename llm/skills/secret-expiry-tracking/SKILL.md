---
name: secret-expiry-tracking
description: Use when adding, rotating, reviewing, or removing secrets, tokens, keys, or certificates; or when adding expiry reminders and bot notifications.
---

# Secret expiry tracking and unused-credential review

Every long-lived credential, token, or key has an owner, purpose, and next rotation/expiry date.
Prefer short-lived/dynamic credentials (OpenBao OIDC/leases, provider-issued tokens) and automated
certificate renewal (cert-manager). Static credentials need an explicit date and safety-net
reminder. See the canonical homelab record and script:
[`k.podcastdj.com/docs/k8s/SECRET-EXPIRY-TRACKING.md`](https://github.com/podverse/k.podcastdj.com/blob/main/docs/k8s/SECRET-EXPIRY-TRACKING.md).

## OpenBao metadata

- For a credential stored in OpenBao KV v2, set non-secret `custom_metadata` on create/rotate:
  `owner`, `purpose`, `rotation_due_at` (`YYYY-MM-DD`), and optionally `rotation_interval_days`,
  `last_reviewed_at`, `review_interval_days`, `verification_method`, `notes`.
- Use `bao kv metadata put -custom-metadata=... secret/...`; never put secret values in metadata,
  inventory JSON, docs, reminders, logs, issues, or chat.
- Update metadata when rotating; delete the KV path and metadata after revocation. A metadata-only
  policy may read/list `secret/metadata/*` for reports without any `secret/data/*` access.

## Source of truth and consumer copies

- Keep every long-lived credential in OpenBao with ownership and expiry metadata even when another
  consumer reads it from a different store (for example a Kubernetes Secret, a SOPS-encrypted
  manifest, a CI secret, or a GitOps controller repository credential). Treat OpenBao as the
  source of truth and derive or sync the consumer copy from it, so rotation updates both and
  expiry reports stay complete.
- Prefer narrowly scoped, read-only credentials over broad classic tokens. For a GitOps controller
  clone, use a repository-scoped fine-grained token with read-only contents (or a read-only deploy
  key/App), set a short expiry at creation, and record the provider-reported expiry in OpenBao.
  Never put the credential value in metadata, docs, reminders, logs, issues, or chat.
- Tokens without a provider expiry still need an explicit rotation policy and date. Periodically
  review no-expiration and unused credentials and revoke or replace them; do not leave broad
  no-expiry tokens in place.

## Local workstation copies

- OpenBao is the preferred secure location for reusable long-lived secrets. Once the operator stores a
  credential there as the source of truth, verify the OpenBao copy and the allowed local consumer load
  path working (for example app startup, credential status, or a read-only provider probe) without
  printing values, then always recommend deleting the local copy.
- Recommend removing the local workstation secret/private-key file — `.p8`, JSON service-account key,
  PEM/private key, token file, or keystore — and removing secret values from local override copies such as
  `~/.config/<repo>/local-env-overrides/<file>.env` or a repo file. Name exact path placeholders only
  (never values), such as `~/.config/<repo>/local-env-overrides/<file>.env`, `<repo>/<local-key-file>.p8`,
  or OpenBao path `secret/<scope>/<name>`.
- When replacing an existing provider key, rotate or revoke the old provider key as part of the change;
  deleting the local file alone does not invalidate it. Update OpenBao metadata and expiry/rotation dates.
- Never paste or ask the operator to paste a secret value into chat or shell argv/history. Use hidden
  input, the repo secret script, or `read -r -s`; refer only to OpenBao paths and logical key names.
- If the operator chooses to keep a local copy, record it as an explicit cleanup follow-up (for example in
  the PR handoff, issue, or plan) with the exact path placeholder, owner, and expiry reminder; the local
  copy is not the source of truth.
- Do not move or clean up human-only break-glass credentials or explicitly classified local-only/generated
  dev secrets (for example disposable local dev fixtures). Confirm the classification and keep those
  local.

## Notifications and inventories

- Hermes General rooms run the credential-rotation no-agent jobs at 10:00 Central. The inventory
  is `~/.hermes/jobs/upkeep/credential-rotation.json` on the bot host; the operator's private
  machine setup holds its template.
- Add every static credential/token outside OpenBao (provider keys, Tailscale auth keys, GitHub App
  keys, OAuth client secrets stored elsewhere, etc.) with its room and due date. Items use the
  shared default `rotate_on` when rotating together; otherwise set an item-level `rotate_on`.
- Reminders start 7 days before a due date and repeat daily after it until the date moves or the
  item is removed. Podverse credentials go to Podverse General, MetaBoost to MetaBoost General,
  everything else to Personal General. There is no Upkeep room.
- Certificates are auto-renewed by cert-manager and covered by expiry/failure alerts; do not add
  auto-renewed certificates to the credential-rotation JSON unless a certificate is manual.

## Safe expiry/use verification

Never make the operator look up and type an expiry date when a provider API, authenticated
response, or creation response can supply it. Agents with OpenBao access should run a read-only
provider probe: load the credential into memory/env (never argv, logs, or chat), call the provider,
emit only status/expiry metadata, and update KV `custom_metadata`
(`rotation_due_at`, `verification_method=provider-api`) without printing values. Capture expiry at
creation (for example Tailscale auth keys, Cloudflare tokens, GitHub PAT creation responses), and
compute policy due dates from creation date + `rotation_interval_days` for non-expiring static
keys. Use `k.podcastdj.com/scripts/openbao/expiry-report.sh` for a metadata-only report and the
provider matrix/probe plan in
[`k.podcastdj.com/docs/k8s/SECRET-EXPIRY-TRACKING.md`](https://github.com/podverse/k.podcastdj.com/blob/main/docs/k8s/SECRET-EXPIRY-TRACKING.md)
(implementation tracked in issue #63). There is no universal cross-provider API; manual metadata
entry is the bounded exception only when neither a provider API nor creation record exists, and
must be marked `verification_method=manual`. Never guess an expiry date.

## Unused credentials

Do not auto-revoke or delete credentials from age or metadata alone. Schedule a review using
`last_reviewed_at`/`review_interval_days` (and `review-overdue` in the expiry report), provider
audit/last-used evidence where available, and owner confirmation. For a confirmed unused or
duplicate credential, revoke it in the provider, remove its OpenBao path or external store, remove
its reminder inventory item, and record the decision; never print values or leave the reminder
pointing at a removed credential.
