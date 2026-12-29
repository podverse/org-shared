# Org-wide C4 architecture diagrams: copy-paste prompts

Plans 01 and 02 can run in parallel in separate worktrees. Plan 03 runs after Plans 01 and 02
merge.

---

## 01 — Implement org-shared LikeC4 & Dev/Sandbox drill-down

- [ ] **01 — org-shared LikeC4 Level 1 + Dev/Sandbox maps**

**Model:** DeepSeek V4.1 Flash 1214 · **Reasoning:** high

```text
Read plan .llm/plans/active/org-architecture-diagrams/01-org-shared-likec4-and-dev-process.md from podverse/org-shared branch llm/org-architecture-diagrams (use gh api if it is not in your worktree).

Implement in podverse/org-shared on branch feature/likec4-org-architecture. Follow AGENTS.md and branch/worktree rules. Keep strictly next-gen (no v4 legacy) and public-repo safe (no secrets or private IPs). Validate the LikeC4 model, run git diff --check, commit, push, and open a PR into main; do not merge.
```

---

## 02 — Implement k.podcastdj.com private infra LikeC4 maps

- [ ] **02 — k.podcastdj.com private infra C4 maps**

**Model:** DeepSeek V4.1 Flash 1214 · **Reasoning:** high

```text
Read plan .llm/plans/active/org-architecture-diagrams/02-k-podcastdj-private-infra-diagrams.md from podverse/org-shared branch llm/org-architecture-diagrams (use gh api since org-shared is not mounted in your worktree).

Implement in podverse/k.podcastdj.com on branch feature/likec4-infra-architecture. Follow AGENTS.md and branch/worktree rules. Keep strictly next-gen (no v4 legacy) and no plaintext secrets. Never configure public GitHub Pages for this private repo. Run git diff --check, commit, push, and open a PR into main; do not merge.
```

---

## 03 — Implement passive architecture-drift bot

- [ ] **03 — Passive architecture-drift validation bot**

**Model:** DeepSeek V4.1 Flash 1214 · **Reasoning:** high

```text
Read plan .llm/plans/active/org-architecture-diagrams/03-passive-architecture-drift-bot.md from podverse/org-shared branch llm/org-architecture-diagrams (use gh api since org-shared is not mounted in your worktree).

Run only after Plans 01 and 02 are merged. Implement in podverse/bots on branch feature/architecture-drift-bot. Follow AGENTS.md and branch/worktree rules. Run tests and git diff --check, commit, push, and open a PR into main; do not merge.
```
