# OpenBao AppRole for org-sandbox broker: copy-paste prompts

Work only in sibling worktrees; never edit a primary checkout. Plans 01 and 02 can run in
parallel as draft PRs; Plan 02 stays draft/blocked until Plan 01 is merged and live unattended
refresh is verified on the host.

---

## 01 — Implement k.podcastdj.com AppRole provisioning

- [ ] **01 — k.podcastdj.com AppRole auth, script, and docs**

**Model:** DeepSeek V4.1 Flash 1214 · **Reasoning:** high

```text
Read plan .llm/plans/completed/openbao-sandbox-broker-approle/01-k-podcastdj-openbao-approle.md from podverse/org-shared branch llm/openbao-sandbox-broker-approle (use gh api if org-shared is not mounted in your worktree).

Implement in podverse/k.podcastdj.com on branch feature/openbao-sandbox-broker-approle. Follow AGENTS.md and branch/worktree rules. Do not create live OpenBao roles or secrets from the sandbox. Run bash -n and git diff --check, commit, push, and open a PR into main; do not merge. End with Fish-safe operator commands using concrete values (mitchdowney) and the full github-app-command.py pull command.
```

---

## 02 — Implement org-shared AppRole refresher and status visibility

- [ ] **02 — org-shared Keychain AppRole loader, refresher, and tests**

**Model:** DeepSeek V4.1 Flash 1214 · **Reasoning:** high

```text
Read plan .llm/plans/completed/openbao-sandbox-broker-approle/02-org-shared-broker-approle-refresher.md from podverse/org-shared branch llm/openbao-sandbox-broker-approle (use gh api if it is not in your worktree).

Implement in podverse/org-shared on branch feature/sandbox-approle-token-refresh. Follow AGENTS.md and branch/worktree rules. Run bash sandbox/tests/run-unit-tests.sh and git diff --check, commit, push, and open a draft PR into main (blocked until Plan 01 merges and host Keychain AppRole refresh is verified); do not merge.
```
