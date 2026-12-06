# 01: Podverse release notes for 5.6.0

Read `00-INDEX.md` first. Follow **abcreleasenotes** for `podverse`. This plan only
adds the git path: the notes land through a pull request, not a direct push of
`develop`.

## Why this is first

`origin/develop` still has entry files under `release-notes/scratchpad/` and a
tracked `release-notes/scratchpad.md`. Staging sync and store builds refuse until
those are gone. `release-notes/5.6.0.md`, `release-notes/mobile/5.6.0.md`, and
`release-notes/mobile/5.6.0.android.md` already exist. Update them in place. Do
not start `5.6.1` and do not bump the version.

The scratchpad line that still says `make link` in `../org-dev-env` is inside an
entry file. Consuming that file removes it. Do not edit it by hand first.

## Checkout

```bash
git -C /Users/mitcheldowney/repos/pv/podverse fetch origin develop
git -C /Users/mitcheldowney/repos/pv/podverse worktree add -b chore/release-notes-5-6-0 /Users/mitcheldowney/repos/pv/podverse_chore_release_notes_5_6_0 origin/develop
```

Do not edit the primary checkout. If the worktree or the branch already exists,
stop and report `git status --short`.

## Notes

Compare against the last `5.6.0-staging.*` tag, not against `5.5.2`. Read every
scratchpad entry and `release-notes/scratchpad.md`. Drop tooling, docs, and
dependency bumps a user would not notice. Keep Graphite and Graphite Light in the
store and web files. They are on web, management, and mobile.

`release-notes/mobile/5.6.0.android.md` replaces the shared store file for Play.
Read it. If this cut should say the same thing on both stores, delete that android
file so Play uses `5.6.0.md`. If Play still needs different text, update the
android file too. Do not leave Play on notes that omit this cut.

Stay inside the skill's length limits. Delete every entry file you consumed.
Leave `release-notes/scratchpad/README.md`.

## Git

Commit on `chore/release-notes-5-6-0`, push `git push -u origin chore/release-notes-5-6-0`,
and open a pull request into `develop`. Comment `/test` on that pull request only.
Merge with a merge commit after `validate` succeeds. If `validate` fails on the
token CSS path or a missing module, fix it on this branch and wait again. Do not
merge a failing check.

## Done when

`origin/develop` has no scratchpad entry files, `release-notes/5.6.0.md` is
non-empty, and the store file the build will read is non-empty.
