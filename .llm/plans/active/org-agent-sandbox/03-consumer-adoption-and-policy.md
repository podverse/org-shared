# Plan 03: Consumer Adoption (`podverse`, `metaboost`) & Org-Wide Policy Enforcement

## Goal

Adopt the containerized agent sandbox across `podverse` and `metaboost`, update org-wide skills and
documentation to supersede the separate macOS OS-user setup from `#179`, and establish the
org-wide enforcement policy (including the narrow macOS-native mobile simulator exception).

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
     - Explicit exception table: macOS-native Xcode / iOS Simulator / local Maestro E2E runs stay on
       the macOS host (or BrowserStack cloud); editing `apps/mobile` and running lint/type-check/Jest
       still happens inside the container.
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

## Verification

- Open separate PRs in `org-shared`, `podverse`, and `metaboost` (each linked to its GitHub issue).
- Run each repo's standard lint/check suite before marking ready.
