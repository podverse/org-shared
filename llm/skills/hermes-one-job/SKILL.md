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

## Container per bot

One job per room also means one hardened container per profile on the always-on
bot host:

- Each Hermes profile gets its own container built from the hardened org OCI base
  image: non-root `bot` user, dropped capabilities, `no-new-privileges`, and a
  read-only rootfs with tmpfs scratch. Give each profile its own dedicated data
  volume, `--internal` Docker network, and egress allowlist proxy. Never share a
  container, volume, network, or proxy between profiles.
- Follow the org minimum-permissions standard for the bot container and any helper
  containers/processes: never run the long-lived container as root or use root
  `docker exec`, and isolate any genuinely privileged one-off helper to an ephemeral
  minimal helper with only the required target resources, read-only rootfs,
  `--cap-drop=ALL` plus only needed capabilities, and `no-new-privileges`. Avoid
  over-engineering when no real security risk exists, but never silently broaden the
  sandbox. See
  [docs/AGENT-SANDBOX.md](/docs/AGENT-SANDBOX.md#minimum-permissions-standard).
- Never mount host home directories, `~/.ssh`, `~/.config/*`, macOS Keychain, or
  `/var/run/docker.sock`. A bot container cannot read another bot's volume,
  directory, or `private-findings.md`.
- All outbound traffic goes through the per-bot egress allowlist proxy, restricted
  to the Matrix/Element homeserver, the configured LLM provider API, the GitHub API
  for read-only checks and deterministic publisher scripts, and package registries
  only when lint or unit tests need them. Arbitrary outbound domains are blocked by
  default.
- Model containers never hold GitHub App private keys, OpenBao admin/operator
  tokens, `podverse-alpha-deploy` credentials, kubeconfig, or direct `git push` / `gh` write
  credentials. Deterministic publishing/triage runs on the host scheduler or in a
  separate locked-down publisher container with a per-bot OpenBao policy scoped to
  `secret/data/bots/<profile>/*`; other bot paths and alpha-deploy stay denied.
- Set per-container memory and CPU limits for the host's RAM, and use a `launchd`
  or Docker Compose lifecycle wrapper so containers restart cleanly on reboot
  instead of running as unconstrained login processes. Keep the shared passive
  single-flight queue and model-budget state host-side across profiles.
- Migrate existing host profiles with the documented checklist so Matrix room
  session state and active `private-findings.md` / `handoffs.md` are preserved.
  Disable the old unconstrained process only after the containerized schedule is
  verified.

## Scripts stay at the copied version

The runner files on that computer are the version that runs. A schedule does not
download or replace them from GitHub.

When a reviewed change to those files is on the branch the job was set up from,
the operator replaces those files and leaves the state file in place. That
replace is not part of the schedule. A local edit, such as a paused account, is
replaced only when the operator intends that.
