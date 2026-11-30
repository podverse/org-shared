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
  `<repoBasename>_<branch>` with `/` and `-` turned into `_`, beside the launch repo.
- `**Setup:** <command>` runs in that worktree once before its first agent. Repeat the line for
  another command.
- `**Runner:** pause` directly under a heading means do not start that heading.
- The next fenced block is the prompt. `Read and execute .llm/plans/active/...md` inside it lets
  the runner skip a prompt whose plan already moved to `completed/`.

Agents end with `RUNNER-STATUS: DONE` or `RUNNER-STATUS: BLOCKED — reason`; the runner appends
that instruction to every prompt.

## Changes

- Keep it one dependency-light script. No build step.
- Format with Prettier (`.prettierrc.json`: single quotes, 100 columns).
- Pin `@cursor/sdk` to an exact version and update it deliberately; the SDK is in beta.
- Do not run `git push` or create releases unless the operator asks in that message. Give
  commands that paste into fish. A push of this repo is `git push origin main`. There is no
  feature branch and no pull request.
