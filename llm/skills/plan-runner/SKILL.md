---
name: plan-runner
description: Read when changing agent-tools/plan-runner or a COPY-PASTA.md the runner executes.
---

# AI Agent Context

`plan-runner` is one Node entrypoint, `run-plan-set.mjs`, that runs a plan set's `COPY-PASTA.md`
with Cursor (`@cursor/sdk`) or OpenCode (`opencode run`). Usage and behavior: [README.md](README.md).

## Contract with the plan repos

The runner reads the COPY-PASTA format the podverse and metaboost guidance writes
(`parallel-plan-execution`, `reference-model-policy`). A change to that format in those repos
needs a matching parser change here:

- `## <heading>` groups prompts. Prompts run one at a time in the launch checkout.
  `--worktrees` runs one group across worktrees. Same `**Worktree:**` branch is serial.
  Different branches run together. A blocked lane does not cancel the others. The next
  heading waits. `--parallel` exits with an error.
- `- [ ] **NN — Title**` starts a prompt; `[x]` means done.
- `**Model:** <name> · **Reasoning:** <level>` names the model. `**Cursor model:**` and
  `**OpenCode model:**` are still accepted. A missing line uses the harness default:
  Cursor Grok 4.7 at medium reasoning in Cursor, DeepSeek V4.1 Flash 1214 at high reasoning in
  OpenCode.
- `--harness cursor|opencode` selects the backend. Without it, the runner reads the harness
  from the existing state, then the set's model lines, then `OPENCODE`, and otherwise uses
  Cursor.
- **Worktree:** `<branch>` is the branch for `--worktrees`. The directory is
  `worktrees/<repoBasename>_<branch>` under the repos root with `/` and `-` turned into `_`.
  When the branch exists only on `origin`, the runner checks it out with tracking. An existing
  clean worktree is fast-forwarded; a dirty one is an error. A moved submodule pointer does not
  count as dirty.
- `**Setup:** <command>` runs in that worktree once before its first agent. Repeat the line for
  another command.
- `**Git:** push` is the plan permission when that prompt pushes or changes a protected
  branch. Name the branch. A commit, a push, or a pull request on the worktree's
  non-protected branch does not need the line. The line also allows `gh pr comment` on the
  pull request named in the prompt, and `gh run view` for that pull request's checks. It
  still may not merge, approve, close, edit, or publish.
- `**Runner:** pause` directly under a heading means do not start that heading.
- The next fenced block is the prompt. `Read and execute .llm/plans/active/...md` inside it lets
  the runner skip a prompt whose plan already moved to `completed/`.

Agents end with `RUNNER-STATUS: DONE` or `RUNNER-STATUS: BLOCKED — reason`; the runner appends
that instruction to every prompt.

State records `harness` and any blocked step's backend id (`agentId`, a Cursor agent id or an
OpenCode session id) so `--resume` continues the same agent in the same harness.

## Changes

- Keep it one dependency-light script. No build step. OpenCode runs use the `opencode` CLI on
  PATH; Cursor runs import `@cursor/sdk` only when needed.
- Format with Prettier (`.prettierrc.json`: single quotes, 100 columns).
- Pin `@cursor/sdk` to an exact version and update it deliberately; the SDK is in beta.
- OpenCode runs never select a Fast variant; `DeepSeek V4.1 Flash 1214` is
  `opencode-go/deepseek-v4.1-flash` with variant `low`, `high`, or `max`.
- Git and publish follow the root `AGENTS.md`.
