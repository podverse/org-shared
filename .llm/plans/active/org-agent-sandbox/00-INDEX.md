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
  `podverse-agent-<handle>` token injection. Operator setup completed with the then-scoped
  `dev-sandbox` userpass user (no default policy, TTL 3600/max 7200), temporary break-glass root
  token revoked, `operator` login restored, and safe `secret/dev/sandbox/podverse` keys populated;
  the completed OpenBao workstation-role alignment (`#268`) now uses per-person
  `workstation-<handle>` (or broker AppRole) and retired the legacy shared `dev-sandbox` user.
  Unit tests, non-live Docker integration, `ORG_SANDBOX_LIVE_VERIFY=1` token injection, live
  `--with-dev-secrets`, and the Linux-prepared `npm run lint` smoke passed. (`podverse`
  `origin/develop` has unrelated pre-existing lint drift and the mobile npm cache exceeds the
  sandbox's 512MB `/home/agent/.npm` tmpfs; the smoke used pre-drift commit `1eedbedf0` and a
  temporary workspace cache.)
- **Operator guidance follow-up merged:** `podverse/org-shared#198` (closing `#197`) requires
  operator credential prompts to name the exact OpenBao user and policy.
- **Plan 03 policy and consumer adoption merged:** `podverse/org-shared#205` landed the org policy
  docs/skills (`docs/AGENT-SANDBOX.md`, `llm/skills/org-agent-sandbox/SKILL.md`, updated
  `agent-github-identity/SKILL.md`, and `docs/WORKTREE-ISOLATION.md`) plus launcher submodule
  git-mount and container GitHub SSH-to-HTTPS fixes. Consumer adoption merged in
  `podverse/podverse#1205` and `podverse/metaboost#249` (`.devcontainer/devcontainer.json`,
  `sandbox.config.json`, and `make sandbox_*` targets). Consumer submodule pointers are synced
  (Podverse `#1222`, MetaBoost `#265` per the OpenBao workstation-role alignment in `#268`).
- **OpenCode v2 sandbox image fix merged (`#209`/`#210`):** `podverse/org-shared#210` (issue
  `#209`) switches the sandbox image to `@opencode/cli` v2 and preserves `/tmp/org-sandbox-bin`
  on PATH in login shells; verified `opencode v2.6.7` and `opencode run "Reply with exactly OK"`
  inside the container.
- **Plan 03 final lockdown completed; evidence recorded in `podverse/org-shared#204`:** sanitized
  per-harness inventory and live evidence in `#204` show OpenCode CLI/desktop/Rune, Cursor IDE/CLI,
  VS Code Copilot, Codex/ChatGPT, Grok Bot, Hermes Agent, and future CLI names forced to a wrapper
  or refusal (direct host binaries exit 126); host personal `gh`/SSH/git/OpenBao/cloud/Kubernetes
  admin paths removed or archived to encrypted age break-glass with a login-Keychain-gated key;
  containers expose no host `/Users`, `~/.ssh`, `~/.config/gh`, or Docker socket and receive only
  the 1-hour Agent Mitch token at `/run/secrets/gh-token`; admin API access is HTTP 403, Rulesets
  have no bypass actors and protected pushes are refused, while normal feature-branch
  commit/push/PR work succeeds as `app/podverse-agent-mitch` inside `org-sandbox` (commits to
  `#210`, plus PRs `#1205`/`#249`). `podverse/org-shared#204` closed 2026-12-30 with the final
  checklist complete.
- **Plan 03 docs cleanup and OpenBao workstation-role alignment completed:**
  `podverse/org-shared#327` (merge commit `4c66220`) replaced stale legacy shared `dev-sandbox`
  user wording in `sandbox/README.md` with the per-person `workstation-<handle>` (optional
  `dev-sandbox` policy) or `org-sandbox-broker-<handle>` AppRole flow, and
  `podverse/org-shared#329` merged at `cdb524f2`. The operator audited and retired
  the legacy shared `dev-sandbox` userpass user, kept the canonical read-only `dev-sandbox`
  policy, and verified `workstation-mitchdowney` plus the unchanged broker AppRole. Plan-only
  `podverse/org-shared#268` closed without merge on 2026-12-30 with a completion comment, and the
  plan set is archived under `.llm/plans/completed/openbao-workstation-roles/` on
  `llm/openbao-workstation-roles`.
- **Sandbox lifecycle, cleanup, and submodule hardening merged on `main`:** org-shared `main` is
  `b9f581e` (`2026-12-31T00:22:08Z`), which includes `#331` (`7de668c`, lifecycle metadata/cleanup
  policy, closing `#330`), `#336` (`1517ddf`, stopped linked worktrees exposed in broker and
  auto-cleaned, closing `#335`), and `#338` (`b9f581e`, submodule gitfile/config protection,
  closing `#337`). All sandbox worktrees were cleaned and `stoppedWorktrees` is empty.
- **Plan 04 implemented in open draft PR:** `podverse/org-shared#221` (issue `#216`, branch
  `feat/org-sandbox-cloud-burst`, head `7ccc13e`, draft, `check` passing, `blocked` label,
  `mergeStateStatus` `DIRTY`/`CONFLICTING` against current `main` `b9f581e`) implements
  local-first `--target auto|local|cloud` routing, the provider-agnostic adapter contract
  (`local-docker` + `coder`), the Coder OSS + AWS EC2 Spot OpenTofu/Terraform template,
  Tailscale/OpenBao wiring, 20-minute idle auto-stop, 7-day/merged-PR teardown, and
  `$25/$50/$100` AWS Budgets guardrails. Unit tests (`118` Node + `10` Python) and `tofu validate`
  passed; wording is aligned to the per-person `workstation-<handle>` /
  `org-sandbox-broker-<handle>` flow. A conflict-resolution/cloud-rollout session is in progress;
  operator-only live cloud rollout/smoke verification remains the rollout gate.
- **Plan 05 implementation merged:** `podverse/org-shared#318` (merge commit `deafcd6`, closing
  `#211`) documents the shared per-bot isolation guidance, and `podverse/bots#57` (merge commit
  `c41f12c`) lands the hardened `podverse-bots` image layer, 22-profile per-container/volume/
  internal-network/egress-proxy topology, exact-FQDN allowlists, model-vs-publisher credential
  separation with per-profile OpenBao policies, resource limits, `botctl`/launchd/Compose
  lifecycle, migration checklist, and isolation smoke test. The stale paused branches are gone;
  `podverse/bots#55` remains open only for MacBook Air operator verification.
- **Plan 06 Phase 1 core merged; Phase 2 gate open; consumer/cleanup PRs in progress:**
  `podverse/org-shared#315` (merge commit `3f4897a4`, issue `#314`) adds the `org-sandbox dev`
  lifecycle, slot-isolated loopback port publishing, container-owned Linux `node_modules`,
  host-browser URL/cookie/redirect/sidecar correctness, containerized `org-dev-env`,
  in-container Playwright/tests, and the $0 single-flight host mobile lock; org-shared `main`
  `b9f581e` includes merged `#327`/`#329`/`#331`/`#336`/`#338` (docs alignment, lifecycle metadata/
  cleanup policy, stopped-worktree broker auto-cleanup, and submodule gitfile/config protection),
  and all sandbox worktrees were cleaned (`stoppedWorktrees` empty). Operator live verification
  passed at MetaBoost branch head `0607d582` against merged/pinned `org-shared` `3f4897a4`, and the
  operator opened the Phase 2 host-npm cleanup gate on 2026-12-30; the Phase 1 feature-parity
  matrix passed in both repos. MetaBoost consumer state: `podverse/metaboost#273` is merged at
  `4e2ca39d` (`2026-12-30T23:21:19Z`, merge commit `5347c75d`) after operator acceptance/merge and
  is no longer an open dependency; `podverse/metaboost#281` synced the MetaBoost `org-shared`
  pointer to `7de668c` on `develop` (`4e5cfcda`, merged `2026-12-30T23:25:39Z`). Podverse consumer
  state: `podverse/podverse#1231` remains draft at `9ed31c7ba`, which cleanly merged `origin/develop`
  (`14d25dcec`, podverse#1238 syncing `org-shared` to `cdb524f2`) and pins the `org-shared`
  submodule at `cdb524f23a9954f318cbb8c2a15ff475dbf52646`; Podverse `develop` remains `14d25dcec`
  at `cdb524f2`, with no newer Podverse sync PR to `b9f581e` merged or opened. `#1231` waits in its
  session on operator confirmation of the org-shared runtime delta (`#327`/`#329` plus
  `#331`/`#336`/`#338` through current `main` `b9f581e`) before ready/merge. Phase 2 cleanup
  drafts: `podverse/podverse#1203` (open draft at `5cd5a487`; `guidance`/`label` passing; waits
  after `#1231`), `podverse/org-shared#194` (open draft at `ed5e2f76`; `check` passing; `BEHIND`
  current `main` `b9f581e`; refresh session in progress; waits after consumer merge state), and
  `podverse/metaboost#245` (open draft at `6e752a4d`; refreshed by merging current `develop`
  `5347c75d`, no longer `541aa4cc` or `DIRTY`; `guidance`/`label` passing; clean/mergeable
  `MERGEABLE`, `BEHIND` current `develop` `4e5cfcda` after `#281`; refresh/operator-smoke session
  in progress; waits on the operator live Docker fresh-worktree smoke).
- **Plan set drafted:** Plans 01–06, `COPY-PASTA.md`, and locked decisions 1–8 are on
  `llm/org-agent-sandbox` in draft PR `podverse/org-shared#180` (plan-only; keep draft, never
  merge).

### Next agent work

- **Plan 03:** complete — no implementation, documentation, or operator work remains. The
  OpenBao workstation-role plan set is archived under
  `.llm/plans/completed/openbao-workstation-roles/` and `#268` is closed unmerged; do not reopen it
  or recreate the retired shared `dev-sandbox` user.
- **Plan 04:** implemented in open draft PR `podverse/org-shared#221` (issue `#216`, head
  `7ccc13e`, `check` passing, `blocked` label, `mergeStateStatus` `DIRTY`/`CONFLICTING` against
  current `main` `b9f581e`) — do not start a fresh Prompt 04 branch or refresh it again from this
  plan-only PR. A conflict-resolution/cloud-rollout session is in progress and wording is aligned
  to the per-person `workstation-<handle>` / `org-sandbox-broker-<handle>` flow. No agent
  implementation work remains beyond that session; operator-only live cloud rollout/smoke
  verification remains the gate.
- **Plan 05:** implementation is merged (`podverse/bots#57`, `podverse/org-shared#318`); the paused
  branches are gone and `#211` is closed — do not resume them or run a fresh Prompt 05 branch. No
  agent implementation remains; MacBook Air operator verification in open `podverse/bots#55` is
  the remaining gate.
- **Plan 06 Phase 1:** core merged in `podverse/org-shared#315`; org-shared `main` is `b9f581e`
  (`#327`/`#329`/`#331`/`#336`/`#338` merged), and all sandbox worktrees were cleaned
  (`stoppedWorktrees` empty); `podverse/metaboost#273` is merged at `4e2ca39d`
  (`2026-12-30T23:21:19Z`, merge commit `5347c75d`), and `podverse/metaboost#281` synced the
  MetaBoost consumer `org-shared` pointer to `7de668c` on `develop` (`4e5cfcda`).
  `podverse/podverse#1231` remains draft at `9ed31c7ba` pinning `cdb524f2` (Podverse `develop`
  remains `14d25dcec`; no newer Podverse sync PR to `b9f581e` has merged or opened) and waits in
  its session on operator confirmation of the org-shared runtime delta (`#327`/`#329` plus
  `#331`/`#336`/`#338` through current `main` `b9f581e`) before ready/merge.
- **Plan 06 Phase 2:** cleanup PRs `podverse/podverse#1203` (open draft at `5cd5a487`; waits
  after `#1231`), `podverse/org-shared#194` (open draft at `ed5e2f76`; `BEHIND` current `main`
  `b9f581e`; refresh session in progress; waits after consumer merge state), and
  `podverse/metaboost#245` (open draft at `6e752a4d`; refreshed by merging current `develop`
  `5347c75d`; no longer `541aa4cc` or `DIRTY`, `guidance`/`label` passing, clean/mergeable
  `MERGEABLE`, `BEHIND` current `develop` `4e5cfcda` after `#281`; refresh/operator-smoke session
  in progress; waits on operator live Docker fresh-worktree smoke) remain pending; `#273` is no
  longer an open dependency. Do not start fresh cleanup work or merge them before the remaining
  consumer/smoke gates clear. Leave them untouched from this plan-only PR.
- No remaining implementation work on Plans 01–05; Plan 03 is complete. The plan set stays active
  until Plans 04–06 live verification and cleanup gates clear.

### Operator decisions

- None open. Plan 02 settled per-session proxy containers as ephemeral/removed by `down`, and maps
  the MQ example to the real in-network port (`podverse_local_mq:5672`, host `5684`). Plans 04–06
  proceed under the locked decisions in `00-INDEX.md`.
- **Resolved — OpenBao workstation-role alignment:** daily host helper/launcher use is the
  per-person `workstation-<handle>` user (or `org-sandbox-broker-<handle>` AppRole for broker
  flows), with `operator` admin/break-glass only. The canonical `dev-sandbox` policy lives in
  `k.podcastdj.com/scripts/openbao/policies/dev-sandbox.hcl` (read-only on
  `secret/data/dev/sandbox/*`). The legacy shared `dev-sandbox` userpass user was audited and
  retired; the policy remains for per-person `--dev-secrets` users and broker AppRoles. `#327`
  (`4c66220`), `#329` (`cdb524f2`), `#331` (`7de668c`, lifecycle metadata/cleanup policy), `#336`
  (`1517ddf`, stopped-worktree auto-cleanup), and `#338` (`b9f581e`, submodule gitfile/config
  protection) are merged on org-shared `main` `b9f581e`; `#268` closed unmerged with a completion
  comment, and the plan set is archived in `.llm/plans/completed/openbao-workstation-roles/`.

### Operator actions

- **Plan 04 live cloud rollout (`podverse/org-shared#221` / issue `#216`):** the draft PR is
  `DIRTY`/`CONFLICTING` against current `main` `b9f581e` with a conflict-resolution/cloud-rollout
  session in progress; publish the Plan 01
  `org-sandbox` and `org-sandbox-egress-proxy` images to a registry reachable by EC2; deploy the
  Coder OSS control plane (homelab/Tailscale `$0/mo` or `t4g.nano` ~`$3/mo`) and create the
  `agent-sandbox-aws-spot` template; apply `sandbox/cloud/coder-aws/bootstrap/` for the AWS Spot
  role and `$25/$50/$100` Budgets alerts; add Tailscale `tag:agent-sandbox` ACLs restricted only to
  OpenBao `dev-sandbox`; set `SANDBOX_CLOUD_BURST=1` and `SANDBOX_CLOUD_ADAPTER=coder` in
  `~/.config/podverse-org/workstation.env`; use the daily per-person `workstation-<handle>` OpenBao
  login (or `org-sandbox-broker-<handle>` AppRole) with the canonical read-only `dev-sandbox`
  policy; run the live smoke test in `sandbox/cloud/coder-aws/README.md` (`org-sandbox up ...
  --target cloud`, lint + unit tests via `exec`, idle auto-stop, clean `down`) and record evidence.
  Local Docker smoke/integration tests may also be run on a Docker-enabled host.
- **Plan 05 MacBook Air verification (`podverse/bots#55` / merged `podverse/bots#57`):** on the
  MacBook Air, build the Plan 01 base + egress proxy images and `python3 containers/botctl.py
  build`; apply one OpenBao policy per profile from
  `containers/openbao/bot-profile-policy.hcl.template` and store per-profile publisher material
  at `secret/bots/<profile>/runner`; follow `docs/bot-containers.md` migration per profile (pause
  host schedule, back up/sanitize state, keep `private-findings.md` on the publisher side, wrap
  schedules with `publisher-run`, install launchd); verify host/cross-volume isolation, blocked
  egress through the proxy, no publisher credentials in the model container, the isolation smoke
  test, and dry-run triage/passive PR-bot runs end to end; record evidence on open `#55`.
- **Plan 06 consumer verification and Phase 2 cleanup (`podverse/podverse#1231`, cleanup PRs
  `podverse#1203`, `podverse/org-shared#194`, `podverse/metaboost#245`):** the Phase 1
  feature-parity matrix live verification passed at MetaBoost `0607d582` against merged/pinned
  `org-shared` `3f4897a4`, the operator opened the Phase 2 host-npm cleanup gate on 2026-12-30,
  `podverse/metaboost#273` is merged at `4e2ca39d` (`2026-12-30T23:21:19Z`, merge commit
  `5347c75d`) after operator acceptance/merge, and `podverse/metaboost#281` synced the MetaBoost
  consumer `org-shared` pointer to `7de668c` on `develop` (`4e5cfcda`). Org-shared `main` is now
  `b9f581e` (`#327`/`#329`/`#331`/`#336`/`#338` merged); all sandbox worktrees were cleaned and
  `stoppedWorktrees` is empty. On a Docker-enabled host, confirm or live re-verify the org-shared
  runtime delta (`#327`/`#329` plus `#331` lifecycle metadata, `#336` stopped-worktree auto-cleanup,
  and `#338` submodule gitfile/config protection through current `main` `b9f581e`) in its session
  for `podverse/podverse#1231` head `9ed31c7ba` (pinning
  `cdb524f2`; container deps/dev stack, `test_deps`, API integration/unit/lint, Playwright E2E,
  `org-dev-env` lifecycle), record evidence/clear its blocked line, and pass operator confirmation
  before merging `#1231` when its gate clears. Podverse `develop` remains `14d25dcec` at
  `cdb524f2`; no newer Podverse sync PR to `b9f581e` has merged or opened. Run the Phase 2 cleanup
  verification fresh-worktree smoke on
  the Docker-enabled host (`make start_feature_worktree`/`make sandbox_deps`/`make sandbox_dev_up`/
  `make sandbox_dev_ports` plus `dev-env` `make
  check/install/up/seed/serve/status/down/wipe CONFIRM=1`) and confirm the macOS-native mobile
  standalone path (`npm run deps:init:native` / `mobile:ios`) remains host-only; then merge
  cleanup PRs in dependency order after their gates clear (`podverse#1203` after `#1231`,
  `metaboost#245` after the operator live Docker fresh-worktree smoke, and `org-shared#194` after
  the consumer merge state is confirmed).

### Open questions and blockers

- Plan 03 is complete: `#204` closed 2026-12-30 with the local harness lockdown/live verification
  gate recorded, OpenBao workstation-role alignment completed, and the `#268` plan set archived
  under `.llm/plans/completed/openbao-workstation-roles/`. No Plan 03 blocker or operator action
  remains.
- Plan 04 is implemented in open draft `podverse/org-shared#221` (head `7ccc13e`, `check`
  passing, `blocked` label, `mergeStateStatus` `DIRTY`/`CONFLICTING` against current `main`
  `b9f581e`), not a fresh Prompt 04 branch; a conflict-resolution/cloud-rollout session is in
  progress and wording is aligned to the per-person `workstation-<handle>` /
  `org-sandbox-broker-<handle>` flow. Operator-only live cloud rollout/smoke verification remains
  the rollout gate.
- Plan 05 implementation merged in `podverse/bots#57` (merge commit `c41f12c`) and
  `podverse/org-shared#318` (merge commit `deafcd6`); paused branches are gone and `#211` is
  closed. Only MacBook Air operator verification in open `podverse/bots#55` remains.
- Plan 06 Phase 1 core merged in `podverse/org-shared#315` (merge commit `3f4897a4`), org-shared
  `main` is `b9f581e` (`#327`/`#329`/`#331`/`#336`/`#338` merged), all sandbox worktrees were
  cleaned (`stoppedWorktrees` empty), and the Phase 1 feature-parity matrix passed
  in both repos. `podverse/metaboost#273` is merged at `4e2ca39d` (`2026-12-30T23:21:19Z`, merge
  commit `5347c75d`) after operator acceptance/merge; it is no longer an open dependency.
  `podverse/metaboost#281` synced the MetaBoost consumer `org-shared` pointer to `7de668c` on
  `develop` (`4e5cfcda`). `podverse/podverse#1231` remains draft at `9ed31c7ba` (cleanly merged
  `origin/develop` `14d25dcec`, podverse#1238; `org-shared` submodule pointer/HEAD verified at
  `cdb524f2`) and waits in its session on operator confirmation of the org-shared runtime delta
  (`#327`/`#329` plus `#331`/`#336`/`#338` through current `main` `b9f581e`) before ready/merge.
  Podverse `develop` remains `14d25dcec` at `cdb524f2`; no newer Podverse sync PR to `b9f581e`
  has merged or opened.
  Phase 2 cleanup drafts remain pending: `podverse/podverse#1203` (open draft at `5cd5a487`;
  `guidance`/`label` passing; after `#1231`), `podverse/org-shared#194` (open draft at `ed5e2f76`;
  `check` passing; `BEHIND` current `main` `b9f581e`; refresh session in progress; after consumer
  merge state), and `podverse/metaboost#245` (open draft at `6e752a4d`; refreshed by merging current
  `develop` `5347c75d`; no longer `541aa4cc` or `DIRTY`; `guidance`/`label` passing; clean/mergeable
  `MERGEABLE`, `BEHIND` current `develop` `4e5cfcda` after `#281`; refresh/operator-smoke session
  in progress; waits on operator live Docker fresh-worktree smoke). Leave them untouched from this
  plan-only PR.
- Keep plan-only PR `#180` draft until all plans are implemented, merged, and live-verified; never
  merge it. At the handoff update (2026-12-31), GitHub reports `MERGEABLE` (`BEHIND` while draft);
  re-check `gh pr checks` at the pushed head.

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

| Plan | File | Scope | Depends on | Status |
| ---- | ---- | ----- | ---------- | ------ |
| 01 | `01-sandbox-image-and-egress-proxy.md` | Hardened org OCI sandbox image, optional `.devcontainer/`, local egress allowlist proxy, `--allow-domain` | None | Merged (`#184`, closing `#182`) |
| 02 | `02-host-launcher-env-and-openbao.md` | Host launcher (`org-sandbox`), slot + materialized `.env`, tiered OpenBao `dev-sandbox` policy + RAM injection, `podverse-agent-<handle>` token injection, Docker network wiring | Plan 01 merged | Merged (`#190`, issue `#189`); OpenBao workstation-role alignment completed (`#327` `4c66220`, `#329` `cdb524f2`; plan-only `#268` closed unmerged, plan set archived under `.llm/plans/completed/openbao-workstation-roles/`; legacy shared `dev-sandbox` user retired) |
| 03 | `03-consumer-adoption-and-policy.md` | `podverse` + `metaboost` adoption, update `agent-github-identity/SKILL.md`, org-wide enforcement policy, GitHub noreply email guidance, final local harness inventory/admin-credential lockdown and live verification gate (Mitch's workstation) | Plan 02 merged + operator OpenBao `dev-sandbox` policy created + `podverse-agent-mitch` App rollout complete for final gate | Complete (2026-12-30): policy/consumer adoption merged (`#205`, `#1205`, `#249`, `#210`); docs/lifecycle cleanup merged (`#327` `4c66220`, `#329` `cdb524f2`, `#331` `7de668c`, `#336` `1517ddf`, `#338` `b9f581e`; `main` `b9f581e`, all sandbox worktrees cleaned and `stoppedWorktrees` empty); final lockdown/live verification gate evidence in `#204`, closed 2026-12-30; OpenBao workstation-role plan set archived under `.llm/plans/completed/openbao-workstation-roles/` (`#268` closed unmerged) |
| 04 | `04-local-first-cloud-burst.md` | Local-first capacity routing, provider-agnostic cloud adapter, Coder OSS + AWS EC2 Spot reference template, Tailscale + OpenBao wiring, idle auto-stop & budget guardrails | Plan 03 merged | Implemented in open draft PR `#221` (issue `#216`, head `7ccc13e`, `check` passing, `blocked` label, `mergeStateStatus` `DIRTY`/`CONFLICTING` against current `main` `b9f581e`; conflict-resolution/cloud-rollout session in progress); wording aligned; operator-only live cloud rollout/smoke verification remains the rollout gate |
| 05 | `05-macbook-air-bot-isolation.md` | Containerize `podverse/bots` Hermes/PR-bot/triage runners on MacBook Air with per-bot containers, egress proxy, and per-bot OpenBao policies | Plan 01 & Plan 02 merged | Merged (`podverse/bots#57`, `org-shared#318`, closing `#211`); awaiting MacBook Air operator verification in open `podverse/bots#55` |
| 06 | `06-containerized-human-dev-flow-and-host-npm-retirement.md` | Containerized normal human dev flow in `org-sandbox` for `podverse` + `metaboost` (dev/watch stacks, host-browser slot ports, `org-dev-env`, tests, container-owned Linux `node_modules`), $0 single-flight host mobile lock (concurrency = 1) around Podverse local mobile dev/Maestro scripts, then retire Mac-host npm/lockfile workaround docs/scripts/skills once the parity matrix passes | Plan 02 & Plan 03 merged; cleanup phase gated on Plan 06 feature-parity matrix pass | Phase 1 core merged (`#315`, `3f4897a4`); org-shared `main` is `b9f581e` (`#327`/`#329`/`#331`/`#336`/`#338` merged; lifecycle metadata, stopped-worktree auto-cleanup, submodule gitfile/config protection); all sandbox worktrees were cleaned (`stoppedWorktrees` empty); Phase 1 matrix live-verified in both repos and operator opened Phase 2 gate 2026-12-30; MetaBoost `#273` merged at `4e2ca39d` (`2026-12-30T23:21:19Z`, merge commit `5347c75d`) and `#281` synced MetaBoost `develop` to `7de668c` (`4e5cfcda`), so it is no longer an open dependency; Podverse `#1231` remains draft at `9ed31c7ba` pinning `cdb524f2` (no newer Podverse sync PR to `b9f581e`; `develop` remains `14d25dcec`) and waits in its session on operator confirmation of the org-shared runtime delta (`#327`/`#329` plus `#331`/`#336`/`#338` through current `main` `b9f581e`); Phase 2 cleanup PRs `podverse#1203` (after `#1231`), `org-shared#194` (`BEHIND` current `main` `b9f581e`; refresh session in progress; after consumer merge state), and `metaboost#245` (open draft at `6e752a4d`; refreshed by merging `5347c75d`; no longer `541aa4cc` or `DIRTY`; `guidance`/`label` passing; clean/mergeable, `BEHIND` current `develop` `4e5cfcda` after `#281`; refresh/operator-smoke session in progress; waits on operator live Docker fresh-worktree smoke) remain pending |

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
