---
name: abcarchive
description: Read when the operator explicitly invokes @abcarchive to report whether this session is safe to archive.
metadata:
  opencode/autoinvoke: false
disable-model-invocation: true
---

# `abcarchive`

The question is about **this agent session**: is it safe to archive this session without losing
critical work? Answer it from this conversation and the files, branches, worktrees, and pull
requests the session owns.

Do not start new implementation work. Do not ask whether to archive; the operator asked
whether it is safe.

## When this runs

Run only when the operator explicitly invokes `@abcarchive`. Do not run at a completion
point, after finishing a plan or opening a pull request, or from another skill on your own.
Do not append the verdict to another prompt.

When invoked, give the verdict for **this agent session**, including outside a normal plan
implementation.

## Checkout

There is no repo word. Read and, when a note is needed, write only in the sibling worktree that
owns the session's work. Never write in the primary checkout. When this session touched more
than one checkout, name each one in the reply.

Follow **git-worktree-sibling**. A plan-only branch is `llm/<slug>` and opens a draft PR that
stays draft until the work is complete (root `AGENTS.md` draft-PR rule). Follow
**plan-completion** for completed plans and **documentation-conventions** for plan paths.

## Decide the state

Collect what is true now, not what an earlier step planned:

- The goals the operator set in this session, later scope changes, and operator answers.
- Plan sets created or edited here (`.llm/plans/active/<slug>/`), anything in
  `.artifacts/plan-runner/`, deferred entries, and open questions.
- Each worktree and branch this session touched: `git status --short`, unpushed commits
  (`git log @{u}..HEAD`), and open PRs (`gh pr list --head <branch> --state open` or
  `gh pr view`) with draft state, failing checks, and whether it can merge.
- Decisions or remaining work that exist only in this chat, not in plan files, code, commit
  messages, or PR text.

Classify the session:

1. **Complete** — every goal from this session is done and durable. Say so plainly.
   - If the only remaining steps belong to the operator or CI (review, merge, live
     verification) and the work is already committed, pushed, and recorded in a PR or plan,
     the session is safe to archive. Name those steps; they are not blocked agent work.
   - If any work from this session is uncommitted, untracked, or unpushed, it is not ready
     to archive. Report the exact paths and commits; `abcarchive` does not commit product
     work.
   - If plan files from completed work are still in `active/`, follow **plan-completion**
     when that is this session's work; otherwise name them.
2. **Incomplete and not blocked** — work remains that can be done now. Do not archive yet.
   Say what is left. Do not implement it in this turn unless the operator asks; this skill
   only answers the archive question and records blocked work.
3. **Partial and blocked** — some goals are done, but the rest cannot be completed at this
   time. Record the remainder as below. Once the deferred note is saved and pushed, the
   session is **safe to archive while blocked**; report it as blocked, not complete. Blocked
   means: an operator decision, secret, approval, device, or environment is needed; another
   PR, build, or release must land first; or a failing check needs a decision. Do not call
   the session complete just because the conversation is ending. If the state is unclear or
   the deferred note cannot be saved and pushed, it is not safe to archive; name the
   uncertainty.

## Record blocked work

Write the remainder to a deferred plan so a future session finds it after this chat is gone.
Once that note is committed and pushed, the deferred plan holds the work; the chat can be
archived even while the work is blocked. Use the existing convention under
`.llm/plans/active/`:

- Folder: `.llm/plans/active/<topic>-deferred/`. Reuse one that already covers this work.
  If the block is one step inside an existing active plan set, record it in that set instead
  of making a second folder.
- File: `00-SUMMARY.md`, matching the existing deferred folders.
- Include: the goal, what was completed (commit/PR/branch/plan path), the gap, why it waits,
  what must be true before it starts, the open questions or operator decisions, and the
  branches/PRs/paths a later planner needs. Keep facts, not a transcript.

Put the note where it will not be lost:

1. Find an open PR for this work: the current branch's PR, then any open PR named by this
   session's plan slug, issue, or branch. Prefer a draft PR that owns the plan set.
2. If an open **plan-only draft PR** owns this work, add or update the deferred plan file on
   that PR's branch in its worktree, commit only that note, and push to that branch. Do not
   open a second PR for the same note.
3. Otherwise create a sibling `llm/<slug>` worktree from `origin/develop` (or `origin/main`
   for org-shared) per **git-worktree-sibling**, add the deferred plan file there, commit,
   push, and open a draft PR into the repo's base (`develop`, or `main` when there is no
   `develop`). Use a slug such as `<topic>-deferred`. In the PR body, name the blocked work
   and link the session's work PR or branch when one exists.
4. If a non-plan open PR is the work's PR, add a short pointer comment on it naming the
   deferred plan path and its PR. Do not add the deferred plan file to a ready PR or to an
   implementation PR that will have plan files removed per **plan-completion** before it is
   marked ready.

Only these edits (and the **plan-completion** move for plans this session finished) are
authorized: add the deferred note and commit/push it in its worktree or update the existing
draft plan PR, and add the pointer comment when an open work PR exists. Do not edit product
code, run tests, merge, force-push, or push a protected branch. Leave unrelated dirty files
untouched.

When invoked explicitly, this skill reports only and records blocked work as above. It
never commits product work or pushes a branch.

## Reply

Lead with the verdict:

- **Complete — safe to archive.** Name the PR URL(s), commit(s), or archived plan path that
  hold the result, then any operator/CI steps left. Say explicitly when the session is safe
  to archive. If uncommitted or unpushed work blocks it, list that instead.
- **Blocked — safe to archive after recording.** State that the session is not complete but
  can be archived/closed while the work waits. Name what remains and why it is blocked, the
  deferred plan path, branch, and PR URL where the note was written, and what the operator or
  a future session must do to resume it.
- **Not safe to archive — work remains.** Use this only when work can be done now, when
  critical work is uncommitted, untracked, unpushed, or unrecorded, or when the state is
  unclear. Name what must happen before the session is safe to archive.

A safe-to-archive verdict ends this session's ownership of active work: remaining
unblocked follow-up belongs to a new session, and blocked work waits on the recorded plan,
PR, or operator step. Keep the verdict to a few sentences: the verdict, the links that hold
the work, and the remaining operator or CI steps.
