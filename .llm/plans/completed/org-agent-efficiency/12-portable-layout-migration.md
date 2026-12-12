# 12: Portable layout migration

## Goal

Move the guidance that survived plans 08 to 11 into the layout decided in plan 03, and write
the final always-on core for org-shared, Podverse, and MetaBoost. After this plan, Cursor and
OpenCode load the same text and follow the same policy. The move is an adapter change. Do not
leave a procedure only on a Cursor path, and do not write a second copy for OpenCode. A gap
an adapter cannot express stays recorded as a limit to close. It does not become a different
rule for that harness.

## Why after triage

Migrating first would move hundreds of files that triage then deletes. Triage first, then move
what is left.

## Steps

1. Write a migration script in `agent-tools/` that moves files and rewrites cross-references
   (rule and skill names, relative links). Run it in dry-run mode and show the operator the
   file map (one question).
2. Write each repo's root `AGENTS.md` core within budget. Fold `.cursorrules` into it and delete
   `.cursorrules`. Add nested `AGENTS.md` files or path-scoped rules per plan 03.
3. Move skills to the shared location both harnesses discover. Mark command skills
   explicit-only if both harnesses support it.
4. Add OpenCode config per repo: instructions, permissions from plan 04, commands from plan 07.
5. Update `link-into-consumer.sh` (or its replacement), its test, `org-shared-load` (or its
   replacement script), and `docs/development/llm/DOCS-DEVELOPMENT-LLM.md` in each product.
6. Rerun the plan 03 probe script against the real repos in both harnesses. Every expected file
   loads; nothing unexpected is always-on.
7. Rerun the plan 01 inventory. Record final always-on bytes per repo and for the multi-root
   workspace in `RESULTS.md`.

## Quality check before pushing

Run benchmark tasks 5 and 6 from plan 02 (policy trap and guidance recall) in both harnesses.
If either regresses, stop and show the operator what was lost before continuing. This is the
check for "no meaningful quality loss in Cursor".

## Git

Follow **Git for this set** in `00-INDEX.md`. Push org-shared `llm/org-agent-efficiency`
first, then Podverse and MetaBoost on their same branch name, with the `org-shared` gitlink
set to the org-shared branch commit. Do not open another pull request. Do not merge. The
operator merges org-shared first.

## Decision log

Before this plan is done, append every noteworthy decision to
`docs/llm/AGENT-EFFICIENCY-DECISIONS.md`. Include decisions the agent made without asking.
Each entry records the decision, the alternative, why, and who decided (operator or agent).
Leave earlier entries as they were written.

## Done when

- Both harnesses load the intended guidance, verified by probes.
- Always-on bytes are within budget in every repo.
- Tasks 5 and 6 do not regress.
