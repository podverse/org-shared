---
name: branch-naming
description: Read when naming a branch, choosing a pull request base, or writing a pull request title.
---

# Branch naming

## Every repo

A change lands through a GitHub issue, a worktree, and a pull request. Do not commit on the
trunk. org-shared has no `develop` branch. Its local dev stack in `dev-env/` is part of this
repo, and the merged `main` is expected to work with the `develop` branches of podverse and
metaboost.

Open a pull request as a draft only when it is not safe to merge as is (for example,
incomplete work, a stack on an unmerged PR, or checks/live verification still owed), or when
it includes plan changes whose plan has not been merged yet. As soon as an implementation PR
is safe to merge, mark it ready yourself (`gh pr ready <number>`); never ask the operator to
mark it or leave a safe PR in draft. Never merge a PR, and never ask the operator to merge
one. Plan-only draft PRs stay draft and are never marked ready or merged.

A branch name is `<type>/<slug>`.

The slug is kebab-case. It starts with a lowercase letter, then uses lowercase letters, digits,
and hyphens. One segment follows the slash.

Examples: `feature/add-podcast-chapters`, `fix/player-pause`, `llm/branch-naming`.

The GitHub issue number goes in the commit message (`#379`). The slug leaves it out.

The pull request targets `develop` when the repo has that branch. Podverse, MetaBoost,
and Partytime target `develop`. org-shared and the GitOps repos (`k.podcastdj.com`,
`metaboost.cc`) target `main`, because that is the branch those repos publish from.
Argo CD reads GitOps `main` after the pull request is merged. Do not push `main` or
`develop` to land the change. `develop`, `staging`, `main`, `master` where they exist, and
each repository's default branch stay protected. The full list and the GitHub Free limits
for private repos are in [Branch protection](/docs/BRANCH-PROTECTION.md).

## Type

The type is one of these:

| Type       | Use                                          |
| ---------- | -------------------------------------------- |
| `feature/` | New behavior                                 |
| `fix/`     | A defect                                     |
| `chore/`   | Internal work that is not a feature or a fix |
| `docs/`    | Documentation outside the LLM paths below    |
| `hotfix/`  | An urgent production fix                     |
| `release/` | A release branch                             |
| `llm/`     | LLM guidance only                            |

A defect uses `fix/`. `bug/` is not a type. When the current branch is `bug/<slug>`, rename it
to `fix/<slug>` before the push and keep the slug. `hotfix/` is the urgent production path.

`llm/<slug>` is for a change in a product repo that stays inside these paths:

- `.cursor/**`, `.agents/skills/**`, `.cursorignore`, root `AGENTS.md`
- `docs/development/llm/**`, and the LLM sections of `AGENTS.md`
- `.llm/**`

Shared guidance uses `llm/<slug>` and a pull request into org-shared `main`.

When a path outside that list changes, use `feature/`, `fix/`, `chore/`, `docs/`, `hotfix/`,
or `release/`.

In Podverse and MetaBoost, `npm run start-feature` asks for this type and slug and creates
a linked worktree under `worktrees/`.

The local pre-push hook accepts these types. A new branch uses a matching name, so the push
does not need the hook's interactive override.

Branches GitHub Dependabot opens keep the `dependabot/` prefix GitHub assigns. Branches
Renovate opens keep the `renovate/` prefix Renovate assigns, including its
`renovate/configure` onboarding branch. The local pre-push hook checks only a branch you push
yourself. To update a Renovate branch from a local checkout, name the local branch with a type
above and push it to the `renovate/` ref:
`git push origin chore/renovate-config:renovate/configure`.

## Pull request title

When the pull request addresses GitHub issues, end the title with those numbers in ascending
order. One issue is `(#621)`. More than one is `(#621, #622)`. No period after the closing
parenthesis. Do not invent a number. Leave the suffix off when the work has no issue.

```text
Show the play spinner while audio buffers (#621)
Show the play spinner while audio buffers (#621, #622)
```

## Draft PR handoff

Every draft PR body with unfinished work carries a `## Handoff` section: **Done**,
**Next agent work**, **Operator decisions**, **Operator actions**, and **Open questions
and blockers** (write `none` when empty). Keep it current when work lands, a blocker
changes, or a session pauses or archives. An OpenBao-live or other completion gate does
not block startable work; record the slice and where it must stop. Plan-only draft PRs
stay draft and are never marked ready or merged. If plan content is needed in another draft
PR, move the plans into that PR instead of merging the plan draft. A draft PR blocked by a
specific dependency, unresolved fact, operator step, or pending verification carries the
`blocked` label and a top `> **Blocked:** ...` line naming the blocker and what clears it;
remove both when the blocker clears. See the `draft-pr-handoff` rule.
