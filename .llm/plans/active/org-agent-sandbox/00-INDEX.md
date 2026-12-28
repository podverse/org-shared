# Org-Wide Containerized Agent Sandbox & Cloud Burst

This plan set defines the Podverse organization standard for running coding agents, normal human
app development, and always-on automation bots inside hardened, reproducible OCI containers—
eliminating host filesystem exposure while preserving parallel worktree isolation, local-first
zero-cost development, and seamless bursting to ephemeral cloud compute.

This directory stays at `.llm/plans/active/org-agent-sandbox/` in `podverse/org-shared` until the
plan set completes.

## Handoff

### Done

- **Plan 01 merged:** Hardened OCI sandbox image, `.devcontainer/devcontainer.json`, egress
  allowlist proxy, RSS fixture docs, and smoke tests landed in `podverse/org-shared#184` (closing
  `#182`); paths are `sandbox/image/`, `sandbox/egress-proxy/`, `sandbox/README.md`, and
  `sandbox/tests/smoke-test.sh`.
- **Plan 02 merged:** `podverse/org-shared#190` (issue `#189`, branch `feat/org-sandbox-launcher`,
  confined to `sandbox/`) implements and live-verifies the `org-sandbox` host launcher, `.env`
  materialization, `dev-sandbox` OpenBao policy + `--with-dev-secrets` injection, and
  `podverse-agent-<handle>` token injection. Operator setup is complete: scoped `dev-sandbox`
  userpass user with `dev-sandbox` policy (no default policy, TTL 3600/max 7200), temporary
  break-glass root token revoked, `operator` login restored, and safe
  `secret/dev/sandbox/podverse` keys populated. Unit tests, non-live Docker integration,
  `ORG_SANDBOX_LIVE_VERIFY=1` token injection, live `--with-dev-secrets`, and the Linux-prepared
  `npm run lint` smoke passed. (`podverse` `origin/develop` has unrelated pre-existing lint drift
  and the mobile npm cache exceeds the sandbox's 512MB `/home/agent/.npm` tmpfs; the smoke used
  pre-drift commit `1eedbedf0` and a temporary workspace cache.)
- **Operator guidance follow-up merged:** `podverse/org-shared#198` (closing `#197`) requires
  operator credential prompts to name the exact OpenBao user and policy.
- **Plan 03 policy and consumer adoption merged:** `podverse/org-shared#205` landed the org policy
  docs/skills (`docs/AGENT-SANDBOX.md`, `llm/skills/org-agent-sandbox/SKILL.md`, updated
  `agent-github-identity/SKILL.md`, and `docs/WORKTREE-ISOLATION.md`) plus launcher submodule
  git-mount and container GitHub SSH-to-HTTPS fixes. Consumer adoption merged in
  `podverse/podverse#1205` and `podverse/metaboost#249` (`.devcontainer/devcontainer.json`,
  `sandbox.config.json`, and `make sandbox_*` targets). Podverse `develop`'s `org-shared`
  submodule pointer is synced to current `org-shared` `main`; confirm MetaBoost auto-sync and
  update the submodule-pointer evidence in `#204`.
- **OpenCode v2 sandbox image fix merged (`#209`/`#210`):** `podverse/org-shared#210` (issue
  `#209`) switches the sandbox image to `@opencode/cli` v2 and preserves `/tmp/org-sandbox-bin`
  on PATH in login shells; verified `opencode v2.6.7` and `opencode run "Reply with exactly OK"`
  inside the container.
- **Plan 03 final lockdown executed; evidence recorded in `podverse/org-shared#204`:** sanitized
  per-harness inventory and live evidence in `#204` show OpenCode CLI/desktop/Rune, Cursor IDE/CLI,
  VS Code Copilot, Codex/ChatGPT, Grok Bot, Hermes Agent, and future CLI names forced to a wrapper
  or refusal (direct host binaries exit 126); host personal `gh`/SSH/git/OpenBao/cloud/Kubernetes
  admin paths removed or archived to encrypted age break-glass with a login-Keychain-gated key;
  containers expose no host `/Users`, `~/.ssh`, `~/.config/gh`, or Docker socket and receive only
  the 1-hour Agent Mitch token at `/run/secrets/gh-token`; admin API access is HTTP 403, Rulesets
  have no bypass actors and protected pushes are refused, while normal feature-branch
  commit/push/PR work succeeds as `app/podverse-agent-mitch` inside `org-sandbox` (commits to
  `#210`, plus PRs `#1205`/`#249`).
- **Plan set drafted:** Plans 01–06, `COPY-PASTA.md`, and locked decisions 1–8 are on
  `llm/org-agent-sandbox` in draft PR `podverse/org-shared#180` (plan-only; keep draft, never
  merge).

### Next agent work

- **Plan 04 (unblocked):** Run **Prompt 04** from `COPY-PASTA.md`: create the issue, work in a
  sibling worktree from `origin/main` on `feat/org-sandbox-cloud-burst`, implement local-first
  capacity routing, the provider-agnostic cloud adapter, Coder OSS + AWS EC2 Spot template,
  Tailscale/OpenBao wiring, idle auto-stop, and budget guardrails; run unit tests and template
  validation, then open a PR.
- **Plan 05 (unblocked; resume paused branches):** Run **Prompt 05**, resuming the paused work
  recorded in `podverse/org-shared#211` and `podverse/bots#55` instead of creating fresh
  branches. In `org-shared`, rebase branch `docs/org-pr-bots-container-isolation` (at `89bdcce`,
  files `llm/skills/org-pr-bots/SKILL.md` and `llm/skills/hermes-one-job/SKILL.md`; no PR yet) on
  current `origin/main`, push, and open a draft PR. In `podverse/bots`, resume branch
  `feat/containerized-bot-runners` (at `5eea1e8`; implementation details and MacBook Air
  verification steps are in the worktree's `HANDOFF.md` because the App could not comment on
  `#55` at pause), run checks, and open/update its PR.
- **Plan 06 (Phase 1 unblocked; Phase 2 gated):** Run **Prompt 06** Phase 1 from `COPY-PASTA.md`:
  implement the containerized normal human dev flow and single-flight host mobile lock, and prove
  the feature-parity/acceptance matrix in both `podverse` and `metaboost`. Do **not** start Phase
  2 host-npm cleanup until that matrix passes in both repos.
- No remaining implementation work on Plans 01–03; Plan 03 only needs the operator closure steps
  in `#204`.

### Operator decisions

- None open. Plan 02 settled per-session proxy containers as ephemeral/removed by `down`, and maps
  the MQ example to the real in-network port (`podverse_local_mq:5672`, host `5684`). Plans 04–06
  proceed under the locked decisions in `00-INDEX.md`.

### Operator actions

- **Plan 03 final gate closure (`podverse/org-shared#204`):** restore the OpenBao launcher token
  with `bao login -no-print -method=userpass username=operator` followed by
  `~/.local/bin/org-sandbox-token-store`; close the old pre-lockdown OpenCode desktop window/process
  (and its Rune service child), launch `opencode` from a repo worktree so the PATH wrapper enters
  `org-sandbox`, and verify `gh` and git push via Agent Mitch; keep `ORG_SANDBOX_BIN` in
  `~/.local/share/org-sandbox-lockdown/config.env` updated to the primary `org-shared` launcher
  after pull; confirm MetaBoost `org-shared` submodule auto-sync and update `#204` submodule-pointer
  evidence; then comment on/close `#204` to complete the final gate.
- **Plan 05 resume (`podverse/bots`):** confirm the Agent GitHub App/OpenBao access needed to push
  and comment on `podverse/bots#55` (the App could not comment there at pause).
- **Plan 04 live cloud rollout (when due):** deploy the Coder OSS control plane, configure the AWS
  Spot IAM role and AWS Budgets alerts, add Tailscale `tag:agent-sandbox` ACLs restricted to OpenBao
  `dev-sandbox`, and run the live cloud smoke test.
- **Plan 05 MacBook Air verification (when due):** verify container isolation, blocked egress, and
  dry-run triage/passive PR-bot runs.
- **Plan 06 Phase 2 (when due):** confirm the Phase 1 feature-parity matrix passes in both
  `podverse` and `metaboost` before approving host-npm cleanup.

### Open questions and blockers

- Plan 03's executed lockdown evidence is in `#204`, but the final gate remains open until the
  operator closure steps above are confirmed; the plan set stays active/not complete until then.
- Plan 04 is unblocked; only its live cloud rollout prerequisites (operator actions above) remain.
- Plan 05 is unblocked; the paused `org-shared` docs branch needs rebasing on current
  `origin/main`, the `podverse/bots` branch needs App access/PR continuation, and MacBook Air
  verification is still owed.
- Plan 06 Phase 1 can start now; Phase 2 cleanup is blocked on the Phase 1 feature-parity matrix
  passing in both `podverse` and `metaboost`. Draft `podverse/org-shared#194` (refs `#193`)
  remains blocked on Plan 06 Phase 1/feature-parity and merge-conflict resolution; leave it
  untouched from this plan-only PR.
- Keep plan-only PR `#180` draft until all plans are implemented, merged, and live-verified; never
  merge it.

## Locked Architecture Decisions

1. **Runtime model:** **CLI-in-container** is the primary workflow (OpenCode CLI primary; the same
   OCI image doubles as a Cursor CLI / optional `.devcontainer/devcontainer.json` fallback).
2. **Git & GitHub identity:** Reuse the per-operator non-bypass **`podverse-agent-<handle>`**
   GitHub App (`secret/infra/github/agents/<handle>`) and **`llm/scripts/github-app-command.py`**
   merged in `#176`/`#177`. The host launcher mints short-lived (1-hour) `ghs_` installation tokens
   and injects them into the container; App private keys never enter the container. Commits keep the
   operator's configured host Git `user.name`/`user.email` (GitHub's `users.noreply.github.com`
   address is recommended for email privacy). The rare **`podverse-alpha-deploy`** merge exception
   (`#178`) stays strictly outside coding containers.
3. **Secrets & `.env` boundary (Industry Gold Standard):**
   - Keep `~/.config/<repo>/local-env-overrides/` **only** for non-secret personal dev defaults
     (locale, theme, local dummy infra passwords). The host launcher **materializes** real
     (non-symlink) `.env` files into the worktree before starting the container—zero `~/.config/*`
     directories are mounted into the container.
   - Real external/environment credentials live in **OpenBao** under **tiered least-privilege
     policies** (`dev-sandbox`, per-bot policies, `alpha-deploy`) and are injected **in-memory**
     (container env vars or RAM-only `tmpfs`), never written to disk in the worktree.
4. **Network & backing services:**
   - Containers join the existing shared local Docker backing network (`podverse` / `metaboost`) on
     their assigned worktree slot—no duplicate DB containers and **never** mount
     `/var/run/docker.sock`.
   - Outbound internet goes through a **strict egress allowlist proxy** by default (LLM APIs,
     GitHub, package/Nix/Playwright registries, approved dev APIs). Normal dev and E2E use seeded
     data and the local test-assets server.
   - **Third-party RSS feed debugging:** Fetch the external feed once on the host and save it as a
     local fixture in the worktree (creating a deterministic offline regression test). For rare live
     endpoint debugging, support an explicit operator-approved `--allow-domain <host>` per-session
     flag (never persisted, never wildcard `*`).
5. **Local-first, burst-to-cloud + MacBook Air bots:**
   - **Local-first ($0/mo):** Always run locally on the workstation when a slot and RAM headroom are
     available (`WORKTREE_MAX_SLOTS` in `~/.config/podverse-org/workstation.env`).
   - **Cloud burst (overflow only, hobby-project budget):** When local capacity is full (or
     `--cloud` is passed), burst to ephemeral cloud workspaces running the **exact same OCI image**
     connected to OpenBao over Tailscale. Provider-agnostic adapter with **Coder OSS (self-hosted,
     $0 seat fees) + AWS EC2 Spot** as the primary reference, aggressive 15–30 min idle auto-stop,
     and hard monthly budget alerts (<$100/mo target).
   - **MacBook Air bots (Phase 3):** Full gold-standard containerization of `podverse/bots` runners
     reusing the same hardened OCI image, egress allowlist proxy, and per-bot OpenBao policies.
6. **Final local coding-harness admin-credential lockdown & verification gate:** Once the container
   transition and the Podverse Agent Mitch (`podverse-agent-<handle>` / `podverse-agent-mitch`)
   GitHub App rollout are complete, every coding harness installed locally on Mitch's computer
   (OpenCode, Cursor, and any other local CLI/IDE agent harness) is forced to run through
   `org-sandbox` and cannot authenticate or execute as Mitch's full human/admin account or use his
   full admin privileges. Personal `gh`/SSH/git/OpenBao admin credential paths are disabled or
   removed from harness reach while human-only break-glass remains available outside agent access.
   This is a live-verified final gate, not documentation alone; its completion criteria are defined
   in Plan 03 and must pass before the plan set is declared complete.
7. **Normal human app development inside Linux `org-sandbox` containers + Mac-host npm retirement:**
   Normal human app development flow—not only agent coding—runs inside Linux `org-sandbox`
   containers for Podverse and MetaBoost while keeping every desired feature: containerized dev
   servers/watch stacks (`dev:all:watch`/`dev:all`, worker parser consumers, sidecars, MCP, and
   Storybook), host-browser access to slot-isolated ports (URLs, redirects, cookies,
   runtime-config sidecars, test-assets, MCP), containerized `org-dev-env` seed/serve,
   containerized headless Playwright/unit/integration tests, and Linux-native `node_modules`
   provisioned and owned inside containers with no host root `node_modules` or Mac npm installs.
   After that flow passes the Plan 06 feature-parity matrix in both repos, retire the Mac-host
   npm/lockfile workaround docs, rules, skills, and host install guidance while keeping the
   Linux-canonical lockfile rule for CI, keeping `update-lockfile-linux.sh` only where
   release/bump scripts need it internally, and preserving the three-lane mobile testing model
   (see decision 8) with standalone mobile dependencies on the macOS host as required.
8. **Three-lane mobile development & testing (BrowserStack is CI/opt-in only, never the default):**
   BrowserStack is **not** the workstation or repo default for mobile dev. BrowserStack Open Source
   provides **5 parallel sessions**; Podverse Nightly E2E (`nightly-e2e.yml`) uses **4** (2 iOS + 2
   Android shards), leaving **1** reserved for explicit `--local-opt-in` runs. BrowserStack also
   does not cover Apple Watch, CarPlay, Android Auto, or fast native inner-loop debugging. Keep
   three non-overlapping lanes:
   - **Lane A — Linux `org-sandbox` containers (all agents and non-native dev):** including editing
     `apps/mobile`, lint, type-check, Jest unit/repository tests, and Maestro YAML—zero simulator/
     BrowserStack contention. Agents never consume a host simulator or a BrowserStack session for
     this work.
   - **Lane B — macOS host simulators/emulators/devices (default for interactive mobile dev):**
     running/debugging the mobile app interactively, Apple Watch, CarPlay, Android Auto, and all
     native work (plus fast native inner-loop debugging). Host mobile concurrency is **1**, enforced
     by the Plan 06 single-flight host mobile lock around Podverse local mobile dev/Maestro scripts
     (reusing `org-shared/worktree-env`'s atomic directory-lock pattern with stale-PID reclamation).
   - **Lane C — BrowserStack (CI + explicit `--local-opt-in` real-device checks):**
     `nightly-e2e.yml` uses 4 sessions (2 iOS + 2 Android shards) and `on-demand-e2e.yml` stays on
     BrowserStack CI; the remaining 1 session is reserved for explicit `--local-opt-in`
     real-device runs.

## Relationship to Existing Work

- **Builds on:** `org-shared` `#176`/`#177` (per-operator `podverse-agent-<handle>` App), `#178`
  (`podverse-alpha-deploy` App), `org-shared/worktree-env` (managed slot isolation), and
  `org-shared/docs/BRANCH-PROTECTION.md`.
- **Supersedes:** The **"separate macOS OS user"** local isolation approach in
  `llm/skills/agent-github-identity/SKILL.md` (`#179`). Plan 03 updates that skill to make the
  Docker container sandbox the primary standard while keeping the per-operator GitHub App and
  OpenBao verification steps intact.
- **Exception (three-lane mobile model):** macOS-native Xcode / iOS Simulator / Android emulator
  or device / local Maestro runs cannot execute inside a Linux container. Containerized agents and
  humans still edit `apps/mobile` and run lint/type-check/Jest/Maestro YAML edits inside containers
  (lane A, zero simulator/BrowserStack contention); interactive mobile runs/debugging and
  Watch/CarPlay/Android Auto/native work default to the macOS host (lane B, host concurrency = 1
  via the Plan 06 single-flight host mobile lock); BrowserStack is CI (`nightly-e2e.yml`,
  `on-demand-e2e.yml`) plus explicit `--local-opt-in` only (lane C, 1 remaining Open Source session
  after the 4 nightly shards). Plan 06 retires the Mac-host root npm/lockfile workaround once
  containerized normal human dev flow is verified.

## Phase Order

| Plan | File | Scope | Depends on |
| ---- | ---- | ----- | ---------- |
| 01 | `01-sandbox-image-and-egress-proxy.md` | Hardened org OCI sandbox image, optional `.devcontainer/`, local egress allowlist proxy, `--allow-domain` | None |
| 02 | `02-host-launcher-env-and-openbao.md` | Host launcher (`org-sandbox`), slot + materialized `.env`, tiered OpenBao `dev-sandbox` policy + RAM injection, `podverse-agent-<handle>` token injection, Docker network wiring | Plan 01 merged |
| 03 | `03-consumer-adoption-and-policy.md` | `podverse` + `metaboost` adoption, update `agent-github-identity/SKILL.md`, org-wide enforcement policy, GitHub noreply email guidance, final local harness inventory/admin-credential lockdown and live verification gate (Mitch's workstation) | Plan 02 merged + operator OpenBao `dev-sandbox` policy created + `podverse-agent-mitch` App rollout complete for final gate |
| 04 | `04-local-first-cloud-burst.md` | Local-first capacity routing, provider-agnostic cloud adapter, Coder OSS + AWS EC2 Spot reference template, Tailscale + OpenBao wiring, idle auto-stop & budget guardrails | Plan 03 merged |
| 05 | `05-macbook-air-bot-isolation.md` | Containerize `podverse/bots` Hermes/PR-bot/triage runners on MacBook Air with per-bot containers, egress proxy, and per-bot OpenBao policies | Plan 01 & Plan 02 merged |
| 06 | `06-containerized-human-dev-flow-and-host-npm-retirement.md` | Containerized normal human dev flow in `org-sandbox` for `podverse` + `metaboost` (dev/watch stacks, host-browser slot ports, `org-dev-env`, tests, container-owned Linux `node_modules`), $0 single-flight host mobile lock (concurrency = 1) around Podverse local mobile dev/Maestro scripts, then retire Mac-host npm/lockfile workaround docs/scripts/skills once the parity matrix passes | Plan 02 & Plan 03 merged; cleanup phase gated on Plan 06 feature-parity matrix pass |

## Final Exit Gate

Before the plan set is complete and moved to `.llm/plans/completed/`:

- Plans 01–06 are implemented, merged, and verified per their own verification sections.
- The container transition and consumer adoption in `podverse`/`metaboost` are complete, and the
  Podverse Agent Mitch (`podverse-agent-mitch`) GitHub App rollout is complete.
- Plan 06's containerized normal human dev flow passes the feature-parity/acceptance matrix in both
  `podverse` and `metaboost` (dev servers/watch stacks, host-browser slot-isolated URLs/redirects/
  cookies/runtime-config sidecars/test-assets/MCP, `org-dev-env` seed/serve, headless Playwright
  and unit/integration tests, Linux-native container-owned `node_modules` with no host root
  `node_modules`/Mac npm installs), and the Mac-host npm/lockfile workaround cleanup gate is
  complete while retaining the Linux-canonical CI lockfile rule, release/bump-internal
  `update-lockfile-linux.sh`, and the three-lane mobile model (BrowserStack CI/`--local-opt-in`
  only, macOS host default for interactive/native mobile work, host mobile concurrency = 1 via the
  single-flight lock).
- Plan 06's single-flight host mobile lock is verified: two local Podverse worktrees cannot
  concurrently run local mobile dev/Maestro against the host simulator/emulator/Metro port; the
  second run fails fast naming the owning worktree, and stale locks from dead PIDs are reclaimed.
- Plan 03's final local coding-harness lockdown is implemented on Mitch's workstation and live
  verification evidence is recorded:
  - Every local coding harness is inventoried and forced through `org-sandbox`; direct host
    launch/auth outside `org-sandbox` is closed.
  - No harness can read or use Mitch's personal `gh`/SSH/git/OpenBao admin credentials or
    administer GitHub as his human/admin account.
  - Human-only break-glass remains available to Mitch and unreachable from harnesses/containers.
  - Harnesses authenticate only with short-lived non-bypass `podverse-agent-mitch` tokens; admin-only
    actions and Ruleset bypass attempts fail; normal feature-branch commit/push/PR work succeeds.
- Any plan not yet passing its live verification stays active; do not declare the plan set complete
  on documentation alone.

## Branch & Worktree Rules

- Every implementation plan runs in a sibling worktree created from `origin/main` (for `org-shared`
  and `podverse/bots`) or `origin/develop` (for `podverse` and `metaboost`), on a `<type>/<slug>`
  branch, with its own GitHub issue and PR.
- Never edit, commit, or push from a primary checkout.
- Keep this plan PR as a **draft** until all plans are complete; never merge a plan-only draft PR.
