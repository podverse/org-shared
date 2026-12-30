---
name: abcarchive
description: Read when the operator explicitly invokes abcarchive to check whether this session is ready to archive and archive it when ready.
metadata:
  opencode/autoinvoke: false
disable-model-invocation: true
---

# `abcarchive`

The question is about **this agent session**: is it ready to archive this session without
losing critical work? Answer it from this conversation and the files, branches, worktrees,
and pull requests the session owns.

Do not start new implementation work. This skill is read-only for repo and product work; its
only mutation is archiving this session when it is ready. If a fixable required check is
failing or a required guidance check was not run, the outcome is **Not ready to be archived**
and the reply names the fix; do not edit or fix it here.

## When this runs

Run only when the operator explicitly invokes `@abcarchive` in OpenCode or `/abcarchive` in
Cursor. Do not run at a completion point, after finishing a plan, or from another skill on
your own. Do not append a verdict to another prompt.

## Checkout

There is no repo word. Read only in the checkouts and worktrees the session owns. Never edit
a checkout. When this session touched more than one checkout, name each one in the reply.

## Decide the outcome

Collect what is true now, not what an earlier step planned:

- The goals the operator set in this session, later scope changes, and operator answers.
- Plan sets created or edited here (`.llm/plans/active/<slug>/`), anything in
  `.artifacts/plan-runner/`, deferred entries, and open questions.
- Each draft PR or plan this session owns: read its body `## Handoff` section (Done, Next
  agent work, Operator decisions, Operator actions, Open questions and blockers). Is the
  handoff current, complete enough for an `abcagentmanager` scan to classify it, and
  consistent with what has since merged or is still blocked?
- Each worktree and branch this session touched: `git status --short`, unpushed commits
  (`git log @{u}..HEAD`), and open PRs (`gh pr list --head <branch> --state open` or
  `gh pr view`) with draft state, failing checks, and whether it is ready for the operator to
  merge. Check that the
  branch belongs to the PR/plan that records its work; list any worktree retained for the
  operator to remove.
- Decisions or remaining work that exist only in this chat, not in plan files, code, commit
  messages, or PR text.

Pick exactly one outcome:

1. **Ready to be archived.** Every goal is done and durable. The only remaining steps belong
   to the operator or CI (review, merge, live verification) and the work is already
   committed, pushed, and recorded in a PR or plan. Every remaining operator step,
   decision, blocker, and open question is recorded in the PR body or plan (a `## Handoff`
   section per the draft PR handoff rule) with enough detail to start the next session, and
   every draft PR/plan handoff is current and not stale. No work from this session is
   uncommitted, untracked, or unpushed, and no blocked remainder exists only in this chat.
2. **Not ready to be archived.** Work remains that can be done now, or critical work from
   this session is uncommitted, untracked, unpushed, or unrecorded, including remaining
   steps, operator decisions, or operator actions that exist only in this chat or a draft
   PR/plan whose handoff is missing or stale, a completed plan still in `active/`, a
   fixable failing required PR check, or an unrun required guidance check after a guidance
   edit. Name exactly what must happen first.
3. **Unsure if ready to be archived.** The state cannot be determined from this
   conversation, the files, worktrees, plans, and PRs: for example a worktree, branch, or PR
   is missing, checks are pending with unclear effect, a goal conflicts with the recorded
   outcome, or an earlier step is ambiguous. Name what is uncertain, what you checked, and
   why it prevents a verdict.

Do not invent another verdict. If unsure, do not archive.

## Archive when ready

Only when the outcome is **Ready to be archived**:

1. **OpenCode.** If `OPENCODE_SESSION_ID` is set in the shell environment, archive this
   session yourself. Inside `org-sandbox` (when `ORG_SANDBOX_SERVE_PORT` is set), target the
   sandbox's `opencode serve` instance with `--server` so `session.archived` is emitted on the
   server OpenCode Desktop is connected to rather than the local `--service` background server:

   ```bash
   if [ -n "${ORG_SANDBOX_SERVE_PORT:-}" ]; then
     opencode api --server "http://127.0.0.1:$ORG_SANDBOX_SERVE_PORT" patch "/api/session/$OPENCODE_SESSION_ID" --data '{"archived":true}'
   else
     opencode api patch "/api/session/$OPENCODE_SESSION_ID" --data '{"archived":true}'
   fi
   ```

   If the shell asks for permission, ask the operator once and retry. Do not say the session
   was archived unless the command succeeds (exit code 0). A command that fails leaves the
   session unarchived; report the exact error and the command the operator can run. In the
   OpenCode CLI TUI, the bundled `org.archive-tab-close` TUI plugin closes the archived session's
   tab automatically after the archive succeeds. In OpenCode Desktop, the host
   `org-archive-tab-close` GUI plugin closes the archived session's tab automatically after the
   archive succeeds when it is enabled.
2. **Cursor or another harness without an archive API for the agent.** Do not edit Cursor's
   local database, send OS keyboard shortcuts, or claim you archived the session. Cursor has
   no documented agent CLI/API for archiving the current chat. Tell the operator to archive
   it from Cursor: `Cmd+Shift+E` on macOS, `Ctrl+Shift+E` on Windows/Linux, or the chat menu's
   Archive action.

## Reply

Lead with exactly one outcome:

- **Ready to be archived.** For OpenCode, say that you archived this session and name the
  session ID or confirmation. For Cursor, say the session is ready and that Cursor has no
  supported agent archive command, then give the exact operator action (`Cmd+Shift+E` /
  `Ctrl+Shift+E` or the chat menu's Archive action). Keep it short; name any worktree left
  for the operator to remove.
- **Not ready to be archived.** Name what remains and why it prevents archiving. Include the
  exact paths, commits, branches, or PR links that hold the work.
- **Unsure if ready to be archived.** Explain what is unclear, what you checked, and what the
  operator needs to confirm or provide before archiving.
