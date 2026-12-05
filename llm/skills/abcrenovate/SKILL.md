---
name: abcrenovate
description: Requires the repo word (`abcrenovate podverse`). Finish open Renovate pull requests in parallel worktrees: upgrade research, lint/build/unit gate, commit and push the renovate branch, ready-to-merge comment. Never touch the Dependency Dashboard and never merge. Use when the operator runs /abcrenovate or says abcrenovate, and in every step of an abcrenovate plan-runner run.
---

# `abcrenovate`


## Repo

The word immediately after the command is the repo. Do not infer it from the open
workspace, the open files, or a GitHub URL. If that word is missing, or it is not
`podverse` or `metaboost`, ask and stop.

## What this command does

Finish Renovate upgrades the operator already opened. The Dependency Dashboard stays
untouched. Open Renovate pull requests are the input. For each unfinished one, a headless
agent checks out that `renovate/*` branch in a sibling worktree, finishes any code or
config the upgrade needs, passes the gate, pushes that branch without force, and leaves a
ready-to-merge comment. Nothing is merged. There is no `/test` comment.

## metaboost

The invocation is `abcrenovate metaboost`. Follow the rest of this skill in the MetaBoost
repo. `./scripts/abcrenovate/run.sh` is the entrypoint.

Worktree setup is `npm run deps:init`. There is no mobile unit gate.

## podverse

The invocation is `abcrenovate podverse`. Follow the rest of this skill in the Podverse
repo. `./scripts/abcrenovate/run.sh` is the entrypoint.

Worktree setup is `npm run deps:init`. When the pull request diff touches `apps/mobile/**`,
the gate also runs `npm --prefix apps/mobile run test`.

## When the operator invokes it

Do not finish upgrades in that chat. Reply with the command, labeled **Root**:

```bash
./scripts/abcrenovate/run.sh
```

A dry list of which pull requests would run:

```bash
./scripts/abcrenovate/run.sh --dry-run
```

Tell the operator, briefly:

- The run is not ready until `develop` records an `llm-guidance` commit that contains this
  skill. Pushing `llm-guidance` `main` does not do that. `git submodule update` checks out
  the commit the branch already records, so it will not pick up the new `main`. Move the
  pointer, get that commit onto `develop`, then run. See § Submodule pointer.
- First time on a computer: `npm --prefix ../agent-tools/plan-runner install`, then
  `node ../agent-tools/plan-runner/run-plan-set.mjs --login`.
- When a step stops, continue that same agent:
  `./scripts/abcrenovate/run.sh --resume 'What you changed.'`
- Progress prints in the terminal. Each step's final message is in
  `.artifacts/plan-runner/<set>/` inside that pull request's worktree. The launch
  checkout keeps `state.json` and the COPY-PASTA ticks.
- Remove finished worktrees with `../llm-guidance/scripts/remove-worktree.sh`.
- The operator reviews and merges each pull request. Comment `/test` before merge when
  CI needs it.

## Submodule pointer

Plan-runner worktrees check out the `llm-guidance` commit the `renovate/*` branch records.
A newer `main` in the llm-guidance repo is invisible until two things are true: `develop`
records that commit, and the worktree merges `origin/develop` before the agent reads the
skill.

From the product repo root, when `git rev-parse HEAD:llm-guidance` is not
`git -C llm-guidance rev-parse origin/main`:

```bash
git -C llm-guidance fetch origin
git -C llm-guidance checkout -- .
git -C llm-guidance clean -fd -- skills/abcrenovate
git -C llm-guidance checkout origin/main
git checkout -b chore/llm-guidance-abcrenovate
git add llm-guidance
git commit -m 'Bump llm-guidance for the abcrenovate skill.'
git push -u origin chore/llm-guidance-abcrenovate
```

Leave local edits in `llm-guidance/` in place when they are not already on `origin/main`.
The `checkout -- .` and `clean` lines drop only a duplicate of that commit. Merge the
pointer pull request into `develop` before `./scripts/abcrenovate/run.sh`. The script then
merges that `develop` into each `renovate/*` worktree and runs
`git submodule update --init --recursive` there.

## Selecting pull requests

The script, not the chat, selects. It:

1. Fetches `origin`.
2. Lists open pull requests whose author is Renovate (`app/renovate`).
3. Skips a pull request when its newest comment that contains
   `<!-- abcrenovate head=<sha> -->` names the current head SHA. A later Renovate rebase
   changes the head, so that pull request is selected again.
4. Writes `.llm/plans/active/abcrenovate-<timestamp>/COPY-PASTA.md` with one
   `## Renovate pull requests` heading and one prompt per selected pull request.
5. Prints "nothing to do" and exits when the list is empty.

Each prompt carries:

- `**Worktree:** <headRefName>`
- `**Setup:**` merge `origin/develop`, then `git submodule update --init --recursive`, then
  `npm run deps:init`
- `**Git:** push`
- `**Cursor model:**` Cursor Grok 4.7 · extra high for every pull request, including majors.
  Fast stays off. Plan-runner's `Cursor Grok 4.7 · extra high` pin sets `fast=false`.
- A fence with the pull request number, URL, branch, head SHA, title, and labels

The script continues an open `abcrenovate-*` set instead of starting a second one. It
passes `--worktrees` to plan-runner.

Do not check Dependency Dashboard boxes. Do not create a Renovate pull request. Do not
approve a major. Those stay with the operator.

## Runner step

Follow this section when you are a plan-runner prompt from an abcrenovate set. This step
overrides the usual "do not run tests during agent work" rule for the gate below. The
prompt's `**Git:** push` line authorizes the commit, the non-force push of this branch,
and the `gh pr comment` on this pull request only.

1. Merge `origin/develop` when the script has not already, then
   `git submodule update --init --recursive`, so this skill is the copy `develop` records.
   Read the pull request with `gh pr view <n>` (body has release notes) and
   `git diff origin/develop...HEAD`.
2. Research breaking changes: the upstream changelog and migration guide, plus a search
   of the repo for affected APIs, config, and types. When `mergeable` is `CONFLICTING`,
   merge `origin/develop` into this branch first. Commit that merge. No rebase and no
   force push.
3. Make the changes the upgrade needs. A Node major moves `.nvmrc`, the Dockerfiles, CI
   `node-version`, the k8s jobs, `flake.nix`, `engines`, and `@types/node` together
   (**dependency-updates**). When dependencies change, refresh the lockfile with
   `./scripts/development/update-lockfile-linux.sh`.
4. Gate, from the worktree root, fixed until it passes:

   ```bash
   npm run lint:build:fix
   npm run lint
   npm run type-check
   npm run build
   npm run test:unit
   ```

   On podverse, when the diff touches `apps/mobile/**`, also run
   `npm --prefix apps/mobile run test`.

   Report `RUNNER-STATUS: BLOCKED` only when the same failure also happens on `develop`,
   or the fix needs a product decision. A blocked pull request gets no ready comment.
5. When there are changes, commit them as `chore(deps): complete <dep> upgrade` and run
   `git push origin <branch>` with no force. Add a release-scratchpad entry only when
   someone running the software would notice (Node runtime, a database image, env).
6. Comment with `gh pr comment <n> --body-file <tmp>`:

   - One of two outcomes: no further changes were needed, or a short summary of what
     changed.
   - The gate commands that passed.
   - Critical notes when they matter: GitOps follow-ups (for example in
     `k.podcastdj.com`), data migrations (for example `pg_upgrade` for a Postgres major),
     env or operator steps, and that Renovate stops rebasing a branch after human
     commits (use **abcmcfix** when `develop` moves).
   - The hidden marker on its own line, using the head SHA after the push:

     `<!-- abcrenovate head=<full-sha> -->`

   The comment is public (**public-repo-no-secrets**). No secrets, internal hostnames not
   already in the repo, env values, logs that contain env, or user data.
7. End with `RUNNER-STATUS: DONE`, or `RUNNER-STATUS: BLOCKED — <reason>`.

## Still forbidden

- Editing the Dependency Dashboard issue
- Merging, approving, closing, or editing the pull request
- Commenting `/test`
- Pushing any branch other than this prompt's `renovate/*` branch
- Force push, tags, releases, and publish scripts
