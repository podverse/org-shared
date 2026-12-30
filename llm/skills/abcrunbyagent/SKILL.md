---
name: abcrunbyagent
description: Read when the operator explicitly invokes abcrunbyagent.
metadata:
  opencode/autoinvoke: false
disable-model-invocation: true
---

# `abcrunbyagent`

Run only when the operator explicitly invokes `@abcrunbyagent` in OpenCode or
`/abcrunbyagent` in Cursor. It applies to the requested task and its remaining steps in this
session.

## What the operator is asking

Run commands yourself whenever you can do so reliably and reasonably securely. Do not hand a
command to the operator, ask them to paste it, or stop for them just because a skill, rule, or
habit defaults to operator commands.

Run it yourself when its effect is within the task's scope, you understand what it does, it
needs no unavailable secret or decision, and your shell can execute it. Typical work includes
inspecting files, git state, and GitHub state; fetching, creating a worktree, and checking out
the branch; installing or checking dependencies; running lint, type-check, builds, and tests;
running project scripts, make targets, and local services for verification (including narrow
API integration and headless web/management-web Playwright E2E inside `org-sandbox` when the
container test stack supports them); and committing, pushing the working branch, or opening its
pull request when the repo rules or active skill cover that work.

Calling `abcrunbyagent` does not bypass harness permissions or repo safety rules. If the
harness prompts, answer the prompt if it is offered to you; if it denies the call or requires
the operator's approval, stop and hand over that command with the reason.

## When to stop and ask

Stop or leave the command to the operator only for a clear, good reason or precaution:

- The action is operator-only under the repo's rules. Examples: entering or revealing secrets
  or credentials, vendor UI steps, merging a pull request, deleting an issue, publishing or
  releasing, or pushing to or merging a protected branch unless the active skill or rule
  explicitly allows it. API integration and web/management-web Playwright E2E are not
  operator-only when the `org-sandbox` container test stack supports them: run narrow checks
  yourself with the repo make targets inside the container. If the sandbox lacks a capability,
  report the exact missing capability as a setup gap to fix/report, not an operator handoff.
  - Marking a draft pull request ready is expected agent work when repo policy says it is
    safe. If repo policy gives a condition for marking ready (for example, "mark ready once
    safe"), check whether that condition is met and run `gh pr ready` yourself; never ask the
    operator to mark it. Hand it over only when policy forbids a safe ready or the operator
    must still make a review or other decision first.
  - Likewise, update a PR branch or rerun its checks when that is safe prep for the operator's
    review or merge; hand over only the step that remains operator-only.
- It needs an interactive prompt you cannot answer, a missing credential, or a decision only
  the operator can make.
- It is destructive, irreversible, or outside the requested scope, such as deleting a
  worktree, branch, local data, or remote resource the operator did not ask to remove.
- Its effect is unclear, or you cannot verify the result reliably.
- The harness denies the action or the operator declines approval.

Name the specific reason when you hand a step over. Never override Git identity, bypass a
permission gate, or store a secret to make a command run.

## Reply

Run the safe commands instead of listing them for the operator. Report what you ran and what
happened. Put a fish-safe bash block at the end only for steps that stay operator-only, need
the operator's input, or were blocked, and say why each one remains.
