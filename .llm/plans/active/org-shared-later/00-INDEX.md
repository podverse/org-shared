# Org-shared later: wait for the Podverse Renovate queue

Do not run any plan in this directory yet.

The gate is `PV_ROOT/podverse/.llm/plans/active/renovate-pr-order.md`. Start this set when that
file is gone, or when its Order section has no items. That file is the open Renovate queue.
While it has items, merging this set collides with those pull requests: package manifests, both
lockfiles, and the guidance checkout those worktrees use.

`org-shared-now` plan 01 moves this directory into the org-shared repo. Run these prompts from
that checkout after the move. The relative path stays `.llm/plans/active/org-shared-later/`.

Background that does not change (naming, which repos are in scope, label and token decisions)
is in `.llm/plans/completed/org-shared-now/00-INDEX.md`.

## What this set does

Podverse adopts `@podverse/org-tokens`. Consumers swap the `llm-guidance` submodule for
`org-shared` and point their plan-runner scripts at `org-shared/agent-tools`. `pv-dev-env` is
renamed `org-dev-env`. Plans 05 and 06 are written and wait on their gates. Plan 07 stays
a description until its start condition is true.

## Phase order

| Plan | File                                    | Depends on                                      |
| ---- | --------------------------------------- | ----------------------------------------------- |
| 01   | `01-swap-llm-guidance-submodule.md` (completed/) | gate open, `org-shared-now` plan 06 on `main`   |
| 02   | `02-point-consumers-at-agent-tools.md` (completed/) | 01 merged, `org-shared-now` plan 07 on `main`   |
| 03   | `03-podverse-adopt-tokens.md` (completed/) | gate open, 01 merged, package on npm            |
| 04   | `04-rename-pv-dev-env.md`               | 01 merged, integration branch merged, 03 clean  |
| 05   | `05-shared-web-components.md`           | Detailed plan written. Implement only after its gate opens |
| 06   | `06-shared-react-native.md`             | Detailed plan written. Implement only after its gate opens |
| 07   | `07-org-constants.md`                   | `@podverse/org-tokens` published                |

Plan 01 is first so later Podverse edits land on the `org-shared` submodule. The history import
already happened in `org-shared-now` plan 06. Plan 03 rewrites Podverse manifests and both
lockfiles, so it stays behind the gate even though plan 01 does not touch those files. Plans 05 and 06 have detailed plans. Do not implement either until the gate in that
file is open. Plan 07 is future: an agent given it writes a detailed plan and stops.

## Clean branches

Do not edit the checkout the chat was started in, and do not switch its branch. That checkout
may be on another branch or hold uncommitted work. Leave it as it is, including a submodule
pointer that does not match the index.

Podverse and MetaBoost each get a new sibling worktree for that plan's branch. The worktree is
created from `origin/develop`, so the work starts at the current `develop` tip and does not
pick up uncommitted files from the primary checkout. Each repo gets its own branch and its own
pull request into `develop`. A plan that edits both repos creates two worktrees and two pull
requests. Do not put this plan's edits on a branch another plan uses, and do not add them to
the branch the chat started on.

The agent creates the worktree, edits only in that worktree, then commits, pushes, opens the
pull request into `develop`, and merges it. Creating the worktree creates a local branch. That
step is not a commit. The first push of a new branch is `git push -u origin <branch>`. A later
push is `git push origin <branch>`. Name the branch in every push. No force push. Merge with a
merge commit. Do not squash. Do not pass `--admin` while a required check is failing.

From the primary checkout, before the first edit in that repo:

```bash
git fetch origin develop
git worktree add -b <type>/<slug> PV_ROOT/<repo>_<type>_<slug_underscored> origin/develop
git -C PV_ROOT/<repo>_<type>_<slug_underscored> submodule update --init --recursive
```

The directory name replaces every `/` and `-` in the branch with `_`. `chore/org-dev-env` in
MetaBoost is `PV_ROOT/metaboost_chore_org_dev_env`. Run `git fetch` and `git worktree add`
with `git -C` on the primary checkout (`PV_ROOT/podverse` or `PV_ROOT/metaboost`). Do not
`git checkout` or `git switch` there.

If the worktree path or the branch already exists, stop and report `git status --short` and
the branch name. Continue in that worktree only when the status is empty, the branch is the
one this plan names, and `origin/develop` is an ancestor of HEAD. If the branch is checked
out in the primary checkout, stop. Do not switch the primary checkout.

Every edit for that repo happens in its worktree. Do not copy `node_modules` or other
untracked files from the primary checkout.

`org-shared` and org-dev-env (still `pv-dev-env` until plan 04) commit on `main` and do not
get a pull request. The archive notices in llm-guidance and agent-tools also commit on `main`.
Before editing one, `git status --short` must be empty and the branch must be `main`. If
either check fails, stop. Do not stash, reset, or switch it.

The agent runs these from the worktree. One pull request per repo, then merge it into
`develop`. Name the branch in the push. Add the files this plan changed. A one-line commit
message. The pull-request number comes from `gh pr create`.

```bash
git add <paths>
git commit -m 'Short why.'
git push -u origin <branch>
gh pr create --repo podverse/<repo> --base develop --head <branch> --title 'Short why.' --body 'What changed and how to verify it.'
gh pr merge --repo podverse/<repo> --merge <number>
```

Trunk repos use `git push origin main` and no pull request. The agent runs that push.

Plan 07 is future. The detailed plan it writes names the branch, the worktree path, and
the pull request for each repo, and it follows this section, including the git rule: the
implementing agent commits, pushes, and merges. Plans 05 and 06 already do that. Their
files stay in `active/` until an operator opens the gate and a later prompt implements
them.

## Rules for every plan in this set

- For this set, the agent commits, pushes, opens the pull request, and merges it into
  `develop`. Trunk repos commit on `main` and the push is `git push origin main`. No force
  push. Do not squash. Do not pass `--admin` while a required check is failing. Verification
  commands stay with the operator.
- Follow **Clean branches**. `org-shared` and org-dev-env commit on `main`. Podverse and
  MetaBoost use a `<type>/<slug>` branch from `origin/develop` and a pull request into
  `develop`.
- A plan that changes Podverse behavior files a GitHub issue first (`plan-github-issue`). Plans
  that only move guidance, docs, or tooling do not.
- A Podverse or MetaBoost change to a shipped surface adds a release scratchpad entry
  (`release-notes-scratchpad`).
- Do not run Podverse or MetaBoost tests. End with the operator's verification commands.
- When a step needs the operator (a secret, a login, or a rename this plan assigns to them),
  stop and say exactly what to run. Commit, push, opening the pull request, and merging it are
  not those steps.
- Mark the plan done in `COPY-PASTA.md` and move the plan file to
  `.llm/plans/completed/org-shared-later/`.
