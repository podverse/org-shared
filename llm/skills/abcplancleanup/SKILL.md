---
name: abcplancleanup
description: Read when the operator explicitly invokes abcplancleanup.
metadata:
  opencode/autoinvoke: false
disable-model-invocation: true
---

# `abcplancleanup`

There is no repo word. The repository set below is fixed. Do not ask which checkout.

## What this command does

Delete completed plan and history files so they stop influencing later context. Delete an
incomplete active plan or history note only when later work has replaced it. Then commit
and open a pull request in each repository that changed.

Do this in the invoking chat. Do not hand the operator the commit, the push, or the pull
request to paste. Run them. Do not merge.

## Repositories

Live next-generation Podverse repositories that are in active development, MetaBoost, and
org-shared:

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

Skip a repository that is archived, missing from the local workspace, or has no `.llm/`
tree. Skip split-era v5 repositories that the monorepo replaced.

Do not open v4 / OGen / Legacy repositories. That includes `podverse-api`, `podverse-web`,
`podverse-rn`, `podverse-fdroid`, `podverse-shared`, `podverse-ops`, `podverse-ansible`,
`webln-v4v`, and `lovegaoshi-react-native-track-player`.

Find each local checkout by `git remote get-url origin`. Use the primary checkout only to
read; do not edit or switch it. Read the trunk, not a dirty feature branch: `develop` when
the repository has that branch, and `main` otherwise.

## Delete

In each repository, from the trunk:

- Every file under `.llm/plans/completed/`, except `.gitkeep`.
- Every file under `.llm/history/completed/`, except `.gitkeep` and a layout index such as
  `LLM-HISTORY-COMPLETED.md`.
- An incomplete set under `.llm/plans/active/`, or a note under `.llm/history/active/`,
  only when the work is gone. A later plan, a merged pull request, or the current trunk
  already did it, or a newer set replaced it.

Leave `.gitkeep` so git still tracks an empty folder.

## Keep

- `.llm/LLM.md`, `.llm/context/`, and `.llm/templates/`.
- Layout indexes: `LLM-PLANS-ACTIVE.md`, `LLM-HISTORY-ACTIVE.md`,
  `LLM-HISTORY-COMPLETED.md`.
- Active work that is still wanted, including a briefing that is waiting on a later
  planning pass, a deferred set whose follow-up is still intended, and a gated set the
  repository still names. In org-shared that includes `org-shared-later` while
  `AGENTS.md` still says it stays.
- A set that plan-runner or another agent is executing now.
- A set with an open pull request that is implementing it.
- Anything you are not sure about. Name it in the reply, with the reason.

When a kept index still points at a deleted path, update that index in the same change.

## Git

This command authorizes, on a new `<type>/<slug>` branch in each repository that has
deletions:

- `git fetch` of the trunk, then a branch from `origin/<trunk>`
- a linked worktree under `worktrees/` in every repository that changes; the primary checkout stays read-only
- `git add` and `git commit` of this cleanup only
- `git push -u origin <branch>` with the real branch name, no force
- `gh pr create` with base `develop`, or `main` when the repository has no `develop`

The branch type is `llm/` when the change stays under `.llm/`. One pull request per
repository. Skip a repository with nothing to delete.

Do not commit on the trunk. Do not merge. Do not force-push. Leave unrelated dirty files
where they are.

## Reply

For each repository: the pull request URL, or that there was nothing to delete. List the
sets you deleted. Then list any active set you kept that a reader might have expected to
delete, with one line on why.
