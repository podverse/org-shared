# 10: Triage MetaBoost guidance

## Goal

Triage MetaBoost repo-only guidance with the plan 08 method: about 31 rules and 80 skills that
are not symlinks, plus `AGENTS.md` (33.5 KB, the largest single always-on file in the org),
`.cursorrules`, and `.cursor/prompts/`.

## MetaBoost-specific notes

- `AGENTS.md` is 33.5 KB and always-on. It holds a large "when to use which skill" table and
  test tier details. Brutal note: a table that routes to skills duplicates the skill
  descriptions and costs about 8k tokens per turn. The skill descriptions should do the
  routing; `AGENTS.md` should drop to the core budget from plan 03.
- Many small style skills (`avoid-line-height`, `avoid-wrapper-elements`,
  `catch-unused-error`, `avoid-unused-props-vars`, `focus-outline-visible`) are likely lint
  rules (plan 05), merges, or deletions.
- MetaBoost and Podverse have near-duplicate repo-only skills (`api`, `web`, `e2e-*`,
  `build-order`, `k8s`). Where the content is truly the same, move it to org-shared instead of
  keeping two copies. Where it differs, keep it repo-only and trim.
- `plan-execution-completion-tracking` and `plan-files-convention` follow plan 07's planning
  decisions.

## Method and git

Same batches as plan 09: one question per batch. Follow **Git for this set** in `00-INDEX.md`.
Commit and push MetaBoost `llm/org-agent-efficiency` into `develop`. Do not open another
pull request. Do not merge.

## Decision log

Before this plan is done, append every noteworthy decision to
`docs/llm/AGENT-EFFICIENCY-DECISIONS.md`. Include decisions the agent made without asking.
Each entry records the decision, the alternative, why, and who decided (operator or agent).
Leave earlier entries as they were written.

## Done when

Every MetaBoost item has an approved action, applied. `RESULTS.md` changes log updated.
