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
- `**Git:** push` means that prompt may commit and push its worktree branch without force, and
  may use `gh pr view`, `pr diff`, `pr checks`, and `pr comment` on the pull request named in
  the prompt, and `gh run view` for that pull request's checks. It still may not merge, approve, close, edit, push another branch, or publish.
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
  commands that paste into fish. A push of org-shared is `git push origin main`. There is no
  feature branch and no pull request.
