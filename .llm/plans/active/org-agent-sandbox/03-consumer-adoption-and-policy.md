# Plan 03: Consumer Adoption (`podverse`, `metaboost`) & Org-Wide Policy Enforcement

> **Status:** Complete (2026-12-30). Policy and consumer adoption merged
> (`podverse/org-shared#205`, `podverse/podverse#1205`, `podverse/metaboost#249`,
> `podverse/org-shared#210`). Final local coding-harness lockdown and live verification gate
> completed with sanitized per-harness evidence in `podverse/org-shared#204`, closed 2026-12-30.
> OpenBao workstation-role alignment completed: plan-only `podverse/org-shared#268` closed without
> merge with a completion comment, and the plan set was moved to
> `.llm/plans/completed/openbao-workstation-roles/`. Daily host helper/launcher use is the
> per-person `workstation-<handle>` user (or `org-sandbox-broker-<handle>` AppRole for broker
> flows) with `operator` admin/break-glass only; the canonical read-only `dev-sandbox` policy
> remains and the legacy shared `dev-sandbox` userpass user was retired. Plan 03 docs cleanup
> merged in `#327` (`4c66220`) and `#329` (`cdb524f2`), and `#331` (`7de668c`) merged on
> org-shared `main`.

> Normal human app development inside `org-sandbox` containers (beyond agent coding) and the final
> retirement of the Mac-host npm/lockfile workaround are defined in Plan 06.

## Goal

Adopt the containerized agent sandbox across `podverse` and `metaboost`, update org-wide skills and
documentation to supersede the separate macOS OS-user setup from `#179`, establish the org-wide
enforcement policy (including the three-lane mobile testing model in `00-INDEX.md` decision 8:
BrowserStack is CI/`--local-opt-in` only, never the workstation or repo default), and close the
final local coding-harness admin-credential path on Mitch's workstation so every local agent
harness is forced through `org-sandbox` with the short-lived non-bypass Podverse Agent Mitch
(`podverse-agent-mitch`) identity.

## Target Repositories

1. `podverse/org-shared` (branch: `docs/org-sandbox-policy`)
2. `podverse/podverse` (branch: `chore/adopt-org-agent-sandbox`)
3. `podverse/metaboost` (branch: `chore/adopt-org-agent-sandbox`)

## Deliverables

1. **Update `org-shared` policy, skills, and docs:**
   - Update `llm/skills/agent-github-identity/SKILL.md`:
     - Promote the Docker container sandbox (`org-sandbox`) as the primary local isolation standard,
       replacing the "separate macOS OS user" instructions from `#179`.
     - Keep all per-operator `podverse-agent-<handle>` App, OpenBao, and GitHub Ruleset verification
       steps intact.
   - Add `docs/AGENT-SANDBOX.md` and `llm/skills/org-agent-sandbox/SKILL.md`:
     - Org-wide standard: all interactive coding agents run inside `org-sandbox` containers by
       default across nextgen repos.
     - Explicit **three-lane mobile testing policy** (mirroring `00-INDEX.md` decision 8):
       - **Lane A — Linux `org-sandbox` containers (all agents and non-native dev):** editing
         `apps/mobile`, lint, type-check, Jest unit/repository tests, and Maestro YAML edits—zero
         simulator/BrowserStack contention.
       - **Lane B — macOS host simulators/emulators/devices (default for interactive mobile dev):**
         running/debugging the mobile app interactively, Apple Watch, CarPlay, Android Auto, and
         all native work, plus fast native inner-loop debugging. Host mobile concurrency is 1,
         enforced by the Plan 06 single-flight host mobile lock around Podverse local mobile
         dev/Maestro scripts.
       - **Lane C — BrowserStack (CI + explicit `--local-opt-in` real-device checks only):**
         BrowserStack is **not** the workstation or repo default for mobile dev. BrowserStack Open
         Source has 5 parallel sessions; Podverse Nightly E2E (`nightly-e2e.yml`) uses 4 (2 iOS + 2
         Android shards), leaving 1 reserved for explicit `--local-opt-in` runs; `on-demand-e2e.yml`
         stays on BrowserStack CI. BrowserStack does not cover Apple Watch, CarPlay, Android Auto,
         or fast native inner-loop debugging.
     - Git email privacy recommendation: advise contributors to enable GitHub's **"Keep my email
       addresses private"** (`<id>+<username>@users.noreply.github.com`) in host `git config`.
     - Third-party RSS feed fixture workflow and `--allow-domain` approval rule.
   - Update `docs/WORKTREE-ISOLATION.md` to reference `org-sandbox` and container-side slot DNS
     hostnames.

2. **Consumer wiring in `podverse` and `metaboost`:**
   - Sync `org-shared` submodule pointer (or rely on automated submodule sync after `org-shared` PR
     merges).
   - Add repo-level `.devcontainer/devcontainer.json` (thin wrapper referencing the `org-shared`
     sandbox image) and a repo sandbox manifest (`sandbox.config.json` or Make targets:
     `make sandbox_up`, `make sandbox_exec`, `make sandbox_down`, `make sandbox_refresh_env`) so
     `org-sandbox` knows each repo's Docker network, backing service hostnames, and materialized
     `.env` paths.
   - Verify no scripts in `scripts/local-env/` assume symlinks into `~/.config/<repo>/` when running
     in sandbox mode.

3. **End-to-end verification in both repos:**
   - Launch `org-sandbox` on a sibling worktree of `podverse` and `metaboost`.
   - Verify inside the container:
     - `lint`, `type-check`, and targeted unit tests pass.
     - Headless Playwright E2E spec runs against the assigned slot's backing services.
     - Host `~/.config/podverse/v4-database-url`, `~/.ssh`, and personal `gh` config are
       unreachable.
     - Feature-branch push via the injected `podverse-agent-<handle>` token succeeds, while direct
       push to `develop`/`main` is rejected by GitHub Rulesets.

4. **Final local coding-harness admin-credential lockdown (operator workstation; run only after
   the container transition and Podverse Agent Mitch `podverse-agent-<handle>` /
   `podverse-agent-mitch` GitHub App rollout are complete):**
   - This is the final step and completion gate, not documentation-only. Do not consider the local
     agent rollout complete until every harness is locked down and the live verification below
     passes.
   - **Inventory every local coding harness and host credential/config path:** enumerate all coding
     harnesses installed locally on Mitch's computer—including OpenCode, Cursor (IDE and CLI), and
     any other local CLI/IDE agent harness—and record each harness's install/binary path,
     config/state/auth paths, and any host credential it can read or mint (for example
     `~/.config/opencode`, `~/.local/share/opencode`, `~/.cursor`, editor/IDE settings, CLI env
     files, shell profiles, launchd/IDE launch environments, and adjacent tools such as `gh`, `git`,
     `ssh`, OpenBao CLI, and macOS Keychain items reachable by agent-spawned processes). Keep the
     inventory as a sanitized checklist in the issue/verification report; never commit secret
     values.
   - **Force all agent work through `org-sandbox`:**
     - Disable or replace the direct host launch/auth path for each inventoried harness (wrapper or
       harness config that refuses to run an agent outside `org-sandbox` and instead launches
       `org-sandbox` for the bound worktree). The old direct launch path must be closed for every
       harness, including IDE-integrated agents and "just open a terminal and run the agent"
       paths.
     - Configure every harness to use only the host-minted, short-lived (1-hour) non-bypass
       `podverse-agent-mitch` `ghs_` token injected by `org-sandbox`; the App private key, OpenBao
       admin/operator token, and `podverse-alpha-deploy` remain unreachable from harnesses and
       containers.
   - **Disable/remove host admin-credential paths from harness reach:** remove or disable host
     paths that would let an agent authenticate or execute as Mitch's full human/admin account:
     personal `gh` auth and tokens (`~/.config/gh/hosts.yml`, `GH_TOKEN`/`GITHUB_TOKEN` in shell or
     launch environments), personal SSH keys/agent forwarding (`~/.ssh`, `SSH_AUTH_SOCK`),
     personal git credentials/credential helpers (`~/.gitconfig` credential sections,
     `~/.git-credentials`, Keychain git entries), OpenBao admin/root tokens and CLI config/token
     files, and any cloud/kube/other admin credentials reachable by harness processes. Ensure these
     paths are not mounted, exported, or otherwise readable by harnesses or sandbox containers.
   - **Retain human-only break-glass:** keep a documented recovery mechanism for Mitch that only he
     can activate interactively (for example a locked password manager/Keychain item or a
     physically gated local credential) and is not present in shell env, launch config, harness
     config, or container mounts. Document how to activate it for emergency human admin work and
     how to remove/relock it immediately afterward. It must not be usable by or readable to any agent
     harness.
   - **Live verification gate (blocking completion; record per-harness pass/fail evidence in the
     implementation issue/PR without secrets):**
     - For every inventoried harness: prove it cannot read or authenticate with host personal
       `gh`/SSH/git/OpenBao admin credentials, cannot see/use Mitch's human/admin tokens or config,
       and any attempt to launch directly outside `org-sandbox` is refused or fails closed.
     - Prove each harness cannot perform admin-only actions or bypass GitHub Rulesets: admin-only
       API/GitHub operations fail as `podverse-agent-mitch`; direct push to protected branches
       (`develop`/`main`) is rejected by Rulesets; no `podverse-alpha-deploy`, bypass actor, or
       admin credential is available.
     - Prove every harness's agent work actually runs through `org-sandbox` and authenticates only
       with the short-lived non-bypass `podverse-agent-mitch` token (check token identity/expiry and
       absence of App private key/OpenBao token inside the container).
     - Prove normal feature-branch work succeeds via Podverse Agent Mitch: in a sibling worktree,
       create a change, commit with the operator's configured author identity, push a feature
       branch with the Agent Mitch token, open/update a PR as a non-admin, and run lint/tests.
     - Confirm the old direct host launch/auth path is closed and human-only break-glass remains
       accessible to Mitch but unreachable from every harness and container.

## Verification

- Open separate PRs in `org-shared`, `podverse`, and `metaboost` (each linked to its GitHub issue).
- Run each repo's standard lint/check suite before marking ready.
- Complete the Plan 03 final local harness lockdown and record live verification evidence for every
  inventoried harness (direct launch/auth closed; host admin credentials unreachable; admin actions
  and Ruleset bypass rejected; short-lived non-bypass `podverse-agent-mitch` token used inside
  `org-sandbox`; feature-branch commit/push/PR work succeeds; human-only break-glass confirmed).
  Live operator verification is the completion gate for this plan and the overall plan set; it does
  not block updating/merging the earlier plan documentation and implementation work. Passed
  2026-12-30; sanitized evidence recorded in `podverse/org-shared#204` (closed 2026-12-30).
