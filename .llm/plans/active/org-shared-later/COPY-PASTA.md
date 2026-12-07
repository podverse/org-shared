# Org-shared later: copy-paste prompts

Plans 01 through 04 are done. The operator opened the plan 05 gate on 2026-12-06.
The package step is `feature/org-react-web`. Podverse and MetaBoost adoption wait
until `@podverse/org-react-web@0.1.0` is on npm. Prompt 06 stays cleared for its
package step and is not this change. Prompt 07 stays gated.

- Shared web components (05) are cleared. Do not start 02 or 03 until npm shows `0.1.0`.
- Shared React Native (06) is cleared. A second mobile app is not planned.
  Publish `@podverse/org-react-native` now so a future app can adopt it. Do not
  create that app. Podverse adoption waits until `0.1.0` is on npm.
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
| 05     | 05   | Cursor Grok 4.7 | extra high | Gate opened 2026-12-06. Package step on feature/org-react-web |
| 06     | 06   | Cursor Grok 4.7 | extra high | Package step cleared. Not this change |
| 07     | 07   | Cursor Grok 4.7 | extra high | Detailed plan written; implementation gated |

---

- [x] **Prompt 01** complete

Before pasting: the Renovate queue gate is open, and `org-shared-now` plan 06 is on `main`.

**Cursor model:** Cursor Grok 4.7 · **Reasoning:** extra high

```text
Read and execute .llm/plans/active/org-shared-later/01-swap-llm-guidance-submodule.md from the org-shared checkout.

Follow Clean branches. Create worktrees podverse_llm_org_shared_submodule and metaboost_llm_org_shared_submodule from origin/develop before stopping. The history import is already done. Stop before the submodule swap and wait for the operator to reply. The swap runs in those worktrees, not in the primary checkouts. Each repo gets a pull request into develop. Commit, push, and merge each pull request into develop. No force push.
```

- [x] **Prompt 02** complete

Before pasting: plan 01 is merged in both monorepos, and `org-shared-now` plan 07 is on `main`.

**Cursor model:** Cursor Grok 4.7 · **Reasoning:** extra high

```text
Read and execute .llm/plans/active/org-shared-later/02-point-consumers-at-agent-tools.md from the org-shared checkout.

Follow Clean branches. Edit Podverse and MetaBoost only in new worktrees from origin/develop (chore/org-shared-agent-tools in each), each with its own pull request into develop. Do not edit the primary checkouts. Scripts use the sibling ../org-shared checkout, not the submodule. Commit, push, and merge each pull request into develop. org-shared uses a pull request into main. Do not commit on main. No force push.
```

- [x] **Prompt 03** complete

Before pasting: `@podverse/org-tokens` is on npm, and plan 01 is merged in Podverse.

**Cursor model:** Cursor Grok 4.7 · **Reasoning:** extra high

```text
Read and execute .llm/plans/active/org-shared-later/03-podverse-adopt-tokens.md.

Follow Clean branches. Edit Podverse only in a new worktree, feature/org-tokens from origin/develop (../podverse_feature_org_tokens from org-shared). Do not edit the primary Podverse checkout. File the GitHub issue first. Commit, push, and merge the pull request into develop. No force push. Do not run tests; end with the operator's verification commands and terminal tab names.
```

- [x] **Prompt 04** complete

Before pasting: the integration branches are merged in both monorepos, and plan 03 has no uncommitted work.

**Cursor model:** Cursor Grok 4.7 · **Reasoning:** extra high

```text
Read and execute plan 04 from the org-shared checkout. It now lives under .llm/plans/completed/org-shared-later/.

Follow Clean branches. Podverse and MetaBoost edits go in new worktrees from origin/develop (chore/org-dev-env in each), each with its own pull request into develop. Do not edit the primary checkouts. Stop after Part A and wait for the operator. After Part B, commit, push, and merge each pull request into develop. org-shared uses a pull request into main. Do not commit on main. No force push.
```

- [x] **Prompt 05** complete

Before pasting: plan 03 and `org-shared-now` plan 05 are merged.

**Cursor model:** Cursor Grok 4.7 · **Reasoning:** extra high

```text
Read .llm/plans/active/org-shared-later/05-shared-web-components.md from the org-shared checkout.

This is a future plan. Write the detailed plan it describes in its place. That plan follows Clean branches: one worktree from origin/develop and one pull request into develop per repo, and the implementing agent commits, pushes, and merges. Open a pull request into org-shared main for the detailed plan. Do not commit on main. Do not implement the work it describes.
```

- [x] **Prompt 06** complete

Before pasting: plan 03 is merged.

**Cursor model:** Cursor Grok 4.7 · **Reasoning:** extra high

```text
Read .llm/plans/active/org-shared-later/06-shared-react-native.md from the org-shared checkout.

This is a future plan. Write the detailed plan it describes in its place. That plan follows Clean branches: one worktree from origin/develop and one pull request into develop per repo, and the implementing agent commits, pushes, and merges. Open a pull request into org-shared main for the detailed plan. Do not commit on main. Do not implement the work it describes.
```

- [x] **Prompt 07** complete

**Cursor model:** Cursor Grok 4.7 · **Reasoning:** extra high

```text
Read .llm/plans/active/org-shared-later/07-org-constants.md from the org-shared checkout.

This is a future plan. Write the detailed plan it describes in its place. That plan follows Clean branches: one worktree from origin/develop and one pull request into develop per repo, and the implementing agent commits, pushes, and merges. Open a pull request into org-shared main for the detailed plan. Do not commit on main. Do not implement the work it describes.
```
