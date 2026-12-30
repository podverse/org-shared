---
name: abconeatatime
description: Read when the operator explicitly invokes abconeatatime.
metadata:
  opencode/autoinvoke: false
disable-model-invocation: true
---

# `abconeatatime`

There is no repo word. The open items are in this chat. When the invoking message names a
pull request, plan, issue, or other scope, gather the items from that scope. Read a
checkout's plan files, PR body, and `.artifacts/plan-runner/` only when the open items
point at that checkout. If two checkouts both have state for those items, ask.

The operator wants the session's remaining decisions and operator steps settled one at a
time, not as a wall of questions. Ask one, wait for an answer or for the operator to do
the step, then ask the next. Finish the work only after every item is resolved and the
operator says to go ahead.

Marking a safe implementation PR ready (`gh pr ready`) is agent work, not an operator step
or an open item. Run it yourself once the repo's ready condition is met; never ask the
operator to mark it ready.

## Gather the open items

Collect everything still undecided or unfinished in the scope:

- Questions you or an earlier step asked that have no answer yet
- Choices a plan, a planning step, or a final message marked as "you may want to reverse"
- Operator decisions the PR body or plan leaves to the operator, with options and a
  recommended option
- Operator-only steps that block remaining work, such as credentials, vendor-UI actions,
  service init/unseal, applying secrets, host devices/Maestro, BrowserStack/cloud, or running
  a first live job; include the exact command or UI path and how to verify it. Do not list
  API integration or web/management-web Playwright E2E as operator-only when the container
  test stack supports them; a missing sandbox capability is a setup gap to fix/report, not an
  operator step.
- Blocked runs (plan-runner `RUNNER-STATUS: BLOCKED`), deferred entries, and unfinished
  todos
- Conflicts or known gaps that someone has to settle before the work can finish

Do not put marking a safe implementation PR ready (`gh pr ready`) on the operator list.
Do it yourself before asking for the operator's review or merge.

Read-only research is fine here (PR body, plan files, checks, final messages in
`.artifacts/plan-runner/`, worktree status). Make no edits while gathering or asking.

Start with one short line: how many items there are and a few words naming each, in the
order you will ask them. Put blocking items first, then items that later answers depend on.

## Ask one at a time

For each item:

1. Say in a sentence or two what is undecided and what each answer changes. For an
   operator step, say the exact step, the command or vendor-UI path, and how the result is
   verified. When a step prompts for a credential or OpenBao login, name the exact OpenBao
   user and policy (for example the daily `workstation-<handle>` user with its workstation policy
   and `dev-sandbox`, or an admin `operator` login with `openbao-operator` for admin/break-glass
   actions) and distinguish it from other logged-in users; never say only "enter the password".
   When the step includes commands whose output only partly comes back to you, split them into
   separate labelled blocks per **fish-operator-commands**: one labelled
   "Run these and copy the output back" for sanitized, bounded output you need, and a separate
   one labelled "Run these and do not copy the output back" for secret-bearing, sensitive, or
   oversized output. Never put both kinds in one block.
2. Ask with `AskQuestion` when there are obvious options. Put the recommended option
   first and add "(Recommended)" to its label. Mark only one option recommended; if none
   stands out, say so. For an operator-only step, ask the operator to do it and report
   the result; never ask for a secret value in chat. Do not ask the operator to mark a
   safe implementation PR ready; run `gh pr ready` yourself.
3. Stop the turn and wait for the reply.
4. When the reply is unclear, partial, or raises a new question, follow up on the same
   item before moving on. An item is resolved only when you could act on the answer
   without guessing, or you have verified the step succeeded.
5. Confirm the answer or completed step in one line, then ask the next item.

New open items that come up from an answer join the end of the list. Say so when one is added.

## Before finishing the work

When every item is resolved:

1. List each item with its decision or outcome, one line each.
2. Say what you will do to finish the session's work (files, plans, commands, PR body or
   plan handoff updates). Keep plan-only draft PRs draft and do not merge; mark a safe
   implementation PR ready yourself (`gh pr ready`) once its remaining work is done.
3. Ask whether to proceed, and wait. Do the work only after the operator says yes.

Then finish the work, following the repo's usual rules: run the applicable narrow checks
yourself inside `org-sandbox` (lint, type-check, unit, and supported API integration and
Playwright E2E), end with a verification block only for genuinely operator-only or unsupported
checks with the exact missing capability when the container test stack lacks support, and leave
commit, push, merge, and publish commands to the operator. `gh pr ready` for a safe
implementation PR is expected agent work, not an operator step. Update the PR body or plan
handoff with the decisions and remaining steps so a later session can continue.
