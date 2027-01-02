---
name: abcwtpr
description: Read when the operator explicitly invokes abcwtpr.
metadata:
  opencode/autoinvoke: false
disable-model-invocation: true
---

# `abcwtpr`

## Checkout

There is no repo word. The plan this chat wrote identifies the checkout. If this chat has no
single plan in one checkout, ask.

org-shared uses this command too. Its pull request targets `main`. The worktree is
created from `origin/main`. Do not commit on `main`.

## What the operator is asking

abc worktree PR. The plan in this chat is approved. Finish it in a new linked worktree
under `worktrees/`, run the lint and build gate, commit, push that branch, and open a pull
request. The base
is `develop`, or `main` when the repo has no `develop`.

Do this in the invoking chat. Do not start plan-runner, do not write a new plan set, and
do not hand the operator prompts to paste. **abcplan** still plans and stops. This command
is the later permission to implement.

## What this command allows

Invoking `abcwtpr` authorizes, on the new branch only:

- `git worktree add -b <branch> …` from `origin/develop`, or `origin/main` when the repo
  has no `develop`, then the submodule init and env setup below
- `git add` and `git commit` of this plan's changes
- `git push -u origin <branch>` with the real branch name, no force
- `gh pr create` with base `develop`, or `main` when the repo has no `develop`
- `gh pr edit`, `gh pr ready`, `gh pr checks`, and `gh pr view` to update the PR, mark a safe
  PR ready, and inspect checks
- `gh issue create` for the change, before the first edit. Create, update, comment on,
  close, and reopen issues as **github** describes. Never delete an issue.
- When the operator asks to fix merge conflicts: merge the pull request's base into this branch,
  commit that merge, and `git push origin <branch>` with no force. The branch this command
  created is not protected.

Run the commit, the push of this branch, and `gh pr create`. Do not paste those for the
operator. Return the pull request URL. The root `AGENTS.md` still forbids a push or
merge of the protected base.

Still forbidden:

- Merging the pull request (`gh pr merge`)
- A commit or push onto `develop`, `staging`, or `main`
- Force push, tags, releases, and publish scripts
- Deleting a branch or a worktree
- Product edits in the primary checkout

## Which plan

Implement the plan this conversation just produced. That is the Cursor plan from the
planning turn, or the plan set under `.llm/plans/active/` this chat just wrote. Do not
re-plan it, and do not ask for approval again.

When this chat has no plan, ask which plan and stop.

## Worktree

Follow **git-worktree-sibling**. The agent runs the commands.

1. Name the branch from the plan, per **branch-naming** (`feature/`, `fix/`, `chore/`,
   `docs/`, `hotfix/`, or `llm/`). One kebab-case slug. Do not ask the operator to name it.
2. The directory is `../worktrees/<repo>_<branch_slug>` from the primary checkout
   (under the repos root `worktrees/`). Replace each `/` and each `-` in the branch name
   with `_`.
3. From the primary checkout, create the worktree from the remote trunk. That is
   `origin/develop`, or `origin/main` when the repo has no `develop`. Do not switch the
   primary checkout's branch.

```bash
git fetch origin develop
git worktree add -b <type>/<slug> ../worktrees/<repo>_<type>_<slug_underscored> origin/develop
```

org-shared uses `origin/main` in place of `origin/develop` in those two commands.

When that branch or directory already exists, stop and name the collision. Do not invent a
second slug.

4. From the worktree root, `git submodule update --init --recursive`.
   `org-shared/llm/MARKER` must be readable before edits.
5. Set up the worktree the way **git-worktree-sibling** sets up a fresh worktree, so the
   gate can run:
   - From the worktree root, `git submodule update --init --recursive`, then materialize env on
     the host with `make local_env_worktree_setup` (or MetaBoost `make local_env_setup`).
   - Provision the worktree's container-owned Linux `node_modules` inside `org-sandbox` with
     `make sandbox_deps` when the consumer repo provides it, otherwise
     `../org-shared/sandbox/bin/org-sandbox deps --repo <podverse|metaboost> --worktree .`.
     Never run root workspace `npm install`/`npm ci` on the macOS host. On macOS, Podverse's
     `npm run deps:init:native` remains only for the standalone `apps/mobile` native exception.
6. Edit, run the gate, commit, and open the pull request in the worktree. Use absolute
   paths under that directory when this chat's workspace is still the primary checkout.
7. Leave the primary checkout's other uncommitted work where it is. When this chat wrote
   an uncommitted plan folder the worktree needs, move only that folder, the same way
   **git-worktree-sibling** moves one plan set.

## Implement

Do the plan. A Podverse behavior change still follows **plan-github-issue**: search open
issues, and file one before the first product edit when none covers the work. The commit
subject includes `#<number>`.

Do not run the test suite. The gate below is the check this command requires. The pull
request test plan lists the verification commands the plan already named, for the operator.

A change to shipped behavior still gets its release-notes scratchpad entry in the same
commit. Write only `release-notes/scratchpad/<type>-<slug>.md` from this branch name
(`feature/play-start-spinner` → `feature-play-start-spinner.md`). Do not edit
`release-notes/scratchpad.md` or another branch's file.

## Gate

Run the gate inside the worktree's Linux `org-sandbox` container (provision it first with
`make sandbox_deps` or `../org-shared/sandbox/bin/org-sandbox deps`). When it fails, fix
the failure and run it again until it exits 0. Do not commit or open the pull request
while it is failing.

- **podverse** and **metaboost:** `make sandbox_exec CMD="npm run lint:build:fix"` (or
  `../org-shared/sandbox/bin/org-sandbox exec --worktree . -- npm run lint:build:fix`).
- When the change touches `AGENTS.md`, skills, rules, `opencode.json` instructions, or other
  always-on guidance, also run the guidance check inside the same container (or with the
  worktree's Node inside `org-sandbox`):
  `node org-shared/agent-tools/guidance-inventory/check.mjs --name <repo>` in a consumer
  after submodule init, or `node agent-tools/guidance-inventory/check.mjs --name org-shared`
  in org-shared. Fix failures in the same change and update docs/reference splits as needed.

## Commit and pull request

After the gate exits 0:

1. Read `git status`, `git diff`, and recent `git log` in the worktree. Leave secrets out
   of the commit.
2. Commit on the new branch. The agent runs the commit and uses the operator's configured
   Git identity; never override author/committer identity or use an agent/tool name.
3. `git push -u origin <branch>` with the real branch name in the command.
4. `gh pr create` with base `develop`, or `main` when the repo has no `develop`. Title and
   body follow **github**. Open it as a draft only when it is not safe to merge as is
   (incomplete, stacked on an unmerged PR, or checks/live verification still owed), or when it
   includes plan changes whose plan has not been merged yet. Mark it ready as soon as it is
   safe to merge; do not leave a safe PR in draft. End the title with the issue numbers from
   the `branch-naming` skill: `(#621)` or `(#621, #622)`. Return the pull request URL.
5. After pushing, opening, or updating the PR, inspect checks with `gh pr checks` or
   `gh pr view --json statusCheckRollup`. Fix agent-fixable failing checks (guidance, lint,
   type, test, labels where relevant) before reporting complete or marking ready. Never
   report done while a fixable required check fails or a guidance check is unrun. If truly
   blocked on pending CI or an operator step, record pending/failing check names and exact
   follow-up in the PR `## Handoff` and top `> **Blocked:**` line. Verify a clean worktree,
   pushed commits, current handoff, and open questions or operator steps before declaring
   complete. This is normal safe work, not `@abcrunbyagent`; `abcarchive` stays read-only.
6. Stop there. Do not merge. Say what to wait for after merge when this repo's pipeline
   has a next step (CI, image publish).
