---
name: plan-completion
description: When you finish a plan file in .llm/plans/active/, move it to completed/; move the whole set if it was the last plan.
---

# Plan Completion and Archiving

When you **finish executing** a plan file that lives in `.llm/plans/active/`, archive it (and
optionally its whole set) without asking the user.

## Automatic Move (Single Plan)

1. **After** you have finished executing a plan file (all steps done, verification complete), move
   that plan file from `active/` to `completed/`, preserving subdirectory structure.
2. **Do not ask** "Would you like me to mark this plan as completed?" — move it automatically.

Example:

```bash
mv .llm/plans/active/dependabot-prs/plan-pr-107.md \
   .llm/plans/completed/dependabot-prs/
```

## When It's the Last Plan in a Set — Move the Whole Set

A **set** is any group of plan files that belong together, for example:

- **Execution order**: Files listed in `migration-00-EXECUTION-ORDER.md`, `EXECUTION.md`, or similar.
- **Copy-pasta prompts**: All plans referenced by a `migration-COPY-PASTA.md` or `*-COPY-PASTA.md`.
- **Same feature directory**: All `.md` files under one `active/<feature>/` directory (e.g.
  `active/dependabot-prs/`, `active/bundle-optimizations/`).

If the plan you just finished is the **last** plan in that set (no other plan in the set remains in
`active/`), then move **all** plan files in that set from `active/<feature>/` to
`completed/<feature>/` in one go. Preserve the same directory structure under `completed/`.

How to tell it's the "last":

- You just completed the final step in an execution-order or copy-pasta list; or
- After moving the file you just completed, the same `active/<feature>/` directory would have no
  other plan files left (or only index/summary files that should move with the set).

When moving a set, move the entire directory so that `completed/<feature>/` contains the same
files that were under `active/<feature>/`.

Example (last plan in set — move whole directory):

```bash
mv .llm/plans/active/dependabot-prs .llm/plans/completed/
```

## Preserve Structure

Always keep the same relative path under `completed/` as under `active/`:

- `active/feature-name/01-part.md` → `completed/feature-name/01-part.md`
- `active/feature-name/subdir/02-part.md` → `completed/feature-name/subdir/02-part.md`

## Plan Files in a PR

A plan-only PR with no implementation work yet is a draft and is not merged until the work is
complete; it keeps its plan files. When a PR includes plan files together with the completed
work, the final ready-to-merge PR must not add or change those plan files. As the final step,
after the work is done and before marking the PR ready:

1. Move the plan files from `active/` to `completed/` as usual, then commit and push that
   completed state. This puts the completed plan in the branch history.
2. In a separate commit, delete the plan files from the working tree, and commit and push.
   They remain in history, but the final PR tree does not include plan files.
3. Then mark the PR ready (see the draft PR rule in the root `AGENTS.md`).

## Optional: Update References

If a master plan or index (e.g. `00-master-plan.md`, `00-SUMMARY.md`, or `.llm/LLM.md`) references the moved
plan(s) by path, update those references to point at `completed/` instead of `active/` where
appropriate.

## Summary

| Situation                       | Action                                                                                                                      |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Finished one plan in a set      | Move only that plan file to `completed/`                                                                                    |
| Finished the last plan in a set | Move the whole set (directory) to `completed/`                                                                              |
| PR includes plan files + work   | Push plans as `completed/`, then delete them from the tree in a second commit before marking the PR ready                   |
| Last plan in set (COPY-PASTA)   | End response with **all** cumulative operator verification commands for the whole set (see **response-ending-make-verify**) |
| Don't ask                       | Archive automatically after the plan is done                                                                                |

When the finished plan's work is committed, pushed, and on its pull request, update the PR
body's `## Handoff` so it shows what remains, if anything (write `none` when empty), then
say the work is committed, pushed, and on its pull request. Do not invoke any ABC skill
automatically; the operator uses its exact `@<id>` when needed.
