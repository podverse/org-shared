# `abcfixandmerge`


## Pull request URL

There is no repo word. Do not ask which repo. The operator gives the keyword and the
pull request URL:

```text
abcfixandmerge https://github.com/org/repo/pull/123
```

The URL is the next word. One pull request. If it is missing, or more than one URL was
given, ask for the URL and stop. A bare number is not enough. Do not guess which open
pull request.

The URL path is `https://github.com/<owner>/<name>/pull/<number>`. That `owner/name` is
the repository. Find the local checkout whose `origin` remote is that repository: look
through the open workspace folders and their sibling checkouts, and compare
`git remote get-url origin` (ignore a trailing `.git`, and treat `https://` and `git@`
as the same host). Keep the primary checkout read-only; work happens in a sibling
worktree. When none match, stop and name `owner/name`. Do not clone.

## What the operator is asking

Review that pull request, fix it when a change is needed, and merge it into the
repository trunk when the result is safe enough. This is best effort. Local lint,
type-check, and unit tests are allowed. Do not comment `/test`. Do not wait for
continuous integration.

Do this in the invoking chat. Do not hand the operator the commit, the push, or the
merge to paste. Run them.

## Repositories

This command applies to the next-generation Podverse organization repositories and the
MetaBoost repositories:

- `podverse/podverse`
- `podverse/org-shared`
- `podverse/partytime`
- `podverse/k.podcastdj.com`
- `podverse/renovate-config`
- `podverse/agent-tools`
- `podverse/pv-nixos-flake`
- `podverse/podverse-feed-examples`
- `podverse/metaboost`
- `v4v-io/metaboost-registry`
- `podverse/metaboost.cc`

Stop when `owner/name` is not in that list. Do not open v4 / OGen / Legacy repositories.
That includes `podverse-api`, `podverse-web`, `podverse-rn`, `podverse-fdroid`,
`podverse-shared`, `podverse-ops`, `podverse-ansible`, `webln-v4v`, and
`lovegaoshi-react-native-track-player`. Also stop for the split-era v5 repositories
that the monorepo replaced.

## Trunk

Merge into the branch ordinary pull requests use in that repository.

- `develop` for `podverse/podverse`, `podverse/metaboost`, and `podverse/partytime`
- `main` for every other repository in the list above

The pull request `baseRefName` must be that trunk. Stop when the base is `staging`,
when a `develop` repository's pull request targets `main`, or when the base is any
other branch. A Partytime or product release into `main` stays with the release
procedure.

## What this command allows

Invoking `abcfixandmerge <pull-request-url>` reviews that pull request, commits and
pushes its head branch when a fix is needed, and merges the pull request into the
trunk named above.

Allowed, on that pull request's head branch only, after `git status` shows that
branch and no other:

- Fetch `origin` for the head branch and the base branch
- Use or create a sibling worktree for the head branch (**git-worktree-sibling**). The
  primary checkout stays read-only
- Fast-forward that local branch to `origin/<head>` when it is behind and the
  fast-forward is possible
- `git merge --no-commit --no-ff origin/<base>` when the pull request conflicts with
  the trunk
- Edits that make the pull request safe to merge
- `git add` and `git commit` of those fixes
- `git push origin <branch>` with the real branch name, no force
- `gh pr merge --merge` of that pull request only when required reviews and checks are
  satisfied and GitHub accepts the merge without bypassing branch protection

The head branch is not `develop`, `staging`, `main`, or the repository's default branch.

Still forbidden:

- A commit or push onto `develop`, `staging`, `main`, or the repository's default branch
- A push of any other branch
- Force push, tags, releases, and publish scripts
- `gh pr merge --admin` or any other branch-protection bypass; if a required check or
  review blocks the merge, stop and tell the operator
- Squash merge, rebase merge, and `gh pr merge --squash` or `--rebase`
- Commenting `/test`, waiting for GitHub checks, or treating a missing check as a
  reason to stop
- Deleting a branch or a worktree
- `git merge -X ours`, `git merge -X theirs`, squash, or rebase of the head branch
- Stashing the operator's other work
- Merging a fork pull request

## Pull request

From the matching primary checkout (read-only), read the pull request:

```bash
gh pr view <url> --json number,url,state,isCrossRepository,headRefName,baseRefName,title,body,files
```

Stop when any of these is true:

- `gh` cannot read the pull request
- `state` is not `OPEN`
- `isCrossRepository` is true (the head branch is on a fork)
- The head repository is not this checkout's `origin`
- `headRefName` is `develop`, `staging`, `main`, or the repository's default branch
- `baseRefName` is not the trunk for that repository

Record the head name, the base name, and the pull request URL. Use those names exactly
in later commands.

## Worktree

Do not switch the primary checkout. Follow **git-worktree-sibling** for the
directory: the checkout's directory name, then `_`, then the branch name with each
`/` and each `-` replaced by `_`. The directory is a sibling of the primary checkout.

1. `git fetch origin <head> <base>` from the primary checkout.
2. `git worktree list`.
3. When a worktree already has the head branch, use it. When it has uncommitted work
   that is not an in-progress merge of this same base, stop. Do not stash. When it is
   clean and behind `origin/<head>`, `git merge --ff-only origin/<head>`. When that
   fast-forward fails, stop.
4. When the branch is not checked out, add a worktree at the sibling path. When the
   sibling directory exists and is not this branch, stop and name the collision.
   When the local branch does not exist, track the remote tip:

```bash
git worktree add --track -b <head> ../<checkout>_<slug> origin/<head>
```

   When the local branch exists and is not checked out, add a worktree for that
   branch, then fast-forward it the same way.
   When the primary checkout has the head branch checked out, stop and ask the operator
   to move it; do not switch or edit the primary checkout.
5. When the checkout has `.gitmodules`, run `git submodule update --init --recursive`
   from the worktree root. When that checkout uses `org-shared`, `org-shared/llm/MARKER`
   must be readable before edits.
6. Set up the worktree the way that repository already does when a local check needs
   installed dependencies. Load the Nix env when a command needs Node.
7. When this chat's workspace is still the primary checkout, edit with absolute paths
   under the worktree.

## Review

Read the pull request body, the diff against `origin/<base>`, and any linked issue.
Decide whether the change is safe to merge as it stands.

A pull request is safe enough when all of these are true:

- The diff does what the pull request says
- It does not commit a secret, a credential, or private personal data
- It does not include unrelated damage
- Merge conflicts with the trunk are resolved
- The local checks below pass

When a needed fix is clear, make it. When the pull request is unsafe and the fix needs
a product decision, or the change should not land, stop. Do not merge. Say why.

## Conflicts

When GitHub reports the pull request cannot merge cleanly, merge `origin/<base>` into
the head branch and resolve the conflicts. Follow the same conflict rules as
**abcmcfix**: keep both sides when that is mechanical, regenerate a conflicted
lockfile, and stop and ask when both sides change the same behavior and either reading
is plausible.

## Local checks

Run the checks normal agent work would run for the files this pull request touches.
Fix a failure this pull request caused, then run the check again. Do not run API
integration, web E2E, or mobile Maestro.

- **podverse** and **metaboost:** lint, type-check, and the narrow unit test for the
  touched code
- **partytime:** `npm test` from the repo root
- **org-shared:** `node agent-tools/guidance-inventory/check.mjs` when guidance files
  changed, `python3 llm/hooks/test_shell_approval.py` when the approval hook changed,
  and the package build and tests when a package under `packages/` changed
- Any other repository in the list: that repository's own lint and unit tests when it
  has them

Do not comment `/test`. A missing or pending GitHub check is not a stop.

## Commit and push

When the worktree has changes:

1. Confirm HEAD is the pull request's head branch, and that branch is not `develop`,
   `staging`, `main`, or the repository's default branch.
2. Commit only the files this command changed. Leave secrets out.
3. `git push origin <branch>` with the real branch name. No force.
   When the push is rejected, stop. Do not force-push.

When the worktree is clean, skip the commit and the push.

## Merge

Merge with a merge commit only when the pull request's required reviews and checks are
satisfied without bypass:

```bash
gh pr merge --merge <url>
```

When GitHub refuses that merge because a required check or review is missing, stop and
report what is missing. Never use `--admin` or another branch-protection bypass. Do not
squash or rebase. After the merge, confirm
`gh pr view <url> --json state,mergedAt,url` shows `MERGED`.

## Reply

Give the pull request URL. Say whether it merged, and name any fix this command pushed.
When it did not merge, say why.

Leave the worktree in place. Do not remove it, and do not delete the branch. Give the
operator a worktree-remove command for that directory only, from the primary checkout,
and do not run it. Pass `--delete-branch` only after the pull request is merged. Use
`../org-shared/llm/scripts/remove-worktree.sh`, which removes a worktree that has a
submodule checked out. Do not paste `git worktree remove` or `git worktree prune`.

```bash
../org-shared/llm/scripts/remove-worktree.sh --delete-branch ../podverse_feature_example
```
