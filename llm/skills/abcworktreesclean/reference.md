# `abcworktreesclean`

`abcworktreesclean` is two words. The second word is a GitHub organization or a username.
Examples: `abcworktreesclean podverse`, `abcworktreesclean mitcheldowney`.

If that word is missing, ask and stop. If there is more than one word after the command,
ask and stop. Do not infer the owner from the workspace, the chat, or which repos are open.

## What this command does

Sweep the linked worktrees of that owner's repositories that are already on disk. Delete
one when its changes are already on the trunk. Then delete local branches that have no
worktree and are no longer needed. Then delete remote branches that are safe to delete,
after the protected-branch check below. Finally list what you kept.

Do not ask before deleting a worktree, local branch, or remote branch that meets every safe
check below. The command is that approval. When a check fails, or you cannot tell, leave it
and list it. Never delete a branch GitHub protects or a keeper. Never delete a remote branch
when the repository has no protected branches or its protected branches do not align with
the documentation.

## Where to look

Do not scan the whole filesystem.

1. Start from the workspace roots and the parent directory of each root. A primary
   checkout is a child of that parent, one level only, whose `.git` is a directory.
   The parent also holds `worktrees/` and `workspaces/`; never treat those directories as
   primary checkouts.
2. A checkout matches when `origin` or `upstream` is that owner on `github.com`. Compare
   the owner case-insensitively. Accept `git@github.com:<owner>/<repo>.git`,
   `ssh://git@github.com/<owner>/<repo>.git`, and `https://github.com/<owner>/<repo>`
   with an optional `.git`. Skip any other remote and any other owner.
3. From each matching primary checkout, collect every worktree owner: the primary checkout
   itself and each submodule git directory under its common git dir, recursively
   (`<common>/modules/<name>`, and `<common>/worktrees/<admin>/modules/<name>`). Check a
   submodule git directory's own `origin`/`upstream` against the owner before including it.
4. For a primary owner, run `git worktree list --porcelain` in the checkout. For a
   submodule owner, run
   `git --git-dir <git-dir> --work-tree <git-dir> worktree list --porcelain`. The first
   `worktree` line is the owner's main checkout or git dir; every later path is a linked
   worktree under `worktrees/`. Do not treat a submodule git dir path itself as a linked
   worktree. Deduplicate by owner git dir so a linked worktree is handled once.

Skip a path that is not a registered worktree. Leave every primary checkout and owner git
dir in place, and do not list them in the reply.

## Trunk

For each worktree owner, fetch `origin`. Fetch `upstream` when that remote exists. Do not
prune. Use the primary checkout for a primary owner, or
`git --git-dir <git-dir> --work-tree <git-dir>` for a submodule owner.

The trunk remote is `upstream` when it exists, and `origin` otherwise. The trunk branch
is `develop` when that remote has it, and `main` otherwise. Call that ref the trunk.

## Safe to delete

Delete a linked worktree only when every point below is true. Do not loosen a point to
catch one more directory.

- The directory exists.
- It is not the checkout this chat is running in.
- The worktree owner's `git worktree list --porcelain` has no `locked` line for it.
- It is clean. `git status --porcelain --untracked-files=all` is empty in the worktree
  and in each checked-out submodule. Ignored files do not count. Do not pass `--ignored`.
- It is not detached, or the detached HEAD is an ancestor of the trunk.
- Its commits are already on the trunk. `git merge-base --is-ancestor HEAD <trunk>`
  exits 0.

A squash or rebase merge is not an ancestor of the trunk. When the ancestry check fails
and the worktree has a branch:

- Resolve `<owner>/<repo>` from the worktree owner's own remote URL. A submodule owner
  can point at the same GitHub repository as another owner.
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
That branch is not a keeper. Keepers are listed under Branches to keep. Put a detached
HEAD, and a worktree on a keeper, on a second command without `--delete-branch`. The
script uses `git branch -d` and leaves a branch that is not in the current tip. A
worktree can be gone while that branch remains. The branch sweep below retries that
branch. Report a branch the sweep also leaves.

```bash
../org-shared/llm/scripts/remove-worktree.sh --delete-branch ../worktrees/podverse_feature_example
```

The script also recognizes linked worktrees owned by submodule git dirs; pass their paths
the same way.

Do not pass `--force`. Do not run `git worktree remove` or `git worktree prune`. Do not
delete a remote branch or push here; that is the Remote branches section.

When the script refuses a path, leave that worktree. Do not retry with `--force`. Put it
in the kept list with the script's reason.

## Keep

Keep a worktree when any safe point fails. That includes uncommitted files, commits that
are not on the trunk, an open pull request, a closed pull request that did not merge, a
locked worktree, a detached HEAD that is not in the trunk, a missing directory, a
submodule commit the script will not drop, a fetch or `gh` failure, and the worktree this
chat is running in.

## Branches to keep

Never delete these, and do not list them. The same names apply on a remote.

- `main`, `master`, `develop`, `staging`, `production`, `trunk`, and `gh-pages`
- The repository's default branch. Read it with
  `gh repo view <owner>/<repo> --json defaultBranchRef --jq .defaultBranchRef.name`
  and with `git symbolic-ref refs/remotes/<remote>/HEAD`.
- A branch checked out in any worktree, including the primary checkout. A linked
  worktree's branch is handled above, not in the sweep below.
- A branch GitHub marks protected. Read `.protected` from
  `gh api repos/<owner>/<repo>/branches/<branch>`. A 404 means the branch is not on that
  remote. Any other failure means you cannot tell: do not delete it, and list it.

When a name is not in that list and you still cannot tell whether the branch is
long-lived, do not delete it. List it under Do not delete, or under Cannot remove.

## Branches with no worktree

After the worktree pass, sweep local branches that no worktree has checked out. Run this
for each worktree owner, including an owner that had no linked worktrees. Use the primary
checkout for a primary owner, or `git --git-dir <git-dir> --work-tree <git-dir>` for a
submodule owner.

List them with `git branch --format='%(refname:short)'`. Skip a keeper. Skip a branch
named on a `branch refs/heads/<name>` line in that owner's `git worktree list --porcelain`.

A remaining branch is safe to delete only when every point below is true. Use the branch
tip where the worktree checks use `HEAD`. Do not loosen a point.

- `git fetch` and `gh` succeeded for that repository. When either failed, delete nothing
  further in that repository.
- No pull request for that head is `OPEN`. Use the same `gh pr list` lookup as a
  worktree. Reuse a lookup you already made for that branch.
- The tip is already on the trunk. `git merge-base --is-ancestor <branch> <trunk>`
  exits 0, or the squash or rebase rule passes: a `MERGED` result, no `OPEN` result,
  and the tip is that result's `headRefOid` or an ancestor of it.

A `CLOSED` result that was not merged stays, and so does a branch with no pull request,
unless the ancestor check passed.

Delete a safe branch from its owner:

```bash
git branch -d feature/example
```

For a submodule owner, run
`git --git-dir <git-dir> --work-tree <git-dir> branch -d feature/example` instead.

When `git branch -d` refuses and the trunk check above passed, the commits are already
on the trunk and the primary checkout is not. Delete that ref with `git branch -D` for
that branch only. Do not use `-D` when the trunk check did not pass. Do not use `-D` on
a keeper. Do not switch the primary's branch. Do not pass `--force` to the remove
script. Local branch deletion does not push.

When `-d` or that `-D` refuses, leave the branch.

## Remote branches

After the local sweep, classify remote heads on each remote whose owner is the owner
argument. Deduplicate remotes by repository URL so a submodule owner that shares a remote
with its primary is not swept twice. Confirm the head still exists with one
`git ls-remote --heads <remote>` per unique remote. Skip a remote-tracking ref the remote
no longer has. Skip a keeper, and do not mention those names in the reply.

Before deleting any remote branch in a repository, run the protected-branch check. The
remove script runs it again and refuses every deletion in that repository when it fails:

- Read the **Protected repos** table in `docs/BRANCH-PROTECTION.md` from the org-shared
  checkout. The repository's row lists the required protected branches. A repository
  absent from that table, including one in **Private repos on GitHub Free**, fails the
  check.
- GitHub's protected branch names must be non-empty and exactly equal the documented
  list: no missing branch and no extra branch. Read them with:

```bash
gh api "repos/<owner>/<repo>/branches?per_page=100" --paginate --jq '.[] | select(.protected) | .name'
```

- Each documented protected branch must have `deletion`, `non_fast_forward`, and
  `pull_request` rules. Read them with
  `gh api repos/<owner>/<repo>/rules/branches/<branch>`.

When `gh` fails, there are no protected branches, a required rule is missing, or the sets
differ, delete no remote branch in that repository. Keep them all and list them under Do
not delete with the reason. Do not loosen the check.

A remote head is safe to delete only when every point below is true:

- `git fetch` and `gh` succeeded for the repository, and the remote URL belongs to the
  repository passed as `--repo`.
- The protected-branch check passed for the repository.
- No pull request for that head is `OPEN`.
- The remote tip is already on the trunk: either an ancestor of the trunk, or the head of
  a `MERGED` pull request in the trunk repository whose base is the trunk branch.
- No worktree is on that branch, and this sweep did not keep a local branch of the same
  name.

Anything else stays. That includes an open pull request, commits that are not on the
trunk, a closed pull request that did not merge, a merged pull request into another base,
a remote tip that moved past the merged SHA, a local branch this sweep kept, a missing or
mismatched protected-branch set, and a lookup you could not finish.

Delete safe remote branches from the primary checkout with the remove script:

```bash
../org-shared/llm/scripts/remove-remote-branch.sh --repo owner/repo --remote origin feature/example
```

From the org-shared primary the script is `llm/scripts/remove-remote-branch.sh`. Pass
`--repo <owner>/<repo>` for that remote and all safe branches on one command. The script
checks the remote URL, protected branches and their required rules, fetches origin and
upstream, resolves the trunk, and enforces the open-PR, merged-PR base, worktree, local
branch, and fetched-tip checks above. It refuses a keeper or protected branch. Do not run
`git push --delete` directly. Do not pass `--force`, do not delete a remote branch that did
not pass the safe checks, and do not push anything else. When the script refuses a branch
or repository, leave it and list it with the script's reason.

## Reply

Delete the safe worktrees, then the safe local branches, then the safe remote branches
that pass the protected-branch check. Then list the results.

Name each worktree you removed. When its branch was removed with it, say so. Worktrees
you kept go in two groups:

1. **Not merged.** Path under `worktrees/`, branch, and why. An open pull request gets its
   URL. Uncommitted files and commits that are not on the trunk belong here.
2. **Unsure.** Path, branch, and what you could not confirm. Do not delete these.

Local branches that have no worktree go in two groups. Leave keepers out.

1. **Delete.** Repository and branch. These are the ones this command removed, including
   a branch the worktree script left and this sweep removed.
2. **Do not delete.** Repository, branch, and why.

Remote branches, in two groups. Leave keepers out.

1. **Delete.** Repository, remote, and branch. These are the ones this command removed.
2. **Do not delete.** Repository, remote, branch, and why. An open pull request gets its
   URL. When a repository fails the protected-branch check, say why and list its remote
   branches here.

When a worktree was removed and its branch is still present after the branch sweep, say
that on the worktree line. When no checkout on disk matches that owner, say so. When a
matching checkout has no linked worktrees, say that, then still list its branches.
