# Org-shared later

Plans 01 through 04 are done. The operator opened the plan 05 gate on 2026-12-06.
The package step is `feature/org-react-web`. Podverse and MetaBoost adoption wait
until `@podverse/org-react-web@0.1.0` is on npm. Prompt 06A runs the plan 06 package
step. Prompt 07 stays gated.

- Shared web components (05) are cleared. The package step is `feature/org-react-web`.
  Podverse and MetaBoost adoption wait until `0.1.0` is on npm.
- Shared React Native (06) is cleared. It lays groundwork for a future MetaBoost
  mobile app: the theme runtime plus `Button`, `Divider`, and `LoadingSpinner`. Do not
  create that app. Podverse adopts the theme only, after `0.1.0` is on npm.
- Org constants (07) stay gated until two repos copy the same value. Do not
  publish an empty package.

This directory stays at `.llm/plans/active/org-shared-later/` in the org-shared checkout.

Background that does not change (naming, which repos are in scope, label and token decisions)
is in `.llm/plans/completed/org-shared-now/00-INDEX.md`.

## What this set does

Podverse adopts `@podverse/org-tokens`. Consumers swap the `llm-guidance` submodule for
`org-shared` and point their plan-runner scripts at `org-shared/agent-tools`. The shared
dev stack lives in this repo at `dev-env/`. Plan 05's gate opened on 2026-12-06. Plan 06's
package step is cleared above. Plan 07 stays gated.

## Phase order

| Plan | File                                    | Depends on                                      |
| ---- | --------------------------------------- | ----------------------------------------------- |
| 01   | `01-swap-llm-guidance-submodule.md` (completed/) | gate open, `org-shared-now` plan 06 on `main`   |
| 02   | `02-point-consumers-at-agent-tools.md` (completed/) | 01 merged, `org-shared-now` plan 07 on `main`   |
| 03   | `03-podverse-adopt-tokens.md` (completed/) | gate open, 01 merged, package on npm            |
| 04   | completed                               | 01 merged, integration branch merged, 03 clean  |
| 05   | `05-shared-web-components.md`           | Gate opened 2026-12-06. Package step on `feature/org-react-web`. Adoption waits for npm `0.1.0` |
| 06   | `06-shared-react-native.md`             | Package step cleared. Theme runtime and three primitives |
| 07   | `07-org-constants.md`                   | Stays gated until two repos copy the same value |

Plan 01 is first so later Podverse edits land on the `org-shared` submodule. The history import
already happened in `org-shared-now` plan 06. Plan 03 rewrote Podverse manifests and both
lockfiles. Plan 05's gate opened on 2026-12-06. Its package step is `feature/org-react-web`.
Adoption stays in `active/` until `0.1.0` is on npm. Plan 06's package step is cleared
above and runs as prompt 06A. Plan 07 stays gated. Do not publish an empty constants package.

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

`org-shared` uses a worktree on `<type>/<slug>` and a pull request into `main`. Do not
commit on `main`. Before editing it, `git status --short` must be empty. If that check
fails, stop. Do not stash, reset, or switch the primary checkout.

The agent runs these from the worktree. One pull request per repo. Name the branch in the
push. Add the files this plan changed. A one-line commit message. Do not merge the pull
request. `develop` and `main` are protected.

```bash
git add <paths>
git commit -m 'Short why.'
git push -u origin <branch>
gh pr create --repo podverse/<repo> --base develop --head <branch> --title 'Short why.' --body 'What changed and how to verify it.'
```

org-shared uses the same commit, push, and pull request, with `--base main`.

Plans 05, 06, and 07 name the branch, the worktree path, and the pull request for each
repo they edit. The implementing agent commits, pushes, and opens the pull request. It
does not merge. Plan 05's files stay in `active/` until adoption is done. Plan 06's
package step is cleared above and runs as prompt 06A. Plan 07 stays gated.

## Rules for every plan in this set

- For this set, the agent commits, pushes, and opens the pull request. Podverse and
  MetaBoost target `develop`. org-shared targets `main`. Do not push `main` or `develop`.
  No force push. Verification commands stay with the operator.
- Follow **Clean branches**. Every repo uses a `<type>/<slug>` worktree. Podverse and
  MetaBoost branch from `origin/develop`. org-shared branches from `origin/main`.
- A plan that changes Podverse behavior files a GitHub issue first (`plan-github-issue`). Plans
  that only move guidance, docs, or tooling do not.
- A Podverse or MetaBoost change to a shipped surface adds a release scratchpad entry
  (`release-notes-scratchpad`).
- Do not run Podverse or MetaBoost tests. End with the operator's verification commands.
- When a step needs the operator (a secret, a login, or a rename this plan assigns to them),
  stop and say exactly what to run. Commit, push, and opening the pull request on a
  non-protected branch are not those steps. Merging into `develop` or `main` is.
- Mark the plan done in `COPY-PASTA.md` and move the plan file to
  `.llm/plans/completed/org-shared-later/`.
