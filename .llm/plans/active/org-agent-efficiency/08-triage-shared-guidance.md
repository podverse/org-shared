# 08: Triage shared guidance (org-shared `llm/`)

## Goal

Apply the decisions from plans 03 to 07 to every shared rule, skill, and prompt under
`org-shared/llm/`, and triage what is left. Shared guidance goes first because Podverse and
MetaBoost load it through symlinks.

## Method

1. Rerun the plan 01 inventory. Generate one triage table per kind (rules, skills, prompts)
   with a proposed action per row:
   - **delete**: stale, one-off history, duplicated, enforced by a tool, or never loaded.
   - **lint/script**: already handled by plan 05, or a new script fits.
   - **path-scope**: needed only for certain files.
   - **skill**: needed only for certain tasks; give the skill a description that says when.
   - **merge**: overlaps another item; name the target.
   - **core**: belongs in the always-on core. This should be rare.
   - **keep as is**.
2. Each row has one line of reason. The agent decides from the inventory data and a skim of
   the file, not a deep rewrite.
3. Present the table in batches of about 15 rows, one question per batch. The operator
   approves, edits, or rejects rows.
4. Apply approved actions. Rewrite surviving skills to the format from plan 03: short
   `SKILL.md`, details in reference files, a description that names the situations to use it.
5. Update `link-into-consumer.sh` and its test if the shared file list changes.

## Brutal notes to weigh

- Rules that describe one past incident in detail ("a merge into partytime `develop`
  publishes...") are history, not guidance. Keep the instruction, drop the story.
- Guidance repeated in a rule, a skill, and `AGENTS.md` keeps one home.
- Rules that apply to one repo should not live in the shared tree.

## Git

Follow **Git for this set** in `00-INDEX.md`. Commit and push org-shared
`llm/org-agent-efficiency`. Do not open another pull request. Do not merge. A product gitlink
update, when a later plan needs these commits, goes on that product's
`llm/org-agent-efficiency` branch. Do not open a pointer-only pull request.

## Decision log

Before this plan is done, append every noteworthy decision to
`docs/llm/AGENT-EFFICIENCY-DECISIONS.md`. Include decisions the agent made without asking.
Each entry records the decision, the alternative, why, and who decided (operator or agent).
Leave earlier entries as they were written.

## Done when

- Every shared item has an approved action, applied.
- Changes log in `RESULTS.md` has before and after shared bytes, and always-on bytes for each
  product.
