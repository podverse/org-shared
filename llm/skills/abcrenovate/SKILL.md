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

Finish Renovate upgrades the operator already opened, and keep them merge-ready. The
Dependency Dashboard stays untouched. Open Renovate pull requests are the input. Each run
checks every one again. Non-green pull requests are candidates (§ Selecting pull requests).
When more than one Renovate pull request is open, a read-only ordering pass (§ Order of
upgrades) decides which candidates must wait for another open pull request, or for a
dashboard approval, before they can proceed. Only the ready ones get a headless upgrade
agent in a sibling worktree. That agent fixes what the run found (an unfinished upgrade, a
failing check, or a merge conflict), passes the gate, pushes that branch without force, and
leaves a ready-to-merge comment. Green pull requests cost no agent. Waiting ones get no
comment. Merge the ready ones, then run again for the next batch. Nothing is merged by this
command. There is no `/test` comment.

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

- The run is not ready until `develop` records an `org-shared` commit that contains this
  skill. Pushing `org-shared` `main` does not do that. `git submodule update` checks out
  the commit the branch already records, so it will not pick up the new `main`. Move the
  pointer, get that commit onto `develop`, then run. See § Submodule pointer.
- First time on a computer: `npm --prefix ../org-shared/agent-tools/plan-runner install`, then
  `node ../org-shared/agent-tools/plan-runner/run-plan-set.mjs --login`.
- When a step stops, continue that same agent:
  `./scripts/abcrenovate/run.sh --resume 'What you changed.'`
- Progress prints in the terminal. Each step's final message is in
  `.artifacts/plan-runner/<set>/` inside that pull request's worktree. The launch
  checkout keeps `state.json` and the COPY-PASTA ticks.
- Remove finished worktrees with `../org-shared/llm/scripts/remove-worktree.sh`.
- The operator reviews and merges each pull request. Comment `/test` before merge when
  CI needs it.

## Submodule pointer

A `renovate/*` branch records an older `org-shared` commit, and often has no
`.cursor/skills/abcrenovate` link. Worktree setup therefore checks out the `org-shared`
commit `develop` records, without committing it, and the prompt reads
`org-shared/llm/skills/abcrenovate/SKILL.md`. A newer `main` in the org-shared repo is
invisible until `develop` records that commit.

From the product repo root, when `git rev-parse HEAD:org-shared` is not
`git -C org-shared rev-parse origin/main`:

```bash
git -C org-shared fetch origin
git -C org-shared checkout -- .
git -C org-shared clean -fd -- llm/skills/abcrenovate
git -C org-shared checkout origin/main
git checkout -b chore/org-shared-abcrenovate
git add org-shared
git commit -m 'Bump org-shared for the abcrenovate skill.'
git push -u origin chore/org-shared-abcrenovate
```

Leave local edits in `org-shared/` in place when they are not already on `origin/main`.
The `checkout -- .` and `clean` lines drop only a duplicate of that commit. Merge the
pointer pull request into `develop` before `./scripts/abcrenovate/run.sh`.

## Selecting pull requests

The script, not the chat, selects. It reads GitHub, not earlier run output, so a rerun
always judges the current state. It:

1. Fetches `origin`.
2. Lists open pull requests whose author login contains `renovate`, then keeps one only
   when the REST user is the official Renovate app: login `renovate[bot]`, id `29139614`,
   type `Bot`. Confirm with `gh api repos/{owner}/{repo}/pulls/<number>` and
   `--jq '{login: .user.login, id: .user.id, type: .user.type}'`.
   `gh pr list` shows that app as `app/renovate`. A `renovate/*` branch, a title, a label,
   or a display name is not this account. A login that contains `renovate` is not either
   (`renovate`, `renovate-bot`, `app/renovate-bot`). Any other author is printed and
   skipped. The list includes `mergeable` and the head commit's checks.
3. Calls a pull request **green** and skips it when all of these hold:
   - its newest `<!-- abcrenovate head=<sha> -->` comment names the current head SHA
   - GitHub does not report `CONFLICTING`
   - no check on the head commit failed
   A green pull request whose checks are still running is also skipped. Run again after
   they finish.
4. Queues every other pull request, with the reasons: merge conflict with develop, failing
   checks (name and URL), no abcrenovate comment yet, or a head that differs from the
   last comment's (Renovate rebased, someone pushed, or the last run named the wrong
   commit). A pull request whose branch is a `##` heading in
   `scripts/abcrenovate/deferred.md` is not queued: the script prints `Deferred #N
   (branch): …` from that heading's body, and leaves the pull request open with no agent,
   no comment, and no close. The open pull request is the tracking. A missing deferred
   file skips nothing. Delete the heading when the blocker is gone so a later run can
   pick the pull request up again. When every remaining open pull request is deferred,
   the script says so; it does not call those pull requests green.
5. Prints "nothing to do" and exits when nothing is queued. `--dry-run` stops after the
   list, and says when an ordering pass would run.
6. When more than one Renovate pull request is open (green ones count), runs the ordering
   pass (§ Order of upgrades). Only pull requests the pass marks `ready` get an upgrade
   agent. `waits` and `needs-dashboard` are printed and left for a later run. When only
   one Renovate pull request is open, the ordering pass is skipped and that queued pull
   request is ready.
7. Resets each ready pull request's leftover worktree to `origin/<branch>`, printing any
   unpushed commits it drops. A finished step leaves nothing unpushed, so those commits are
   leftovers. A worktree with uncommitted changes stops the run instead.
8. Writes `.llm/plans/active/abcrenovate-<timestamp>/COPY-PASTA.md` with one
   `## Renovate pull requests` heading and one prompt per ready pull request.

Each upgrade prompt carries:

- `**Worktree:** <headRefName>`
- `**Setup:**` check out the `org-shared` commit `origin/develop` records (§ Submodule
  pointer), then `npm run deps:init`
- `**Git:** push`
- `**Cursor model:**` Cursor Grok 4.7 · extra high for every pull request, including majors.
  Fast stays off. Plan-runner's `Cursor Grok 4.7 · extra high` pin sets `fast=false`.
- A fence with the pull request number, URL, branch, head SHA, title, labels, the reasons
  (`Why this run`), the failing checks, and the other open Renovate pull requests
  (number, title, branch)

The script continues an open `abcrenovate-*` upgrade set instead of starting a second one.
It ignores `abcrenovate-order-*` sets. Upgrade sets pass `--worktrees` to plan-runner.

Do not check Dependency Dashboard boxes. Do not create a Renovate pull request. Do not
approve a major. Those stay with the operator.

## Order of upgrades

Follow this section when you are the plan-runner prompt from an `abcrenovate-order-*` set.
That prompt is read-only. It has no `**Git:** push` and no worktree.

The script writes `.artifacts/abcrenovate/<timestamp>/prs.json` before this prompt starts.
That file lists every open Renovate pull request (number, title, branch, head, labels,
queued or green, reasons, failing checks, changed files, body) and the Dependency
Dashboard issue body when one exists. The prompt names the path and the queued numbers.

### Rules

A pull request waits only on a **requirement** that one of these declares:

- `engines`
- a peer dependency
- an `@types/*` or toolchain floor
- the Node version in `.nvmrc`, Docker images, `package.json` `engines`, or CI
- a documented migration that names another package's version

The requirement must be met by another open pull request, or by an update that has not
been opened yet (still pending or awaiting approval on the Dependency Dashboard).

Touching the same files, or the lockfile, is not a reason to wait. A later conflict is
fixed by a rerun after the first pull request merges.

Default order when a requirement exists: runtime (Node, Postgres images) first, then the
TypeScript and `@types/node` toolchain, then lint and build tooling, then libraries.

Use `needs-dashboard` when the required version has no open pull request. Tell the
operator which dashboard box to approve. Never check the box yourself.

Every queued pull request gets exactly one decision. Green pull requests do not need a
decision; a queued pull request may still list a green one's number in `on`.

### Output

Write only this file: `.artifacts/abcrenovate/<timestamp>/order.json` (the path in the
prompt). Shape:

```json
{
  "decisions": [
    { "number": 91, "state": "ready" },
    {
      "number": 93,
      "state": "waits",
      "on": [92],
      "reason": "typescript 6 engines needs node >=26 (#92)"
    },
    {
      "number": 94,
      "state": "needs-dashboard",
      "reason": "needs eslint 10; not opened yet, awaiting approval on the dashboard"
    }
  ]
}
```

- `ready`: no open requirement; an upgrade agent may run this pass.
- `waits`: `on` is a non-empty array of open Renovate pull request numbers; `reason` is
  required. Stay waiting even when those pull requests are green but unmerged.
- `needs-dashboard`: required update is not open; `reason` is required.

Allowed commands: `gh pr view`, `gh pr diff`, `npm view <pkg>@<version> engines
peerDependencies`, and reading files. Do not commit, push, merge, edit product files, or
edit the Dependency Dashboard.

When the file is written, end with `RUNNER-STATUS: DONE`. When you cannot decide, end with
`RUNNER-STATUS: BLOCKED — <reason>` and do not write a partial `order.json`.

The script validates the file before any upgrade agent starts: every queued number appears
exactly once, every `on` number is an open Renovate pull request, there is no self-wait,
and there is no cycle among queued waits. On a validation failure the run stops.

## Runner step

Follow this section when you are a plan-runner prompt from an abcrenovate set. This step
overrides the usual "do not run tests during agent work" rule for the gate below. The
prompt's `**Git:** push` line authorizes the commit, the non-force push of this branch,
and the `gh pr comment` on this pull request only.

1. Confirm the pull request author is the official Renovate app (Selecting pull requests,
   above) before any git write or comment.
   Stop with `RUNNER-STATUS: BLOCKED` when the REST user is not login `renovate[bot]`,
   id `29139614`, and type `Bot`. Report the login, id, and type. A `renovate/*` branch
   name is not that check.
2. Start from `Why this run` in the prompt. Read the pull request with `gh pr view <n>`
   (body has release notes) and `git diff origin/develop...HEAD`.
   - **Merge conflict with develop:** run `git submodule update --init`, merge
     `origin/develop`, resolve, and commit the merge. No rebase and no force push. Then
     `git submodule update --init --recursive`.
   - **Failing checks:** read each failure with `gh run view <run-id> --log-failed`. Find the
     cause and reproduce the failing step locally when the repo has a script for it. Fix
     what this branch caused. When the same failure is on `develop`, say so in the comment
     and do not fix it here.
   - **No abcrenovate comment yet:** do the full upgrade below.
   - **Head differs from the last comment:** read the commits since that SHA. When they are
     only Renovate's own rebase or version bump, check that bump, then go to the gate. When
     the last comment named a commit that was never pushed, treat the pull request as having
     no comment.
   Do not repeat research for a reason the prompt does not name.
3. Research breaking changes: the upstream changelog and migration guide, plus a search
   of the repo for affected APIs, config, and types.
4. **Unmerged requirement backstop.** The ordering pass may have missed a requirement.
   After research, if this upgrade needs a version that another open Renovate pull request
   brings in (see `Other open Renovate pull requests` in the prompt), or a version that is
   not released or not opened yet:
   - Do not commit, push, or comment.
   - `git reset --hard origin/<branch>` so the worktree matches the remote.
   - End with `RUNNER-STATUS: BLOCKED — waits on #N: <reason>` (or name the missing
     dashboard update). That pull request stays queued for the next run after the
     requirement merges or is opened.
5. Make the changes the upgrade needs. A Node major moves `.nvmrc`, the Dockerfiles, CI
   `node-version`, the k8s jobs, `flake.nix`, `engines`, and `@types/node` together
   (**dependency-updates**). When dependencies change, refresh the lockfile with
   `./scripts/development/update-lockfile-linux.sh`.
6. Gate, from the worktree root. Fix failures this upgrade caused until they are gone:

   ```bash
   npm run lint:build:fix
   npm run lint
   npm run type-check
   npm run build
   npm run test:unit
   ```

   On podverse, when the diff touches `apps/mobile/**`, also run
   `npm --prefix apps/mobile run test`.

   `lint:build:fix` rewrites the whole tree. Before committing, restore every file whose
   content before that rewrite matches `origin/develop`
   (`git checkout origin/develop -- <path>`). That failure is already on `develop`. Do not
   commit it on this branch, and do not block the pull request for it. A fix for that file
   belongs on `develop` by itself. Re-run the command after the restore. When the only
   remaining failure is the restored file, the upgrade is clean. In the ready comment, name
   the command and the file, and say this branch does not include that fix. Do not write
   that the command passed.

   Report `RUNNER-STATUS: BLOCKED` when a failure this upgrade caused cannot be fixed here,
   or the fix needs a product decision. A blocked pull request gets no ready comment.
7. When the diff changes `scripts/database/generate-linear-baseline.sh`, including its
   Postgres image tag, regenerate the committed baseline archives in this same commit and
   run the repo's verify before pushing. `pg_dump` writes the server version into the
   archive header, so an image pin change fails CI when the SQL did not change. The gate
   above does not run that verify. Podverse: `make db_regen_linear_baseline`, then
   `make db_verify_linear_baseline`. MetaBoost: `bash scripts/database/generate-linear-baseline.sh`,
   then `bash scripts/database/verify-linear-baseline.sh`. Do not hand-edit the `.sql.gz`
   files.
8. When there are changes, commit them as `chore(deps): complete <dep> upgrade` and run
   `git push origin <branch>` with no force. The commit contains only files this upgrade
   needs, including regenerated baselines from the step above. Never stage `org-shared`:
   setup moved it to `develop`'s commit and that move is not part of the upgrade. Only a
   merge of `origin/develop` changes that pointer. Before the comment, nothing may stay
   unpushed: `git status -sb` shows no `ahead`. With no changes, `git reset --hard
   origin/<branch>` drops any local commit. Add a release-scratchpad
   entry only when someone running the software would notice (Node runtime, a database
   image, env).
9. Comment with `gh pr comment <n> --body-file <tmp>`:

   - One of two outcomes: no further changes were needed, or a short summary of what
     changed.
   - The gate commands that passed, and any pre-existing `develop` failure this branch
     left in place.
   - Critical notes when they matter: GitOps follow-ups (for example in
     `k.podcastdj.com`), data migrations (for example `pg_upgrade` for a Postgres major),
     env or operator steps, and that Renovate stops rebasing a branch after human
     commits (run abcrenovate again when it conflicts with `develop`).
   - The hidden marker on its own line, using the pushed head. Read it with
     `git fetch origin <branch>` then `git rev-parse origin/<branch>`, never from local
     `HEAD`:

     `<!-- abcrenovate head=<full-sha> -->`

   A rerun posts a new comment. The newest marker is the one that counts.

   The comment is public (**public-repo-no-secrets**). No secrets, internal hostnames not
   already in the repo, env values, logs that contain env, or user data.

   The comment body must not contain the character sequence `/test`. CI treats that
   substring as a request to run, including inside a path such as `src/test/file.ts`.
   Name the file without that sequence (`notification-webpush.test.ts`). The gate line
   `npm run test:unit` does not contain it.
10. End with `RUNNER-STATUS: DONE`, or `RUNNER-STATUS: BLOCKED — <reason>`.

## Still forbidden

- Editing the Dependency Dashboard issue
- Merging, approving, closing, or editing the pull request
- Pushing, commenting, or merging `origin/develop` into a pull request whose author is not
  the official Renovate app (Selecting pull requests, above)
- A comment body that contains `/test`, including a file path
- Pushing any branch other than this prompt's `renovate/*` branch
- Force push, tags, releases, and publish scripts
