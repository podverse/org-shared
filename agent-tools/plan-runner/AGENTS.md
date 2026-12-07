# AI Agent Context

`plan-runner` is one Node script, `run-plan-set.mjs`, that runs a plan set's `COPY-PASTA.md`
with the Cursor SDK (`@cursor/sdk`). Usage and behavior: [README.md](README.md).

## Contract with the plan repos

The runner reads the COPY-PASTA format the podverse and metaboost guidance writes
(`copy-pasta-recommend-model`, `parallel-plan-execution`). A change to that format in those repos
needs a matching parser change here:

- `## <heading>` groups prompts; `--parallel` runs one group together in the launch checkout.
- `--worktrees` runs one group across worktrees. Same `**Worktree:**` branch is serial. Different
  branches run together. A blocked lane does not cancel the others. The next heading waits.
- `- [ ] **NN — Title**` starts a prompt; `[x]` means done.
- `**Cursor model:** <name> · **Reasoning:** <level>` names the model.
- `**Worktree:** <branch>` is the branch for `--worktrees`. The directory is
  `<repoBasename>_<branch>` with `/` and `-` turned into `_`, beside the launch repo. When the
  branch exists only on `origin`, the runner checks it out with tracking. An existing clean
  worktree is fast-forwarded; a dirty one is an error. A moved submodule pointer does not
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

## Changes

- Keep it one dependency-light script. No build step.
- Format with Prettier (`.prettierrc.json`: single quotes, 100 columns).
- Pin `@cursor/sdk` to an exact version and update it deliberately; the SDK is in beta.
- Commit, push, and open a pull request on a non-protected branch. `main` is protected.
  Do not push it, and do not publish a release, unless the current message or the plan
  names that step. A change is an issue, a worktree, and a pull request into org-shared
  `main`.
