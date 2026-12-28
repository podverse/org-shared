# COPY-PASTA Prompts: Org-Wide Containerized Agent Sandbox

Run these prompts in dependency order; Prompts 04, 05, and 06 may proceed once their listed plan
dependencies are merged. Prompts 01–03 are complete; the next prompts are **04** (Plan 04), **05**
(resume the paused Plan 05 branches recorded in `podverse/org-shared#211` and `podverse/bots#55`),
and **06 Phase 1** (Plan 06; Phase 2 waits on its feature-parity matrix). Each prompt creates its own
GitHub issue (for behavior changes), works in a fresh sibling worktree, runs checks, and opens its
own PR. Keep the plan-only draft PR (`llm/org-agent-sandbox`) unmerged until all plans are complete.

---

## Prompt 01 — Sandbox Image & Egress Allowlist Proxy (`org-shared`)

> Read `.llm/plans/active/org-agent-sandbox/00-INDEX.md` and `01-sandbox-image-and-egress-proxy.md`
> in `podverse/org-shared`. Create a GitHub issue in `podverse/org-shared`, create a sibling
> worktree from `origin/main` on branch `feat/org-sandbox-image`, and implement Plan 01 (hardened
> OCI sandbox image, optional `.devcontainer/devcontainer.json`, local egress allowlist proxy with
> `--allow-domain`, third-party RSS fixture docs, and smoke tests). Run the build and smoke tests,
> commit, push, and open a PR into `main`.

---

## Prompt 02 — Host Launcher, Materialized `.env`, OpenBao & GitHub App Wiring (`org-shared`)

> Read `.llm/plans/active/org-agent-sandbox/00-INDEX.md` and `02-host-launcher-env-and-openbao.md`
> in `podverse/org-shared` (after Plan 01 is merged). Create a GitHub issue in `podverse/org-shared`,
> create a sibling worktree from `origin/main` on branch `feat/org-sandbox-launcher`, and implement
> Plan 02 (`org-sandbox` host launcher CLI, worktree slot + materialized non-secret `.env` files,
> `dev-sandbox.hcl` OpenBao policy + RAM-only secret injection, 1-hour `podverse-agent-<handle>`
> token injection, Docker backing network wiring, and unit/integration tests). Run all tests,
> commit, push, and open a PR into `main`.

---

## Prompt 03 — Consumer Adoption & Org-Wide Policy (`org-shared`, `podverse`, `metaboost`)

> Read `.llm/plans/active/org-agent-sandbox/00-INDEX.md` and `03-consumer-adoption-and-policy.md`
> (after Plan 02 is merged and the operator has installed the OpenBao `dev-sandbox` policy). Create
> GitHub issues as needed and work in fresh sibling worktrees:
> 1. In `podverse/org-shared` (`docs/org-sandbox-policy` from `origin/main`): update
>    `llm/skills/agent-github-identity/SKILL.md` to supersede the separate macOS OS-user setup with
>    `org-sandbox`, add `docs/AGENT-SANDBOX.md` and `llm/skills/org-agent-sandbox/SKILL.md`
>    (including the three-lane mobile testing policy: Linux `org-sandbox` for agents/non-native
>    mobile dev, macOS host simulators/emulators/devices as the interactive/native default,
>    BrowserStack for CI + explicit `--local-opt-in` only—not the workstation/repo default),
>    and update `docs/WORKTREE-ISOLATION.md`.
> 2. In `podverse/podverse` and `podverse/metaboost` (`chore/adopt-org-agent-sandbox` from
>    `origin/develop`): wire `.devcontainer/devcontainer.json` and sandbox config/Make targets, and
>    verify lint/type-check/unit tests inside `org-sandbox`.
> 3. Final local harness lockdown gate (after container adoption and the Podverse Agent Mitch
>    `podverse-agent-mitch` GitHub App rollout are complete): on Mitch's workstation, inventory every
>    local coding harness (OpenCode, Cursor, and any other CLI/IDE agent harness) with its
>    config/credential paths; force all harnesses through `org-sandbox` using only the short-lived
>    non-bypass `podverse-agent-mitch` token; disable/remove host paths that give agents personal
>    `gh`/SSH/git/OpenBao admin credentials while retaining human-only break-glass unreachable by
>    agents; and record live verification that each harness cannot access admin credentials,
>    perform admin-only actions, bypass Rulesets, or use the old direct launch/auth path, while
>    normal feature-branch commit/push/PR work succeeds via Agent Mitch. Do not mark the plan set
>    complete until this live gate passes.
> Commit, push, and open each repo's PR.

---

## Prompt 04 — Local-First Capacity Router & Cloud Burst (`org-shared`)

> Read `.llm/plans/active/org-agent-sandbox/00-INDEX.md` and `04-local-first-cloud-burst.md` in
> `podverse/org-shared` (after Plan 03 is merged). Create a GitHub issue in `podverse/org-shared`,
> create a sibling worktree from `origin/main` on branch `feat/org-sandbox-cloud-burst`, and
> implement Plan 04 (`--target auto|local|cloud` local-first routing, provider-agnostic adapter
> interface, Coder OSS + AWS EC2 Spot Terraform/OpenTofu template, Tailscale + OpenBao wiring,
> idle auto-stop, and budget guardrails). Run unit tests and template validation, commit, push, and
> open a PR into `main`.

---

## Prompt 05 — MacBook Air Always-On Bot Isolation (`podverse/bots` & `org-shared`)

> Read `.llm/plans/active/org-agent-sandbox/00-INDEX.md` and `05-macbook-air-bot-isolation.md`
> (after Plans 01 and 02 are merged). Resume the paused Plan 05 work recorded in
> `podverse/org-shared#211` and `podverse/bots#55` instead of creating fresh branches: rebase
> `docs/org-pr-bots-container-isolation` (`89bdcce`) on current `origin/main` in `org-shared`, push,
> and open a draft PR; resume `feat/containerized-bot-runners` (`5eea1e8`) in `podverse/bots` using
> the worktree `HANDOFF.md` for implementation details and MacBook Air verification steps, then run
> all checks and open/update PRs. Scope remains Plan 05 (per-bot hardened containers extending the
> Plan 01 OCI image, egress allowlist proxy, strict model-vs-publisher credential boundary with
> per-bot OpenBao policies, MacBook Air resource limits, `launchd`/Compose wrapper, and migration
> checklist), including `podverse/org-shared` if skill docs change.

---

## Prompt 06 — Containerized Human Dev Flow & Host npm Workaround Retirement (`org-shared`, `podverse`, `metaboost`)

> Read `.llm/plans/active/org-agent-sandbox/00-INDEX.md` and
> `06-containerized-human-dev-flow-and-host-npm-retirement.md` (after Plans 02 and 03 are merged).
> Create GitHub issues as needed and work in fresh sibling worktrees. **Phase 1:** implement the
> containerized normal human dev flow for Podverse and MetaBoost inside Linux `org-sandbox`
> containers—`org-sandbox dev` lifecycle with slot-isolated loopback port publishing, host-browser
> access with working URLs/redirects/cookies/runtime-config sidecars/test-assets/MCP, containerized
> Podverse `dev:all:watch` + worker parser consumers + sidecars + MCP and MetaBoost `dev:all`/
> `dev:all:watch` + Storybook with hot reload, containerized `org-dev-env` seed/serve, headless
> Playwright/unit/integration tests, container-owned Linux `node_modules` with no host root
> `node_modules` or Mac npm installs, and the $0 single-flight host mobile lock (concurrency = 1,
> reusing `org-shared/worktree-env`'s atomic directory-lock pattern with stale-PID reclamation)
> around Podverse local mobile dev/Maestro scripts so a second local worktree fails fast naming the
> owning worktree instead of colliding on the host simulator/emulator/Metro port (preserving the
> three-lane mobile model: Linux `org-sandbox` for agents/non-native mobile dev, macOS host
> simulators/emulators/devices as interactive/native default, BrowserStack for CI + explicit
> `--local-opt-in` only—not the workstation/repo default—with 4 of 5 Open Source sessions used by
> Nightly E2E and 1 reserved; standalone mobile dependencies on macOS host as required). Prove the
> full feature-parity/acceptance matrix in both repos and record evidence. **Phase 2 (only after the
> matrix passes):** retire the Mac-host npm/lockfile workaround in Podverse/MetaBoost/org-shared
> (`LOCKFILE-LINUX.md` Mac troubleshooting/dependency steps, `native-deps-platform-mismatch`,
> `reinstall-node-modules-after-linux-npm`, host `deps-init`/`start_feature_worktree` npm install
> guidance, `dev-env/README.md` and `WORKTREE-ISOLATION.md` host app process docs, org-shared skills
> referencing `update-lockfile-linux`/host npm-deps flow), keeping the Linux-canonical lockfile rule
> for CI, keeping `update-lockfile-linux.sh` only for release/bump internal use, and keeping the
> mobile-native host exception; run cleanup grep checks and a fresh-worktree smoke test. Commit,
> push, and open each repo's PRs.
