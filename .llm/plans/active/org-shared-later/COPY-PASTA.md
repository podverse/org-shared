# Org-shared later: copy-paste prompts

Plans 01 through 05 are done. `@podverse/org-react-web@0.1.0` is on npm, and both
products adopted it. Those plan files are not kept.
Prompt 06A runs the plan 06 package step. Prompt 07 stays gated.

- Shared web components (05) are done.
- Shared React Native (06) is cleared. It lays groundwork for a future MetaBoost
  mobile app: the theme runtime plus `Button`, `Divider`, and `LoadingSpinner`. Do not
  create that app. Podverse adopts the theme only, after `0.1.0` is on npm.
- Org constants (07) stay gated until two repos copy the same value. Do not publish
  an empty package.

`org-shared-now` is finished. These prompts run from the org-shared checkout. This directory
stays at `.llm/plans/active/org-shared-later/`. Podverse and MetaBoost edits use a new
worktree from `origin/develop`, one branch and one pull request per repo. The procedure is
**Clean branches** in `00-INDEX.md`. Do not edit a primary checkout.

| Prompt | Plan | Cursor model    | Reasoning  | Why                                      |
| ------ | ---- | --------------- | ---------- | ---------------------------------------- |
| 01     | 01   | Cursor Grok 4.7 | extra high | Submodule swap in both monorepos         |
| 02     | 02   | Cursor Grok 4.7 | extra high | Plan-runner paths in both monorepos      |
| 03     | 03   | Cursor Grok 4.7 | extra high | Web, mobile, i18n, and package removal   |
| 04     | 04   | Cursor Grok 4.7 | extra high | Repo rename and env names                |
| 05     | 05   | Cursor Grok 4.7 | extra high | Done. Package 0.1.0 is on npm and both products adopted it |
| 06     | 06   | Cursor Grok 4.7 | extra high | Package step cleared. Runs as prompt 06A |
| 07     | 07   | Cursor Grok 4.7 | extra high | Detailed plan written; implementation gated |

---

- [x] **Prompt 01** complete

Before pasting: the Renovate queue gate is open, and `org-shared-now` plan 06 is on `main`.

**Cursor model:** Cursor Grok 4.7 · **Reasoning:** extra high

```text
Read and execute .llm/plans/active/org-shared-later/01-swap-llm-guidance-submodule.md from the org-shared checkout.

Follow Clean branches. Create worktrees podverse_llm_org_shared_submodule and metaboost_llm_org_shared_submodule from origin/develop before stopping. The history import is already done. Stop before the submodule swap and wait for the operator to reply. The swap runs in those worktrees, not in the primary checkouts. Each repo gets a pull request into develop. Commit, push, and open each pull request into develop; do not merge. No force push.
```

- [x] **Prompt 02** complete

Before pasting: plan 01 is merged in both monorepos, and `org-shared-now` plan 07 is on `main`.

**Cursor model:** Cursor Grok 4.7 · **Reasoning:** extra high

```text
Read and execute .llm/plans/active/org-shared-later/02-point-consumers-at-agent-tools.md from the org-shared checkout.

Follow Clean branches. Edit Podverse and MetaBoost only in new worktrees under worktrees/ from origin/develop (chore/org-shared-agent-tools in each), each with its own pull request into develop. Do not edit the primary checkouts. Scripts use the primary ../org-shared checkout, not the submodule. Commit, push, and open each pull request into develop; do not merge. org-shared uses a pull request into main. Do not commit on main. No force push.
```

- [x] **Prompt 03** complete

Before pasting: `@podverse/org-tokens` is on npm, and plan 01 is merged in Podverse.

**Cursor model:** Cursor Grok 4.7 · **Reasoning:** extra high

```text
Read and execute .llm/plans/active/org-shared-later/03-podverse-adopt-tokens.md.

Follow Clean branches. Edit Podverse only in a new worktree under worktrees/, feature/org-tokens from origin/develop (../worktrees/podverse_feature_org_tokens from org-shared). Do not edit the primary Podverse checkout. File the GitHub issue first. Commit, push, and open the pull request into develop; do not merge. No force push. Do not run tests; end with the operator's verification commands and terminal tab names.
```

- [x] **Prompt 04** complete

Before pasting: the integration branches are merged in both monorepos, and plan 03 has no uncommitted work.

**Cursor model:** Cursor Grok 4.7 · **Reasoning:** extra high

```text
Plan 04 is done. Its file is not kept.

Follow Clean branches. Podverse and MetaBoost edits go in new worktrees from origin/develop (chore/org-dev-env in each), each with its own pull request into develop. Do not edit the primary checkouts. Stop after Part A and wait for the operator. After Part B, commit, push, and open each pull request into develop; do not merge. org-shared uses a pull request into main. Do not commit on main. No force push.
```

- [x] **Prompt 05** complete

Before pasting: plan 03 and `org-shared-now` plan 05 are merged.

**Cursor model:** Cursor Grok 4.7 · **Reasoning:** extra high

```text
Plan 05 is done. Its file is not kept.

This is a future plan. Write the detailed plan it describes in its place. That plan follows Clean branches: one worktree from origin/develop and one pull request into develop per repo, and the implementing agent commits, pushes, and opens the pull request; the operator merges. Open a pull request into org-shared main for the detailed plan. Do not commit on main. Do not implement the work it describes.
```

- [x] **Prompt 06** complete

Before pasting: plan 03 is merged.

**Cursor model:** Cursor Grok 4.7 · **Reasoning:** extra high

```text
Read .llm/plans/active/org-shared-later/06-shared-react-native.md from the org-shared checkout.

This is a future plan. Write the detailed plan it describes in its place. That plan follows Clean branches: one worktree from origin/develop and one pull request into develop per repo, and the implementing agent commits, pushes, and opens the pull request; the operator merges. Open a pull request into org-shared main for the detailed plan. Do not commit on main. Do not implement the work it describes.
```

- [ ] **06A — Publish @podverse/org-react-native**

Before pasting: the plan 06 revision for issue #7 is merged into org-shared `main`.
Before merging the pull request this prompt opens: `@podverse/org-react-native` is
registered on npm with `publish-org-packages.yml` as its trusted publisher.

**Cursor model:** Cursor Grok 4.7 · **Reasoning:** extra high

```text
Read .llm/plans/active/org-shared-later/06-shared-react-native.md, then read and execute .llm/plans/active/org-shared-later/06-shared-react-native/01-package.md from the org-shared checkout.

Work in a new org-shared worktree on feature/org-react-native from origin/main. Do not edit the primary checkout. Do not edit Podverse or MetaBoost. Build the package with the theme runtime and the Button, Divider, and LoadingSpinner primitives. Run the package build and tests, node --test scripts/publish/test/*.test.mjs, and the release plan against origin/main, and fix until they pass. Commit, push feature/org-react-native, and open a pull request into main that names issue #7. Do not merge it. Do not tag or publish; merging publishes through CI. End by reminding the operator to register the package's trusted publisher on npm before merging, and name the Org Shared Root tab.
```

- [x] **Prompt 07** complete

**Cursor model:** Cursor Grok 4.7 · **Reasoning:** extra high

```text
Read .llm/plans/active/org-shared-later/07-org-constants.md from the org-shared checkout.

This is a future plan. Write the detailed plan it describes in its place. That plan follows Clean branches: one worktree from origin/develop and one pull request into develop per repo, and the implementing agent commits, pushes, and opens the pull request; the operator merges. Open a pull request into org-shared main for the detailed plan. Do not commit on main. Do not implement the work it describes.
```
