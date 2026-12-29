# OpenBao workstation roles: copy-paste prompts

These prompts implement the host OpenBao daily-user/admin separation. Work only in sibling
worktrees; never edit a primary checkout. Host GitHub network commands use
`python3 ~/repos/pv/org-shared/llm/scripts/github-app-command.py --repo <owner>/<repo> -- ...`;
remotes stay HTTPS.

Plans 01 and 02 can be implemented in parallel as draft PRs. Plan 02 stays draft/blocked until
plan 01 is merged and the operator has created and verified the daily user.

---

## 01 — Implement k.podcastdj.com workstation roles

- [ ] **01 — k.podcastdj.com policies and user provisioning**

**Model:** DeepSeek V4.1 Flash 1214 · **Reasoning:** high

```text
Read plan .llm/plans/active/openbao-workstation-roles/01-k-podcastdj-openbao-workstation-roles.md from podverse/org-shared PR #268 head branch llm/openbao-workstation-roles (use gh api for the contents if your target worktree does not mount org-shared; do not edit the primary checkout).

You are implementing in podverse/k.podcastdj.com on branch feature/openbao-workstation-roles. If the session is already in that worktree, do not create another one; otherwise create one sibling worktree from origin/main and follow Clean branches. Implement the canonical dev-sandbox policy, the per-handle workstation policy and user provisioning script, configure/verify updates, and docs. Do not create live OpenBao users or print secrets. Run the shell checks in the plan. Commit, push feature/openbao-workstation-roles, and open a PR into main; do not merge it. End with the operator commands to merge, run configure.sh, create workstation-<handle>, and verify. Host operator commands must use the github-app-command.py wrapped form (never plain git pull/fetch/push), concrete values (no angle-bracket placeholders), and the target checkout cd.
```

---

## 02 — Implement org-shared guidance and sandbox flow

- [ ] **02 — org-shared daily-user guidance and helper text**

**Model:** DeepSeek V4.1 Flash 1214 · **Reasoning:** high

```text
Read plan .llm/plans/active/openbao-workstation-roles/02-org-shared-guidance-and-sandbox.md from podverse/org-shared PR #268 head branch llm/openbao-workstation-roles (use gh api for the contents if it is not in your worktree; do not edit the primary checkout).

You are implementing in podverse/org-shared on branch feature/openbao-workstation-roles. If the session is already in that worktree, do not create another one; otherwise create one sibling worktree from origin/main and follow Clean branches. Update docs, rules, skills, helper error/help text, sandbox docs, and tests to use the daily workstation-<handle> login for routine host helper/sandbox work and reserve operator for administration/break-glass. Keep the PR blocked/draft until plan 01 is merged and the operator has created and verified the daily user. Run the listed tests. Commit, push, and open a draft PR into main; do not merge it.
```

---

## 03 — Align existing drafts and consumer pointers

- [ ] **03 — Align #175/#180/#204 and update consumer submodule pointers**

**Model:** DeepSeek V4.1 Flash 1214 · **Reasoning:** high

```text
Read plan .llm/plans/active/openbao-workstation-roles/03-alignment-and-rollout.md from podverse/org-shared PR #268 head branch llm/openbao-workstation-roles (use gh api for the contents if it is not in your worktree; do not edit the primary checkout).

Add concise alignment notes to podverse/org-shared#175, #180, and #204 as described; do not merge the plan-only PRs. After plan 02 is merged, open normal submodule-pointer PRs in the active consumer repos (podverse and metaboost) from origin/develop in sibling worktrees. Commit, push, and open PRs; do not edit primary checkouts or merge.
```
