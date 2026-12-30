---
name: abccomplete
description: Read when the operator explicitly invokes abccomplete.
metadata:
  opencode/autoinvoke: false
disable-model-invocation: true
---

# `abccomplete`

There is no repo word. The session is this chat. Do not ask which checkout.

Say whether this chat is complete and safe to archive. When it is, that is the whole reply.
When it is not, name the next step. Do not start that step, and do not archive the chat.
Archiving stays with the operator.

## What to check

Read this chat. Then check the working trees and pull requests it touched, with read-only
git and gh. Trust those over memory. This skill stays read-only; it reports a fixable
failure as the next step, not something to fix or archive over.

The chat is complete and safe to archive only when all of these are true:

- Every request in this chat is answered, or its change is on a merged pull request or
  already on the trunk.
- No edit from this chat is uncommitted, or committed and not pushed.
- No question this chat asked is still waiting on the operator.
- No operator step this chat handed over is still undone. A merge, an install, or a
  command block counts until this chat shows it was done.
- No PR this chat owns has a failing agent-fixable check or an unrun required guidance
  check after a guidance edit. Inspect with `gh pr checks` / `gh pr view --json
  statusCheckRollup`. Pending CI or operator-only checks are named with exact follow-up in
  the handoff or blocked line.
- Every remaining operator step, decision, blocker, and open question is recorded in the
  PR body or plan handoff, not only in this chat; plan-only draft PRs remain draft.
- No worktree this chat touched has uncommitted, untracked, or unpushed work.

## When it is not

Lead with that it is not complete. Then the next step, and any later steps in order.
Include the command or the pull request link. Name the terminal tab when the command has
one. Commands the operator pastes are fish-safe.

Point at an earlier message only as a reminder. The reply still has to stand alone.

## When it is

Say that it is complete and safe to archive. One or two sentences. Do not restate the
work, and do not add a next step.
