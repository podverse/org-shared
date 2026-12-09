---
name: abcworktreesclean
description: Delete local linked worktrees for one GitHub org or user when their changes are already on the trunk, and list the rest. Requires the owner (`abcworktreesclean podverse`). Use when the operator runs /abcworktreesclean or says abcworktreesclean.
---

# `abcworktreesclean`

`abcworktreesclean` is two words. The second word is a GitHub organization or a username.
Examples: `abcworktreesclean podverse`, `abcworktreesclean mitcheldowney`.

If that word is missing, ask and stop. If there is more than one word after the command,
ask and stop. Do not infer the owner from the workspace, the chat, or which repos are open.

## What this command does

Sweep the linked worktrees of that owner's repositories that are already on disk. Delete
one when its changes are already on the trunk. Then list the ones you kept.

Do not ask before deleting a worktree that meets every safe check below. The command is
that approval. When a check fails, or you cannot tell, leave the worktree and list it.

## Where to look

Do not scan the whole filesystem.

1. Start from the workspace roots and the parent directory of each root. A checkout is a
   child of that parent, one level only, whose `.git` is a file or a directory.
2. A checkout matches when `origin` or `upstream` is that owner on `github.com`. Compare
   the owner case-insensitively. Accept `git@github.com:<owner>/<repo>.git`,
   `ssh://git@github.com/<owner>/<repo>.git`, and `https://github.com/<owner>/<repo>`
   with an optional `.git`. Skip any other remote and any other owner.
3. From each match, run `git worktree list --porcelain`. The first `worktree` line is
   the primary checkout. Every later path is a linked worktree. Deduplicate by primary
   path so a sibling is handled once.

Skip a path that is not a registered worktree. Leave every primary checkout in place, and
do not list primaries in the reply.

## Trunk

Fetch `origin`. Fetch `upstream` when that remote exists. Do not prune.

The trunk remote is `upstream` when it exists, and `origin` otherwise. The trunk branch
is `develop` when that remote has it, and `main` otherwise. Call that ref the trunk.

## Safe to delete

Delete a linked worktree only when every point below is true. Do not loosen a point to
catch one more directory.

- The directory exists.
- It is not the checkout this chat is running in.
- `git worktree list --porcelain` has no `locked` line for it.
- It is clean. `git status --porcelain --untracked-files=all` is empty in the worktree
  and in each checked-out submodule. Ignored files do not count. Do not pass `--ignored`.
- It is not detached, or the detached HEAD is an ancestor of the trunk.
- Its commits are already on the trunk. `git merge-base --is-ancestor HEAD <trunk>`
  exits 0.

A squash or rebase merge is not an ancestor of the trunk. When the ancestry check fails
and the worktree has a branch:

- Look up that branch with `gh pr list --repo <owner>/<repo> --head <branch> --state all`
  in the trunk repository and, when it differs, in the origin repository. Read both
  lists. Fields: `state`, `headRefOid`, `number`, and `url`.
- Any `OPEN` result stays, even when another result is `MERGED`.
- Otherwise a `MERGED` result counts only when HEAD is that result's `headRefOid`, or
  an ancestor of it. Any commit after that SHA stays.
- Otherwise it stays. That includes a `CLOSED` result that was not merged, and no pull
  request at all.
- Do not compare patch ids. When the SHAs do not line up, keep the worktree.

When `git fetch` or `gh` fails for a repository, keep every linked worktree of that
repository. Do not guess that it is merged.

## Delete

Run the remove script from the primary checkout. This command is the request to run it.
From a consumer primary the script is `../org-shared/llm/scripts/remove-worktree.sh`.
From the org-shared primary it is `llm/scripts/remove-worktree.sh`.

Put every safe path whose branch may be deleted on one command, with `--delete-branch`.
That branch is not `develop`, `staging`, `main`, or the repository's default branch.
Put a detached HEAD, and a worktree on one of those branches, on a second command
without `--delete-branch`. The script uses `git branch -d` and leaves a branch that is
not in the current tip. A worktree can be gone while that branch remains. Report both.

```bash
../org-shared/llm/scripts/remove-worktree.sh --delete-branch ../podverse_feature_example
```

Do not pass `--force`. Do not run `git worktree remove` or `git worktree prune`. Do not
delete a remote branch. Do not push.

When the script refuses a path, leave that worktree. Do not retry with `--force`. Put it
in the kept list with the script's reason.

## Keep

Keep a worktree when any safe point fails. That includes uncommitted files, commits that
are not on the trunk, an open pull request, a closed pull request that did not merge, a
locked worktree, a detached HEAD that is not in the trunk, a missing directory, a
submodule commit the script will not drop, a fetch or `gh` failure, and the worktree this
chat is running in.

## Reply

Delete the safe ones first. Then list what you kept, in two groups:

1. **Not merged.** Path, branch, and why. An open pull request gets its URL. Uncommitted
   files and commits that are not on the trunk belong here.
2. **Unsure.** Path, branch, and what you could not confirm. The operator approves or
   disapproves these. Do not delete them in this run.

When a worktree was removed and its branch was left, say that on the deleted line. When
nothing was linked for that owner, say so.
