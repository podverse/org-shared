# 13: Guardrails

## Goal

Keep the guidance small and accurate after this initiative, with checks instead of discipline.

## Why

The current size came from many careful-seeming additions, each one small. Without a budget
check, the same thing happens again within months.

## Checks

1. **Always-on budget.** A script (reuse the plan 01 inventory) fails CI when a repo's
   always-on bytes exceed the budget from plan 03. Raising the budget is a deliberate edit in
   one place.
2. **Skill format.** Fails when a skill has no description, a description that does not say
   when to use it, a `SKILL.md` over a size limit without reference files, or a name that
   does not match its folder.
3. **Broken references.** Fails when guidance names a file, rule, or skill that does not exist.
4. **Lint overlap.** Warns when new guidance text matches a rule the linter enforces.
5. **History in guidance.** Warns on plan numbers, dates, "used to", "was removed" in
   guidance files.

Wire them into org-shared `check` and into each product's `lint` (so the `/test` gate covers
them).

## Authoring guide

Replace the `abcmemory` and `abcremember` instructions with a short guide (under about 2 KB,
in the skill, not always-on):

- Before adding guidance, ask: can a linter, script, hook, or test enforce this? If yes, do that
  instead.
- If it is needed only for some files, path-scope it. If only for some tasks, make it a skill.
- Always-on is for what nearly every task needs and no tool can enforce.
- Write the instruction, not the story of why it was added.

## Steps

Follow **Git for this set** in `00-INDEX.md`. Commit and push `llm/org-agent-efficiency` in
each repo the checks touch. Do not open another pull request. Do not merge. Run the checks
once against all repos to confirm they pass after plan 12.

## Decision log

Before this plan is done, append every noteworthy decision to
`docs/llm/AGENT-EFFICIENCY-DECISIONS.md`. Include decisions the agent made without asking.
Each entry records the decision, the alternative, why, and who decided (operator or agent).
Leave earlier entries as they were written.

## Done when

The checks run in CI for org-shared, Podverse, and MetaBoost and pass.
