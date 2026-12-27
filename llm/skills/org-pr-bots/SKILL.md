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
    (`podverse/metaboost`, `podverse/metaboost-registry`,
    `v4v-io/metaboost-registry`, `v4v-io/metaboost.cc`).
  - **Podverse bots** space (`podverse-<role>` profiles): Podverse and all other
    org-wide nextgen repositories (`podverse/podverse`, `podverse/org-shared`,
    `podverse/bots`, `podverse/partytime`, `podverse/renovate-config`,
    `podverse/k.podcastdj.com`, `podverse/pv-nixos-flake`, `v4v-io/v4v.io`).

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
- **Throttling:** At most **3 open PRs per bot per repository**. When a repo is
  at cap for a bot, that bot skips opening new PRs for that repo until earlier
  PRs are merged or closed (deduped issues and private security escalations may
  still be filed).

## Safety and least-privilege boundaries

- Bots run in isolated scratch clones/worktrees that are discarded after each
  run; they never mutate the read-only checkouts used by triage bots.
- The model never holds GitHub App private keys or runs `git push` / `gh`
  directly. Deterministic publish scripts validate the diff, run checks and
  redaction scans, mint short-lived `ghs_` installation tokens from OpenBao-backed
  App keys (`secret/bots/air`), push a `bot/<role>/<slug>` branch, and open the
  PR or issue.
- Protected branches (`main`, `develop`, `staging`, default branches) remain
  enforced by GitHub Rulesets; bots never merge PRs.
- Operator readability and zero functional/performance regressions are mandatory:
  do not over-abstract, do not introduce speculative indirection, and abort if
  checks fail.

## New repository onboarding (forward-thinking)

Whenever a new nextgen repository is added to the Podverse or `v4v-io`
organization:

1. Add the repository and its protected branches to
   `org-shared/docs/BRANCH-PROTECTION.md`.
2. Install the applicable passive PR-bot GitHub App(s) on the new repository.
3. Add the repository entry (default branch, check commands, excluded paths,
   public/private flag, and space routing: MetaBoost vs Podverse) to the
   operator's passive-bot site inventory on the runner machine and update the
   example inventory in `podverse/bots`.
4. Do not enroll archived or legacy v4 repositories.
