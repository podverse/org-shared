---
name: hermes-one-job
description: Use when creating or editing a Hermes agent job. One profile and one Element room per job.
---

# One job per room

Each job gets its own Hermes profile, its own Element room, and its own directory
on the computer that runs it. The triage job only triages alerts. The alpha
listener job only runs the simulated listeners. Do not add one job's work to
another profile.

The room is a Matrix room in Element. The space names the app. The room title is
the job. A profile name stays prefixed with the app, because a profile is not
inside a space.

## Bot host and operator boundary

Hermes runs on the dedicated bot host (Air), not on the operator workstation. Coding agents
never SSH to the bot host or hold its credentials. Operators interact with jobs through their
Matrix/Element rooms; agents propose reviewed changes through repo PRs and hand maintenance
commands to the operator. Repeatable maintenance uses narrow reviewed scripts, not ad hoc SSH.

## Space routing for org-wide bots

There is no separate Org bots space:

- MetaBoost jobs (including MetaBoost repos such as `podverse/metaboost` and
  `podverse/metaboost-registry`) run under `metaboost-*` profiles and report to
  the **MetaBoost bots** space.
- Podverse and all other org-wide jobs (including `podverse/podverse`,
  `podverse/org-shared`, `podverse/bots`, `podverse/partytime`,
  `podverse/renovate-config`, `podverse/k.podcastdj.com`, and
  `podverse/pv-nixos-flake`) run under `podverse-*` profiles and report to the
  **Podverse bots** space. PR-bot writes still require verified server-side
  branch protection for every repository, including private repositories.

Each distinct bot role gets its own room in the applicable space and its own
Hermes profile. Do not merge two roles into one room or profile.

## Read-only bots vs PR-authoring bots

- **Read-only triage and observer bots** never edit files, run git writes, push
  branches, or open pull requests. Their repo checkouts on the runner machine
  stay read-only.
- **Scoped PR-authoring maintenance bots** (see `org-pr-bots`) run against an
  isolated scratch clone/worktree per run, never touch the read-only checkouts
  used by triage bots, never push to protected branches, never merge, and open
  only ready-for-review pull requests after deterministic checks pass (or a
  GitHub issue when operator input is needed).

When the reply tells the operator to add a job, give the room title and the
profile name.

## Scripts stay at the copied version

The runner files on that computer are the version that runs. A schedule does not
download or replace them from GitHub.

When a reviewed change to those files is on the branch the job was set up from,
the operator replaces those files and leaves the state file in place. That
replace is not part of the schedule. A local edit, such as a paused account, is
replaced only when the operator intends that.
