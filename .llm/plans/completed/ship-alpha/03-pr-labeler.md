# 03: PR Labeler startup failure

Read `00-INDEX.md` first. This does not gate the alpha deploy or the store
builds. It is the workflow that has failed on every pull request since at least
2026-12-05.

## What is known

Both `podverse/podverse` and `podverse/metaboost` **PR Labeler** runs end
`startup_failure` with no jobs. A recent Podverse run is `47716690122`. The
workflow is `pull_request_target` and one `actions/github-script` step. Podverse
pins that action to a commit. MetaBoost uses `@v9`. The failure started before
the org-shared restructure, so do not start from the token CSS path.

Repo Actions settings allow all actions. Org Actions policy was not readable
with the current `gh` login.

## Do

1. Open the latest startup-failure run in each repo and read the annotation.
   There is no job log.
2. If the annotation is an org policy, billing, or a permission this login
   cannot change, stop and tell the operator the sentence GitHub printed. Do
   not rewrite the workflow to get past that.
3. If the annotation is in the workflow file, fix that cause in a worktree from
   `origin/develop` in each repo that needs it:
   - Podverse: `chore/pr-labeler`, worktree `../podverse_chore_pr_labeler`
   - MetaBoost: `chore/pr-labeler`, worktree `../metaboost_chore_pr_labeler`
4. One pull request per repo, into `develop`, merge commit, no force. Do not
   comment `/test`. This workflow is not the `validate` check.

## Do not

- Do not change label names to dodge a missing label. The workflow comment in
  MetaBoost says labels must already exist.
- Do not add a second labeler.

## Done when

A new pull request in each affected repo runs **PR Labeler** to success, or the
operator has the org-policy sentence and the workflow files are unchanged.

## Result

The startup failure was GitHub's default block on `pull_request_target` for
public repositories. Workflow files were not changed.

GitHub printed: GitHub restricts `pull_request_target` on public repositories by
default. To allow the event trigger, configure an Actions policy.

Both repos already had an active repository policy named Allow PR Labeler,
created 2026-12-06 21:15 CT. It allows `pull_request_target` only for
`.github/workflows/pr-labeler.yml`. MetaBoost pull requests after that policy
succeeded. Podverse had no pull request after it, so an empty confirmation pull
request was opened. PR Labeler succeeded on
https://github.com/podverse/podverse/actions/runs/47747355626. That pull request
was closed without a merge.
