# 02 — org-shared AppRole token refresh & status visibility

Implement in `podverse/org-shared` on `feature/sandbox-approle-token-refresh` in a sibling worktree
from `origin/main`. Open a draft PR into `main`; keep it draft/blocked until Plan 01 is merged and
live unattended refresh is verified on the host.

## AppRole authentication in host token minting

- Add a small host-only credential loader in `sandbox/src/openbao-approle.mjs` (and wire it into
  `sandbox/src/github-token.mjs` / `sandbox/bin/github-app-token.py`):
  - When `ORG_SANDBOX_APPROLE_HANDLE` (or handle derived from `AGENT_GITHUB_APP_PATH`) has
    Keychain entries under service `org-sandbox-openbao-approle`, read `role_id` and `secret_id`
    from macOS Keychain via `security find-generic-password -w` (never log or pass them in argv
    to `bao`; send JSON over stdin to `bao write -format=json auth/approle/login -`).
  - Use the returned short-lived OpenBao token in memory (`BAO_TOKEN` passed only to the child
    `bao kv get` process, never written to `~/.vault-token` or container env) to mint the 1-hour
    `ghs_` GitHub App installation token.
  - Fall back cleanly to the existing host `bao` token store (`workstation-<handle>` login) when
    AppRole Keychain entries are not configured, so existing setups keep working.
  - Never expose `role_id`, `secret_id`, AppRole token, or GitHub App private key to any
    container.

## Refresher & observability improvements

- Update `runTokenRefresherLoop` in `sandbox/bin/org-sandbox.mjs` so:
  - It persists `lastRefreshError` (sanitized, truncated) and `lastRefreshErrorAt` in session
    state on failure, and clears them on success.
  - `org-sandbox status` and broker `GET /sandboxes` include `githubTokenExpiresAt` and
    `lastRefreshError` so expiring or failing refreshes are immediately visible.
  - `org-sandbox refresh-token` also uses the AppRole path when available, with the existing
    `workstation-<handle>` fallback.

## Tests and docs

- Add unit tests in `sandbox/tests/secrets.test.mjs` and `sandbox/tests/broker.test.mjs` covering:
  - AppRole login via stdin JSON + in-memory `BAO_TOKEN` without leaking secrets in errors/argv.
  - Clean fallback to host `bao` token store when Keychain entries are absent.
  - `githubTokenExpiresAt` and `lastRefreshError` surfaced in session state / broker response.
- Update `sandbox/README.md` and `docs/AGENT-SANDBOX.md` to document unattended AppRole refresh.

## Verification

- `bash sandbox/tests/run-unit-tests.sh`
- `git diff --check`
- Operator live verification after Plan 01 merges: log out of interactive `bao` (`bao token revoke -self`),
  run `org-sandbox refresh-token --worktree ~/repos/pv/org-shared`, and confirm it mints and
  injects a fresh 1-hour `ghs_` token unattended via Keychain AppRole.
