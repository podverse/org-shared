---
name: worktree-remove
description: Read when removing a linked worktree. Use remove-worktree.sh.
---

# Remove a worktree with the script

A linked worktree in these repos has the `org-shared` submodule checked out.
`git worktree remove` stops on that submodule. `git worktree prune` only drops stale
registrations. It does not remove the worktree.

## Do

When a linked worktree should be removed, the operator command is
`../org-shared/llm/scripts/remove-worktree.sh` from the primary checkout (or
`llm/scripts/remove-worktree.sh` when already in org-shared). That path is the org-shared
checkout beside the primary checkout. A checkout cannot remove itself. Worktrees live under
the repos root's `worktrees/` directory. The script checks the worktree, removes one that has
a submodule checked out, and prunes registrations. It leaves the primary checkout and that
checkout's submodules in place.

- Put every worktree path on that one command.
- Pass `--delete-branch` only when the local branch should be deleted. The script uses
  `git branch -d` and leaves a branch that is not in the current tip.
- Pass `--force` only after saying what it discards: uncommitted files, a locked worktree,
  or a submodule commit that exists only in that worktree.
- Give the command for the operator to run. Do not run it unless that message asked for
  the removal.
- **abcworktreesclean** `<owner>` asks for the removal. Run this script on the linked
  worktrees the skill judged safe. You may pass `--delete-branch` for a merged branch
  that is not a keeper in that skill. Do not pass `--force`. A local branch that has no
  worktree is deleted with `git branch -d` from the primary, as that skill describes.
  Safe remote branches are deleted with `../org-shared/llm/scripts/remove-remote-branch.sh`
  from the primary, as that skill describes. Do not run `git push --delete` directly,
  and do not delete a remote branch when the protected-branch check fails.

## Do not

- Paste `git worktree remove`, with or without `--force`.
- Paste `git worktree prune`.
