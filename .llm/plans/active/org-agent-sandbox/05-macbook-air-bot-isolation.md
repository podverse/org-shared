# Plan 05: MacBook Air Always-On Bot Isolation (`podverse/bots`)

> **Status:** Implementation merged in `podverse/bots#57` (merge commit `c41f12c`) and
> `podverse/org-shared#318` (merge commit `deafcd6`, closing `#211`); the paused branches are gone.
> Remaining gate: MacBook Air operator verification tracked in open `podverse/bots#55`.

## Goal

Bring the always-on bots running on the MacBook Air (`podverse/bots`—Hermes triage bots, passive
PR-authoring maintenance bots, and alpha listeners) up to the same gold-standard container
isolation as interactive coding agents, reusing the Plan 01 hardened OCI base image and egress
allowlist proxy so each bot is isolated from both the MacBook Air host and from every other bot.

## Target Repositories

1. `podverse/bots` (branch: `feat/containerized-bot-runners`)
2. `podverse/org-shared` (branch: `docs/org-pr-bots-container-isolation` — update `org-pr-bots`
   and `hermes-one-job` skills if needed)

## Deliverables

1. **Per-bot hardened container topology (`podverse/bots`):**
   - Extend the `org-shared` Plan 01 hardened OCI base image with a thin `bots` layer (Hermes
     runtime + Python/bot scripts, non-root `bot` user, `--cap-drop=ALL`,
     `--security-opt=no-new-privileges:true`, read-only rootfs with `tmpfs` scratch).
   - **Strict 1-container-per-bot isolation** (preserving `hermes-one-job`):
     - Each bot role (`podverse-<role>`, `metaboost-<role>`, triage bots) gets its own container,
       its own dedicated data volume (scratch clone/state only—discarded or isolated per run), and
       **zero** access to the MacBook Air host home directory, `~/.ssh`, `~/.config/*`, Keychain, or
       other bots' directories/findings (`private-findings.md`).
   - Never mount `/var/run/docker.sock` inside any bot container.

2. **Per-bot egress allowlist proxy:**
   - All bot containers attach to an `--internal` Docker network and route outbound traffic through
     the Plan 01 egress allowlist proxy, restricted strictly to:
     - Matrix/Element homeserver
     - Configured LLM provider API (e.g., DeepSeek / OpenCode gateway)
     - GitHub API (for read-only checks / PR publish scripts only)
     - Package registries if needed for lint/unit tests
   - Arbitrary outbound domains are blocked by default.

3. **Strict credential separation (model vs. deterministic publisher):**
   - Preserve and harden the `org-pr-bots` boundary:
     - The model/agent container **never** holds GitHub App private keys, OpenBao admin tokens, or
       direct `git push` / `gh` write credentials.
     - Deterministic publish/triage wrapper runs either on the host scheduler or in a separate
       locked-down publisher container with its own per-bot OpenBao policy (`secret/data/bots/<role>/*`)
       that validates diffs, runs redaction checks, mints 1-hour `ghs_` installation tokens, and
       pushes `bot/<role>/<slug>` branches.
   - Verify no bot container can read another bot's OpenBao path or `alpha-deploy` secrets.

4. **MacBook Air resource & lifecycle management:**
   - Memory and CPU limits per bot container (`--memory`, `--cpus`) tuned for MacBook Air RAM so
     concurrent bot runs cannot OOM the machine.
   - `launchd` / Docker Compose wrapper so bots restart cleanly on reboot without running as an
     unconstrained macOS login process.
   - Migration checklist for moving existing MacBook Air bot profiles into containers without losing
     Matrix room state or active `private-findings.md` files.

## Verification

- Automated tests in `podverse/bots` (`bash scripts/check-public.sh`, `git diff --check`, and
  existing `test_*.py` suites plus container isolation smoke test).
- Operator verification on the MacBook Air:
  - Confirm a bot container cannot read host home files or another bot's volume.
  - Confirm blocked outbound domain fails via the egress proxy.
  - Confirm a dry-run triage and passive PR-bot run succeed end-to-end inside containers.
- Open PRs in `podverse/bots` (and `podverse/org-shared` if skill docs change), each linked to its
  GitHub issue.
