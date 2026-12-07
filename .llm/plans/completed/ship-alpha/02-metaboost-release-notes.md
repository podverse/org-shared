# 02: MetaBoost release notes for 0.1.16

Read `00-INDEX.md` first. Follow **abcreleasenotes** for `metaboost`. This repo
has no mobile app and no store notes. The notes land through a pull request.

## Why this is first

`origin/develop` has no `release-notes/0.1.16.md`. The staging sync refuses a
missing or empty file. Entry files are under `release-notes/scratchpad/`, and
`release-notes/scratchpad.md` still has entries (Nodemailer 10, web-push 4).
Create `release-notes/0.1.16.md`. Do not start another version and do not bump.

## Checkout

```bash
git -C /Users/mitcheldowney/repos/pv/metaboost fetch origin develop
git -C /Users/mitcheldowney/repos/pv/metaboost worktree add -b chore/release-notes-0-1-16 /Users/mitcheldowney/repos/pv/metaboost_chore_release_notes_0_1_16 origin/develop
```

Do not edit the primary checkout. If the worktree or the branch already exists,
stop and report `git status --short`.

## Notes

Compare against the last `0.1.16-staging.*` tag. The current pin is
`0.1.16-staging.2`; re-check. Read every scratchpad source the skill names.
Shared tokens and the move of the corpus into `org-shared/dev-env` are operator
or local-dev notes, not web bullets, unless a person using the site would see a
difference. Drop tooling and docs.

Delete every entry file you consumed, including `release-notes/scratchpad.md`
after its entries are in the GitHub file. Leave
`release-notes/scratchpad/README.md`.

## Git

Commit on `chore/release-notes-0-1-16`, push
`git push -u origin chore/release-notes-0-1-16`, and open a pull request into
`develop`. Comment `/test` on that pull request only. Merge with a merge commit
after `validate` succeeds. If `validate` fails on the token CSS path or a missing
module, fix it on this branch and wait again. Do not merge a failing check.

## Done when

`origin/develop` has a non-empty `release-notes/0.1.16.md` and no scratchpad
entry files.
