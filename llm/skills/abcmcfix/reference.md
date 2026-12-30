# `abcmcfix`

## Pull request URL

There is no repo word. Do not ask which repo. The operator gives the keyword and the
pull request URL:

```text
abcmcfix https://github.com/org/repo/pull/123
```

The URL is the next word. One pull request. If it is missing, or more than one URL was
given, ask for the URL and stop. A bare number is not enough. Do not guess which open
pull request.

The URL path is `https://github.com/<owner>/<name>/pull/<number>`. That `owner/name` is
the repository. Find the local checkout whose `origin` remote is that repository: look
through the open workspace folders and their primary checkouts, and compare
`git remote get-url origin` (ignore a trailing `.git`, and treat `https://` and `git@`
as the same host). Keep the primary checkout read-only; work happens in a linked worktree
under `worktrees/`. When none match, stop and name `owner/name`. Do not clone.

## What the operator is asking

Merge conflict fix. The operator points at a pull request that does not merge
cleanly. Fix those conflicts on its head branch, commit the merge, and push that
branch so review can continue. The operator decides whether to merge the pull
request.

Do this in the invoking chat. Do not hand the operator the commit and the push to
paste. Run them.

## What this command allows

Invoking `abcmcfix <pull-request-url>` fixes that pull request's head branch. Commit and
push that non-protected branch. The root `AGENTS.md` still forbids a merge of the pull
request and a push of a protected branch.

Allowed, on that pull request's head branch only, after `git status` shows that
branch and no other:

- Fetch `origin` for the head branch and the base branch
- Use or create a linked worktree under `worktrees/` for the head branch. The primary
  checkout stays read-only
- Fast-forward that local branch to `origin/<head>` when it is behind and the
  fast-forward is possible
- `git merge --no-commit --no-ff origin/<base>`
- `git add` of the resolved paths
- The merge commit Git prepared (`git commit --no-edit`)
- `git push origin <branch>` with the real branch name, no force

The head branch is not `develop`, `staging`, `main`, or the repository's default branch.

Still forbidden:

- Merging the pull request (`gh pr merge`)
- `gh pr comment`, `gh pr edit`, `gh pr close`, and issue comments
- A commit or push onto `develop`, `staging`, `main`, or the repository's default branch
- A push of any other branch
- Force push, tags, releases, and publish scripts
- Deleting a branch or a worktree
- `git merge -X ours`, `git merge -X theirs`, squash, or rebase
- Stashing the operator's other work

## Pull request

From the matching primary checkout (read-only), read the pull request:

```bash
gh pr view <url> --json number,url,state,isCrossRepository,headRefName,baseRefName
```

Stop when any of these is true:

- `gh` cannot read the pull request
- `state` is not `OPEN`
- `isCrossRepository` is true (the head branch is on a fork)
- The head repository is not this checkout's `origin`
- `headRefName` is `develop`, `staging`, `main`, or the repository's default branch

Merge the pull request's base branch into the head. Record the head name, the base
name, and the pull request URL. Use those names exactly in the merge and the push.

## Worktree

Do not switch the primary checkout. Create or reuse the linked worktree at
`../worktrees/<checkout>_<slug>` from the primary checkout: the checkout's directory name,
then `_`, then the branch name with each `/` and each `-` replaced by `_`.

1. `git fetch origin <head> <base>` from the primary checkout.
2. `git worktree list`.
3. When a worktree already has the head branch, use it. When it has uncommitted work
   that is not an in-progress merge of this same base, stop. Do not stash. When it is
   clean and behind `origin/<head>`, `git merge --ff-only origin/<head>`. When that
   fast-forward fails, stop.
4. When the branch is not checked out, add a worktree under `worktrees/`. When that
   worktree directory exists and is not this branch, stop and name the collision.
   When the local branch does not exist, track the remote tip:

```bash
git worktree add --track -b <head> ../worktrees/<checkout>_<slug> origin/<head>
```

When the local branch exists and is not checked out, add a worktree for that
branch, then fast-forward it the same way.
When the primary checkout has the head branch checked out, stop and ask the operator
to move it; do not switch or edit the primary checkout. 5. When the checkout has `.gitmodules`, run `git submodule update --init --recursive`
from the worktree root. When that checkout uses `org-shared`, `org-shared/llm/MARKER`
must be readable before edits. 6. Do not run `deps:init` or the test suite. When a lockfile has to be regenerated, do it
inside the worktree's Linux `org-sandbox` container with the repository's normal Linux
install so the committed lockfile stays Linux-canonical. Do not run a macOS host lockfile
step and do not use `update-lockfile-linux.sh` for normal dependency changes; release/bump
scripts call that helper internally. 7. When this chat's workspace is still the primary checkout, edit with absolute paths
under the worktree.

## Merge

From the worktree, on the head branch. When a merge of this same base is already in
progress, continue at Conflicts. Do not start a second merge.

```bash
git merge --no-commit --no-ff origin/<base>
```

When Git reports already up to date, stop. When the merge just started and it has no
unmerged paths, run `git merge --abort` and stop. Tell the operator the pull request
has no conflicts to fix. Do not commit. Do not push.

When there are unmerged paths, resolve them, then commit.

## Conflicts

Resolve without asking when both sides can stay, or the conflict is mechanical:
imports, formatting, or two additions that do not change the same behavior.

A generated lockfile is regenerated before the merge commit. Do not hand-merge its
hunks. Resolve `package.json` first when that file conflicts too. Regenerate it inside the
worktree's Linux `org-sandbox` container with the repository's normal Linux workspace install
(for example `npm install --include=optional`). Do not commit a lockfile generated only on
macOS. `scripts/development/update-lockfile-linux.sh` is retained for release/sync/bump scripts
that call it internally, not as a normal developer dependency-change path.

When a `release-notes/scratchpad/<branch>.md` conflicts because `develop` deleted it
(after **abcreleasenotes**) and the branch still has text, keep the branch file when that
text is not already covered by the version notes. Do not recreate a deleted file that is
empty of entries. Parallel branches use different files, so they do not conflict with each
other.

When the `org-shared` submodule pointer conflicts, keep the descendant when one
recorded commit is an ancestor of the other. When the two commits have diverged, stop
and ask. Do not pick a side to finish the push.

Stop and ask when both sides change the same behavior and either reading is
plausible, when two migrations want the same number or the choice could drop or
duplicate data, or when keeping one side would remove the other side's change. Show
both sides, the files, and what each choice changes. Do not pick a side to get
unblocked. Leave the merge in progress in the worktree. Do not commit. Do not push.

A later message in this chat that answers the question continues this command,
including the commit and the push. Do not ask for `abcmcfix` again.

The merge commit contains the resolution only. Do not add unrelated edits.

## Commit and push

After every conflict is resolved and `git status` shows no unmerged paths:

1. Confirm HEAD is the pull request's head branch, and that branch is not `develop`,
   `staging`, `main`, or the repository's default branch.
2. `git commit --no-edit`. That uses the merge message Git prepared. Do not amend.
3. `git push origin <branch>` with the real branch name in the command. No force.
   When the push is rejected, stop. Do not force-push.

Do not merge, comment on, or edit the pull request.

Reply with the pull request URL. Say the conflicts are fixed and pushed, and the
operator can keep reviewing. The operator decides whether to merge.

Leave the worktree in place. Do not remove it, and do not delete the branch. The
pull request still uses that branch. Give the operator a worktree-remove command for
that directory only, from the primary checkout, and do not run it. Do not pass
`--delete-branch`. Use `../org-shared/llm/scripts/remove-worktree.sh`, which removes a
worktree that has a submodule checked out. Do not paste `git worktree remove` or
`git worktree prune`.

```bash
../org-shared/llm/scripts/remove-worktree.sh ../worktrees/podverse_feature_example
```
