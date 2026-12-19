# `abcparityreview`

Review merged pull requests since the last parity checkpoint. Report serious feature-parity
gaps. Fix those gaps only when the operator asks.

## Repo

The word immediately after the command is the repo. Do not infer it from the open workspace,
the open files, or a GitHub URL. If that word is missing, ask and stop.

Valid repo words today:

- `podverse`

Any other word is invalid. Ask and stop. When a later repo gets a parity review, add its word
here and add a section named for that repo. Follow only that repo's section.

## Checkout

Use the checkout of the named repo. If that checkout is missing, or more than one checkout of
that repo is open, ask and stop.

Run the submodule check from that checkout. Stop if it fails.

## Checkpoint

The checkpoint is a local gitignored file:

`<checkout>/.artifacts/parity-review/checkpoint.md`

If that file is missing, or it has no left-off commit, ask the operator which commit to start
the review from. Stop until they answer. Do not invent a start commit, a time window, or a
release tag.

When the checkpoint has a left-off commit, start after that commit. Do not ask for a start
commit.

## Window

Fetch the repo trunk. The trunk is `develop` when the repo has that branch, and `main`
otherwise.

The review window is every merge on `origin/<trunk>` after the start commit, through the
current tip. List those pull requests. If the window is empty, say so, leave the checkpoint
unchanged, and stop.

Read each pull request in the window. Use the repo section for the parity axes.

## Review

A serious gap is accidental missing parity on an axis that repo names. Record an intentional
divergence instead of treating it as a gap. Carry forward every intentional divergence already
in the checkpoint unless this window changed that behavior.

If the checkpoint names an open parity pull request, do not reopen those gaps while that pull
request is still open. After it merges, include that merge in the next window.

Report:

- the start commit and the tip commit
- each pull request reviewed
- serious gaps, with the surfaces that disagree
- intentional divergences kept or added
- whether any product change is needed

A bare `abcparityreview <repo>` stops after that report. Do not edit product code unless the
same message asks to fix the gaps, or the operator asks after seeing the report.

## Fixes

When the operator asks to fix serious gaps:

- Search open issues. File one issue per gap before the first product edit.
- Follow that repo's Git and publish section.
- Keep recorded intentional divergences.

## Write the checkpoint

After a completed review, rewrite the checkpoint. Keep it local. Do not commit it.

Record:

- previous left-off commit
- review start commit and subject
- last checked commit, subject, and time
- left-off commit
- merged pull requests reviewed
- gaps found, gaps fixed, and any open parity pull request
- intentional divergences
- worktree, branch, and commit when a fix branch exists

The next pass starts after the left-off commit.

## podverse

`abcparityreview podverse` follows this section. Do not follow a later repo section.

GitHub repo: `podverse/podverse`. Trunk: `develop`.

Parity axes:

- Podcasting 2.0 medium: podcast, music, video, and related types
- Add by RSS vs indexed
- Web vs mobile

Read these before judging a gap:

- **add-by-rss-parity-sync**
- **add-by-rss-components-sync**
- **cross-surface-change-impact**

Diverging on purpose is allowed. Diverging by accident is a gap.
