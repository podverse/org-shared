# Org-wide C4 architecture diagrams (LikeC4)

This plan establishes interactive, multi-level C4 architecture maps across Podverse organization
**next-gen** repositories using **LikeC4** (`*.c4` plain-text DSL in git), plus a passive bot
check to keep them accurate over time. Legacy v4 repositories are explicitly out of scope.

## Decisions

- **Tooling:** **LikeC4** (C4 model: System Context → Container → Component). One shared model per
  repo so zoom levels never drift out of sync, with a clickable drill-down web viewer.
- **Public vs. private split:**
  - **Public (`podverse/org-shared/docs/architecture/`):** Org-wide Level 1 map of next-gen
    systems + Level 2/3 drill-down of the **Local Dev & Agent Sandbox** process. Published to
    **GitHub Pages** for `podverse/org-shared`. Follows `public-repo-no-secrets` strictly (no
    secrets, private IPs, or sensitive host details).
  - **Private (`podverse/k.podcastdj.com/docs/architecture/`):** Environment, domain, network,
    k3s, Argo CD, OpenBao, Tailscale, and Cloudflare maps for live infrastructure. Stays
    **private** (never published to public GitHub Pages); viewed locally via `npx likec4 start`
    (with an optional Tailscale-only internal URL later).
- **Detail boundary (chunking best practice):**
  - **Level 1 (System Context):** ~8–12 boxes showing major actors, systems, and boundaries.
  - **Level 2 (Containers / Processes / Deployables):** Click any Level 1 system to see its
    processes, services, and data/auth connections.
  - **Level 3 (Components / Key Flows):** Only for high-complexity or security-critical
    subsystems (for example token/auth boundaries or ingress/egress routing).
  - **No Level 4 (Code):** Never diagram individual files or functions.
- **Scope:** Next-gen Podverse org repos only (`org-shared`, `podverse`, `metaboost`,
  `k.podcastdj.com`, `pv-nixos-flake`, `bots`, `partytime`, `podverse-ansible`,
  `metaboost.cc`, `metaboost-registry`). Exclude v4 legacy repos.
- **Organic maintenance:** Keep diagrams at Levels 1–2 (and selective Level 3) so they change
  slowly, and add a periodic passive PR-bot check (`podverse/bots`) that validates `.c4` models
  and opens small, reviewable `bot/...` PRs when real drift is detected.

## Plans

| Plan | Repo | Branch | Depends on |
| --- | --- | --- | --- |
| [01](01-org-shared-likec4-and-dev-process.md) | `podverse/org-shared` | `feature/likec4-org-architecture` | none |
| [02](02-k-podcastdj-private-infra-diagrams.md) | `podverse/k.podcastdj.com` | `feature/likec4-infra-architecture` | none (can run in parallel with 01) |
| [03](03-passive-architecture-drift-bot.md) | `podverse/bots` | `feature/architecture-drift-bot` | Plans 01 and 02 merged |

## Clean branches and cross-repo prompts

Follow `AGENTS.md` and `branch-naming`. Never edit a primary checkout. Cross-repo prompts read
their plan file from this draft PR branch via `gh api`. Host operator commands must be Fish-safe,
use concrete values, include an explicit `cd` when targeting another checkout, and give the full
wrapped `github-app-command.py` command for any host GitHub network operation.
