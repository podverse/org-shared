---
name: org-pr-bots
description: Use when building, updating, or onboarding repos for passive PR-authoring maintenance bots across Podverse org nextgen repositories.
---

# Passive PR-authoring maintenance bots

Passive maintenance bots scan Podverse organization nextgen repositories throughout
the day and open small, focused, ready-for-review pull requests (or GitHub issues
when operator input is needed). Their primary goal is to keep repositories tidy,
DRY, secure, well-documented, and friendly for human operators to read and work
with—without sacrificing application performance or changing functionality.

## Model and runtime

- Default model: **DeepSeek V4.1 Flash 1214** (`opencode-go/deepseek-v4.1-flash`),
  matching the org's other Hermes bots and plan-runner defaults.
- Runtime: Hermes Agent, following `hermes-one-job` (one Hermes profile, one
  Element room, and one job directory per role and space).
- Space routing:
  - **MetaBoost bots** space (`metaboost-<role>` profiles): MetaBoost repositories
    in the Podverse organization (`podverse/metaboost`,
    `podverse/metaboost-registry`).
  - **Podverse bots** space (`podverse-<role>` profiles): Podverse and all other
    org-wide nextgen repositories in the Podverse organization
    (`podverse/podverse`, `podverse/org-shared`, `podverse/bots`,
    `podverse/partytime`, `podverse/renovate-config`, `podverse/k.podcastdj.com`,
    `podverse/pv-nixos-flake`).

## Confidence routing and PR posture

- **Ready-for-review PRs only:** Bots never open draft pull requests. A bot opens
  a PR only when it is strongly confident the operator will want the change and
  every deterministic check (lint, type-check, targeted unit tests, redaction)
  passes.
- **Uncertain or design-tradeoff findings → GitHub Issue:** When a bot identifies
  a real problem worth resolving but is unsure what the operator prefers, it opens
  a GitHub issue with the explanation, proposed resolutions, and open questions
  instead of opening a PR.
- **Sensitive security findings → Private escalation:** Exploitable
  vulnerabilities, secret exposure, or sensitive findings on public repositories
  are never posted to a public PR or public issue. They stay in
  `private-findings.md` on the runner machine and alert the bot's Element room
  (or the app's General room for security notices per `podverse/bots` `docs/notices.md`).
- **Throttling:** By default at most **3 open bot PRs per repository across all
  roles** and **3 open PRs per bot role per repository**. See below for labels,
  counting, overrides, and quiet skips.

## Throttling, labels, and quiet skips

- **Labels:** Every bot PR carries `pr-bot` and `pr-bot:<role>` (for example
  `pr-bot:code-cleaner`). Label names are public and contain no machine, token,
  or secret data.
- **Counting:** Count an open bot PR repository-wide when it has the `pr-bot`
  label or a head branch matching a validated `bot/<role>/<slug>` branch, and
  per role when it has the `pr-bot:<role>` label or a head branch starting with
  `bot/<role>/`. A PR matching both label and branch counts once. Unrelated PRs
  are ignored even if the shared App authored them, and pre-label bot PRs still
  count through the branch-prefix fallback.
- **Caps and per-repo overrides:** The defaults are **3 open bot PRs per
  repository across all roles** and **3 per role per repository**. A site
  inventory repository entry can override each cap with `max_open_prs`
  (repository-wide) and `max_open_prs_per_role`. Both must be integers from `1`
  to `20`; booleans, non-integers, and out-of-range values are refused when the
  site file is validated.
- **Quiet cap skip:** After minting the installation token and before cloning or
  calling the model, the runner checks both caps. At either cap, the run exits 0
  with `SKIP_CAP`, records a safe `{at, repo, role, reason}` object in the state
  file's `last_skip` field without touching `last_failure`, advances repository
  rotation so other repositories are still scanned, and produces no failure
  record or room error. The publish layer rechecks both caps with the site
  overrides before push/create or label mutation; a cap race maps to the same
  quiet skip. A capped run does no clone, model call, issue, or PR for that
  repository.
- **Existing-branch skip:** After a model `pr` decision is validated and before
  applying the patch or running verification, the runner confirms the remote
  `bot/<role>/<slug>` branch does not already exist. If it exists, the run exits
  0 with `SKIP_BRANCH_EXISTS`, records `last_skip`, and advances rotation without
  applying the patch, running checks, pushing, or mutating labels. The publish
  layer keeps the branch-exists check as defense in depth.

## Safety and least-privilege boundaries

- Always-on runners use hardened per-bot containers built from the org OCI base
  image: non-root `bot` user, `--cap-drop=ALL`, `no-new-privileges`, read-only
  rootfs with tmpfs scratch, strict one-container-per-bot, dedicated named data
  volume, `--internal` network, and per-bot egress allowlist proxy. Never share a
  container, volume, network, or proxy between bot profiles.
- Follow the org minimum-permissions standard for the bot container and any helper
  containers/processes: never run the long-lived container as root or use root
  `docker exec`, and isolate any genuinely privileged one-off helper to an ephemeral
  minimal helper with only the required target resources, read-only rootfs,
  `--cap-drop=ALL` plus only needed capabilities, and `no-new-privileges`. Avoid
  over-engineering when no real security risk exists, but never silently broaden the
  sandbox. See
  [docs/AGENT-SANDBOX.md](/docs/AGENT-SANDBOX.md#minimum-permissions-standard).
- Never mount the host home, `~/.ssh`, `~/.config/*`, macOS Keychain,
  `/var/run/docker.sock`, or another bot's directory or findings. A bot cannot read
  another bot's `private-findings.md`.
- All outbound traffic goes through the per-bot egress allowlist proxy, restricted
  to the Matrix/Element homeserver, the configured LLM provider API, the GitHub API
  for read-only checks and deterministic publisher scripts, and package registries
  only when lint or unit tests need them. Arbitrary outbound domains are blocked by
  default.
- Bots run in isolated scratch clones/worktrees that are discarded after each
  run; they never mutate the read-only checkouts used by triage bots.
- Bot-host access is human-only: Hermes runs on Air, and coding agents never SSH to it or hold
  its credentials. Changes land through repo PRs and operator-run commands/scripts; Matrix is
  the chat interface.
- The model container never holds GitHub App private keys, OpenBao admin/operator
  tokens, `podverse-alpha-deploy` credentials, kubeconfig, or direct `git push` / `gh` write
  credentials; it receives only model-safe environment keys. Deterministic
  publish/triage wrappers run on the host scheduler or in a separate locked-down
  publisher container with a per-bot OpenBao policy scoped to
  `secret/data/bots/<profile>/*`. They validate the diff, run checks and redaction
  scans, mint short-lived 1-hour `ghs_` installation tokens, and push only a
  `bot/<role>/<slug>` branch to open the PR or issue. No bot can read another
  bot's OpenBao path or alpha-deploy secrets.
- Set per-container memory and CPU limits for host RAM, and run each bot through a
  `launchd` or Docker Compose lifecycle wrapper that restarts cleanly on reboot
  instead of an unconstrained login process. Keep the shared passive single-flight
  queue and model-budget state host-side across profiles. Migrate existing host
  profiles with the documented checklist so Matrix room state and active
  `private-findings.md` / `handoffs.md` survive the cutover, and disable the old
  unconstrained process only after the containerized run is verified.
- There is one private **Podverse PR-bot** GitHub App for the `podverse`
  organization, set to **Only on this account** and installed only on `podverse`
  repositories. The Podverse bots and MetaBoost bots Element spaces share this
  App and its credential set.
- Protected branches (`main`, `develop`, `staging`, default branches) remain
  enforced by GitHub Rulesets; bots never merge PRs. Only repositories with
  verified server-side Rulesets covering every protected/default branch with
  `deletion`, `non_fast_forward`, and `pull_request` requiring at least one
  approving review are eligible, and the PR-bot App integration must not be a
  bypass actor. Private repositories need the same protection: GitHub Free
  cannot add rulesets to private repos, so upgrade the organization plan (or
  make the repo public when appropriate) and add the rulesets; keep PR-bot
  writes off or fail-closed until protection exists. (See
  `org-shared/docs/BRANCH-PROTECTION.md`.)
- Operator readability and zero functional/performance regressions are mandatory:
  do not over-abstract, do not introduce speculative indirection, and abort if
  checks fail.

## New repository onboarding (forward-thinking)

Whenever a new nextgen repository is added to the `podverse` organization:

1. Add the repository and its protected branches to
   `org-shared/docs/BRANCH-PROTECTION.md`.
2. Before enrolling in passive PR bots, verify its active GitHub Rulesets cover
   every protected branch and the default branch with `deletion`,
   `non_fast_forward`, and `pull_request` requiring at least one approving
   review (plus required checks where configured), and confirm the PR-bot App
   integration is not a bypass actor. Private GitHub Free repositories cannot
   have rulesets: use a plan that supports private-repo rulesets (or make the
   repo public when appropriate) and add the same rulesets before granting
   write access.
3. Install the Podverse PR-bot GitHub App only after the server-side protection
   is verified and only on the intended repository. The shared App needs
   **Issues: write** to create and apply labels. Each enrolled repository needs
   the labels `pr-bot` and `pr-bot:<role>` for every enabled role; the publish
   layer creates missing labels on demand, or the operator can create them
   during onboarding.
4. Add the repository entry (default branch, check commands, excluded paths,
   `public` flag, space routing: MetaBoost vs Podverse, and optional
   `max_open_prs` / `max_open_prs_per_role` cap overrides when different from
   the defaults of `3`) to the operator's passive-bot site inventory on the
   runner machine and update the example inventory in `podverse/bots`.
5. Do not enroll repositories outside the `podverse` organization or archived or
   legacy v4 repositories.
