# `abcreleasenotes`


## Repo

The word immediately after the command is the repo. Do not infer it from the open
workspace, the open files, or a GitHub URL. If that word is missing, or it is not
`podverse` or `metaboost`, ask and stop.

## Scratchpad layout

Each branch writes one file under `release-notes/scratchpad/`. The file name is the
branch name with `/` replaced by `-`, plus `.md`
(`feature/play-start-spinner` → `release-notes/scratchpad/feature-play-start-spinner.md`).
Later commits on that branch append to the same file. Do not edit another branch's file.

`release-notes/scratchpad/README.md` stays in git and is never an entry file. Feature work
does not edit it. When nothing is unreleased, that README is the only file in the
directory.

A leftover `release-notes/scratchpad.md` from the old single-file layout may still hold
entries. Read it when it exists and has non-whitespace (Podverse) or has more than the
MetaBoost description line. After those entries are in the notes, delete that file.

How entries get into a branch file: **release-notes-scratchpad**.

## Structured fragments and scripted stitching

Agents and humans should write structured scratchpad fragments so routine release notes do
not need an LLM session. The deterministic stitcher in
`scripts/alpha-deploy/release_notes.py` reads them through
`run-alpha-deploy.sh stitch-notes --product <product>` and automatically during `ship` (see
[ALPHA-DEPLOY](/docs/ALPHA-DEPLOY.md#release-notes-fragment-format)). Keep the free-form
format below only as the manual fallback; the stitcher fails with an actionable message on
legacy/free-form fragments instead of inventing notes.

Format:

```markdown
---
order: 20
audiences: github, web
category: added
---

## Short title

Order: 30
Audiences: github, web, mobile
Category: fixed

### GitHub
- GitHub bullet text, with continuation lines indented.

### Web
- Web bullet text.

### Mobile
- Mobile bullet text.
```

- Frontmatter is required; all keys are optional. `order` is an integer (default `100`,
  lower sorts first), `audiences` is `github`, `web`, `mobile`, or `none` (Podverse supports
  all; MetaBoost supports `github` only), and `category` is `added`, `changed`, `fixed`,
  `security`, `operator`, or `removed` (default `changed`).
- A file may hold multiple `##` entries; a file without `##` is one implicit entry. Entry
  lines `Order:`, `Audiences:`, and `Category:` override file defaults.
- Plain `- ` bullets go to the entry's default audiences (so one entry can target multiple
  audiences with the same text). `### GitHub`, `### Web`, and `### Mobile` sections target
  exactly the named audience with audience-specific text; an entry that uses only sections
  ignores the default audiences. `Audiences: none` is internal-only: consumed with no note.
  Bullets outside sections mixed with sections still require a non-`none` default
  `audiences` value.
- The stitcher preserves existing bullets in `release-notes/X.Y.Z.md` (and
  `release-notes/web/X.Y.Z.md` / `release-notes/mobile/X.Y.Z.md`), appends new bullets in
  `(order, category, fragment path, document order)`, deduplicates exact bullets, enforces
  the product bullet/character limits and required non-empty note files by failing clearly,
  writes notes, then deletes consumed fragments. Keep `release-notes/scratchpad/README.md`;
  failures change nothing.
- Manual fallback: for legacy/free-form fragments, a non-empty leftover
  `release-notes/scratchpad.md`, invalid structured fragments, or over-limit notes, either
  convert/fix the fragments or run the manual steps below (or the operator uses
  `prepare-notes` and `ship --notes-worktree <product>=<path>`).

## metaboost

`abcreleasenotes metaboost` follows this section. Do not follow ## podverse. MetaBoost has no
mobile app. This command writes `release-notes/X.Y.Z.md` and deletes the scratchpad entry
files it consumed. Do not publish.

The scratchpad is the raw record. Release notes are what a reader of each audience gets. This
skill decides, for every scratchpad entry, which audience it belongs to, writes
`release-notes/X.Y.Z.md`, and deletes the consumed entry files in the same change.

### Files

The formal version is the root `package.json` version with any `-suffix` removed (`0.1.16`).

| File                                   | Audience       | Limits              | Required by                                             |
| -------------------------------------- | -------------- | ------------------- | ------------------------------------------------------- |
| `release-notes/scratchpad/<branch>.md` | Agents         | Entry text only     | Staging sync refuses while any entry file remains       |
| `release-notes/scratchpad/README.md`   | Agents         | Stable; not entries | Must stay; never deleted by this command                |
| `release-notes/X.Y.Z.md`               | GitHub release | At most six bullets | Staging validate, both sync scripts, and main promotion |

Audiences inside the GitHub file:

- **web and management-web:** a person using those apps would notice or benefit. Plain words,
  benefit first.
- **api, management-api, and metaboost-signing:** technical. Breaking changes first, then added,
  changed, fixed, and short operator steps (env vars, migrations).

No store notes. This repo has no mobile app.

Update `release-notes/X.Y.Z.md` in place across every staging cut of that version. It already
holds what earlier cuts shipped. Add to it. Do not start a new file for a staging tag.

### Steps

1. **Read every scratchpad entry source.** Collect entries from:
   - every `release-notes/scratchpad/*.md` except `README.md`
   - `release-notes/scratchpad.md` when it still exists and has more than the description line
     `Unreleased change entries. abcreleasenotes moves them into release notes and removes them.`
   If the fragments are structured, prefer the deterministic stitcher described above
   instead of hand-merging. If there are no entries and the operator did not ask for a
   draft, report that there is nothing to convert and stop.
2. **Check each entry against the code** when an entry is vague. Read the diff or the commit it
   names. Never write a note the change does not support.
3. **Sort each entry** into the GitHub file, or drop it:
   - **web or management-web:** a person using that app would notice or benefit.
   - **api, management-api, or metaboost-signing:** server behavior, API contracts, the signing
     package, and operator steps.
   - **None:** tests, refactors with no behavior change, tooling, CI, docs, abcmemory, plans,
     and internal config nobody running the software must act on.
4. **Write the notes.** Merge with the bullets already in `release-notes/X.Y.Z.md`. Put
   user-facing bullets first, then technical ones. Combine related bullets. Stay at six or
   fewer. When the file would go over that, drop the least important bullet. Remove a bullet an
   entry now contradicts.
5. **Delete every entry file that was read.** Remove each `release-notes/scratchpad/*.md` that
   is not `README.md`, and remove `release-notes/scratchpad.md` when it was present. Leave
   `release-notes/scratchpad/README.md` in place. Do not recreate an empty `scratchpad.md`.
6. **Report** in one short list: each entry and that it went into the GitHub file, or that it
   was dropped and why.    Then give the operator the commit (fish-safe). The push is to `develop`, which is
   protected:

```bash
git add release-notes
git commit -m 'Write release notes for X.Y.Z from the release scratchpad.'
git push origin develop
```

The commit belongs on the branch the release is cut from (`develop` for a staging sync). The
staging sync checks the scratchpad on `develop`, not on a feature branch.

### Drafting without entries

When the scratchpad has no entries but the operator asks for notes (or work landed before the
scratchpad existed), draft from the commits since the last staging tag of this version, or
since the last formal tag when there is none:

```bash
LAST_TAG="$(git tag --list --sort=-v:refname | rg '^[0-9]+\.[0-9]+\.[0-9]+(-staging\.[0-9]+)?$' | head -1)"
git log --no-merges --format='%h %s' "$LAST_TAG"..HEAD
```

Treat each commit as a scratchpad entry and run steps 2 to 6.

### Don't

- Don't paste scratchpad text verbatim. It is more detailed than any audience needs.
- Don't put internals, ticket numbers, or plan names in web or management-web bullets.
- Don't write store notes.
- Don't run the staging sync or `git commit` yourself.
- Don't delete `release-notes/scratchpad/README.md`.

## podverse

Follow the rest of this skill. The scratchpad, store notes, and web notes are Podverse files.

The scratchpad is the raw record; release notes are what a reader of each audience gets. This
skill decides, for every scratchpad entry, which notes it belongs in, writes those notes, and
deletes the consumed entry files in the same change.

How entries get into a branch file: **release-notes-scratchpad** rule.

## Files

The formal version is the root `package.json` version with any `-suffix` removed (`5.5.3`).

| File                                   | Audience                                             | Limits                               | Required by                                                   |
| -------------------------------------- | ---------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------- |
| `release-notes/scratchpad/<branch>.md` | Agents                                               | Entry text only                      | Staging sync and store builds refuse while any entry remains  |
| `release-notes/scratchpad/README.md`   | Agents                                               | Stable; not entries                  | Must stay; never deleted by this command                      |
| `release-notes/X.Y.Z.md`               | GitHub release (developers, self-hosters, operators) | At most six bullets                  | Staging sync, preflight, main sync                            |
| `release-notes/mobile/X.Y.Z.md`        | App Store and Play (regular users)                   | At most four bullets, 500 characters | Store build and submit                                        |
| `release-notes/web/X.Y.Z.md`           | Web users                                            | At most six bullets                  | Nothing yet; the web app does not display it                  |

Optional store overrides `release-notes/mobile/X.Y.Z.ios.md` and `.android.md` follow
**release-notes-suggest**.

Each version file is updated in place across every staging cut and store build of that version.
It already holds what earlier cuts shipped. Add to it; do not start a new file for a staging tag.

## Steps

1. **Read every scratchpad entry source.** Collect entries from:
   - every `release-notes/scratchpad/*.md` except `README.md`
   - `release-notes/scratchpad.md` when it still exists and has non-whitespace
   If the fragments are structured, prefer the deterministic stitcher described above
   instead of hand-merging. If there are no entries and the operator did not ask for a
   draft, report that there is nothing to convert and stop.
2. **Check each entry against the code** when an entry is vague. Read the diff or the commit it
   names. Never write a note the change does not support.
3. **Sort each entry** into one or more destinations, or none:
   - **Store notes:** a mobile app user would notice or benefit. Plain words, benefit first.
   - **Web notes:** a web user would notice or benefit. Plain words, benefit first.
   - **GitHub notes:** everything a store or web note says, plus server behavior, API contract
     changes, and operator steps (env vars, migrations, GitOps keys). Short operator notes.
   - **None:** tests, refactors with no behavior change, tooling, CI, docs, abcmemory, plans, and
     internal config nobody running the software must act on.
4. **Write the notes.** Merge with the bullets already in each version file. Combine related
   bullets, lead with what that audience cares about most, and stay inside the limits above.
   When a file would go over its limit, drop the least important bullet rather than cramming.
   Remove a bullet an entry now contradicts (a later fix replaced it).
5. **Delete every entry file that was read.** Remove each `release-notes/scratchpad/*.md` that
   is not `README.md`, and remove `release-notes/scratchpad.md` when it was present. Leave
   `release-notes/scratchpad/README.md` in place. Do not recreate an empty `scratchpad.md`.
6. **Report** in one short list: each entry and where it went, or that it was dropped and why.
   Then give the operator the commit (fish-safe). The push is to `develop`, which is
   protected:

```bash
git add release-notes
git commit -m 'Write release notes for X.Y.Z from the release scratchpad.'
git push origin develop
```

The commit belongs on the branch the release is cut from (`develop` for a staging sync). The
staging sync checks the scratchpad on `develop`, not on a feature branch.

## Drafting without a scratchpad

When the scratchpad has no entries but the operator asks for notes (or work landed before the
scratchpad existed), draft from the commits since the last staging tag of this version, or since
the last formal tag when there is none:

```bash
LAST_TAG="$(git tag --list --sort=-v:refname | rg '^[0-9]+\.[0-9]+\.[0-9]+(-staging\.[0-9]+)?$' | head -1)"
git log --no-merges --format='%h %s' "$LAST_TAG"..HEAD
```

Treat each commit as a scratchpad entry and run steps 2 to 6.

## Don't

- Don't paste scratchpad text verbatim. It is more detailed than any audience needs.
- Don't put internals, ticket numbers, or plan names in store or web notes.
- Don't put the GitHub file into a store, or the store file into GitHub, unless they are
  intentionally the same.
- Don't run the staging sync, a store build, or `git commit` yourself.
- Don't delete `release-notes/scratchpad/README.md`.
