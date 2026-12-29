# 03 — Passive architecture-drift validation & PR bot

Implement after Plans 01 and 02 are merged, in `podverse/bots` on
`feature/architecture-drift-bot` in a sibling worktree from `origin/main`. Open a PR into `main`;
do not merge.

## Scope

Add a periodic passive maintenance job (weekly) following the `org-pr-bots` standard:

1. **Validate models:** Run `likec4 validate` on `podverse/org-shared/docs/architecture` and
   `podverse/k.podcastdj.com/docs/architecture`.
2. **Detect next-gen architecture drift:** Compare recent merged PRs across next-gen repos
   (`org-shared`, `k.podcastdj.com`, `pv-nixos-flake`, `podverse`, `metaboost`, `bots`) against
   the Level 1–2 (and selective Level 3) `.c4` models. Ignore v4 legacy repos and minor code
   changes.
3. **Propose small reviewable PRs:** When real drift is found (new/removed service, changed auth
   boundary, new domain/environment, changed sandbox/broker flow), open a focused `bot/docs/...`
   PR with `pr-bot` + `pr-bot:docs` labels in the owning repo (`org-shared` for public/dev
   diagrams, `k.podcastdj.com` for private infra diagrams). Never auto-merge and never copy
   private infra details into `org-shared`.

## Verification

- Run the repo's unit/config tests and `git diff --check`.
- Document operator rollout steps for enabling the scheduled job on the bot host.
