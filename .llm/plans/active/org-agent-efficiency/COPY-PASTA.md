# Org agent efficiency: copy-paste prompts

Run these one at a time, in order, in a Cursor chat from the org-shared checkout (the
multi-root workspace is fine). Do not run prompts in parallel and do not use the plan runner
for this set: every plan has operator questions and stops. Read `00-INDEX.md` first.

Each prompt asks questions one at a time and waits. Every repo this set edits uses the branch
`llm/org-agent-efficiency` and one pull request for plans 01 through 14. Commit and push that
branch. Open the pull request only if that repo does not have one yet. Do not open another
branch or another pull request. Agents never merge. See **Git for this set** in `00-INDEX.md`.

| Prompt | Plan | Cursor model | Reasoning | Why |
| --- | --- | --- | --- | --- |
| 01 | 01 | Cursor Grok 4.7 | high | Scripting; little judgment |
| 02 | 02 | Opus 5.5 | high | Benchmark design must be sound |
| 03 | 03 | Opus 5.5 | high | Architecture decisions |
| 04 | 04 | Cursor Grok 4.7 | high | Hooks and tests |
| 05 | 05 | Cursor Grok 4.7 | high | Lint config work |
| 06 | 06 | Opus 5.5 | high | Critique and operator dialogue |
| 07 | 07 | Opus 5.5 | high | Workflow design |
| 08 | 08 | Opus 5.5 | high | Triage judgment |
| 09 | 09 | Opus 5.5 | high | Triage judgment |
| 10 | 10 | Opus 5.5 | high | Triage judgment |
| 11 | 11 | Cursor Grok 4.7 | medium | Small, mechanical |
| 12 | 12 | Cursor Grok 4.7 | high | Scripted migration plus checks |
| 13 | 13 | Cursor Grok 4.7 | medium | Checks and CI wiring |
| 14 | 14 | Opus 5.5 | high | Measurement and honest verdict |

---

- [x] **Prompt 01**

The script commit started on `chore/guidance-inventory` (pull request #41). It moves onto
`llm/org-agent-efficiency`. The operator closes pull request #41.

**Cursor model:** Cursor Grok 4.7 · **Reasoning:** high

```text
Read .llm/plans/active/org-agent-efficiency/00-INDEX.md, then read and execute .llm/plans/active/org-agent-efficiency/01-guidance-inventory-script.md from the org-shared checkout. Ask questions one at a time. Stop where the plan says to stop. Open the pull request; do not merge.
```

- [ ] **Prompt 02**

Before pasting: the inventory script from prompt 01 is on `llm/org-agent-efficiency` in this
checkout.

**Cursor model:** Opus 5.5 · **Reasoning:** high

```text
Read .llm/plans/active/org-agent-efficiency/00-INDEX.md, then read and execute .llm/plans/active/org-agent-efficiency/02-baseline-benchmark.md from the org-shared checkout. Ask questions one at a time. Stop and ask me for the Cursor usage CSV where the plan says to. Commit and push llm/org-agent-efficiency. Open the pull request only if it is not open. Do not merge.
```

- [ ] **Prompt 03**

**Cursor model:** Opus 5.5 · **Reasoning:** high

```text
Read .llm/plans/active/org-agent-efficiency/00-INDEX.md, then read and execute .llm/plans/active/org-agent-efficiency/03-target-architecture-and-harness-probes.md from the org-shared checkout. Run the probes before asking any decision question. Ask the decision questions one at a time. Commit and push llm/org-agent-efficiency. Do not open another pull request. Do not merge.
```

- [ ] **Prompt 04**

Before pasting: prompt 03's decision doc is committed on `llm/org-agent-efficiency`.

**Cursor model:** Cursor Grok 4.7 · **Reasoning:** high

```text
Read .llm/plans/active/org-agent-efficiency/00-INDEX.md and the architecture decision doc from plan 03, then read and execute .llm/plans/active/org-agent-efficiency/04-mechanical-safety-enforcement.md. Ask questions one at a time. Commit and push llm/org-agent-efficiency in each repo you edit. Open that repo's pull request only if it is not open. Do not merge.
```

- [ ] **Prompt 05**

**Cursor model:** Cursor Grok 4.7 · **Reasoning:** high

```text
Read .llm/plans/active/org-agent-efficiency/00-INDEX.md, then read and execute .llm/plans/active/org-agent-efficiency/05-lint-and-script-replacement.md. Ask questions one at a time. Commit and push llm/org-agent-efficiency in each repo you edit. Open that repo's pull request only if it is not open. Do not merge.
```

- [ ] **Prompt 06**

**Cursor model:** Opus 5.5 · **Reasoning:** high

```text
Read .llm/plans/active/org-agent-efficiency/00-INDEX.md, then read and execute .llm/plans/active/org-agent-efficiency/06-workflow-conventions-review.md. Go through the items one at a time: assessment, then one question, then wait. Record each decision in the plan file. No repo edits.
```

- [ ] **Prompt 07**

**Cursor model:** Opus 5.5 · **Reasoning:** high

```text
Read .llm/plans/active/org-agent-efficiency/00-INDEX.md and the decisions in 06-workflow-conventions-review.md, then read and execute .llm/plans/active/org-agent-efficiency/07-commands-and-planning-workflow.md. Check current Cursor and OpenCode docs before stating facts about their features. Ask questions one at a time.
```

- [ ] **Prompt 08**

Before pasting: prompts 03 to 05 are committed on `llm/org-agent-efficiency`.

**Cursor model:** Opus 5.5 · **Reasoning:** high

```text
Read .llm/plans/active/org-agent-efficiency/00-INDEX.md, then read and execute .llm/plans/active/org-agent-efficiency/08-triage-shared-guidance.md. Present triage tables in batches of about 15 rows, one question per batch. Commit and push llm/org-agent-efficiency. Do not open another pull request. Do not merge.
```

- [ ] **Prompt 09**

Before pasting: prompt 08 is committed on org-shared `llm/org-agent-efficiency`.

**Cursor model:** Opus 5.5 · **Reasoning:** high

```text
Read .llm/plans/active/org-agent-efficiency/00-INDEX.md, then read and execute .llm/plans/active/org-agent-efficiency/09-triage-podverse-guidance.md. Batches of about 15 rows, one question per batch. Commit and push llm/org-agent-efficiency. Do not open another pull request. Do not merge.
```

- [ ] **Prompt 10**

**Cursor model:** Opus 5.5 · **Reasoning:** high

```text
Read .llm/plans/active/org-agent-efficiency/00-INDEX.md, then read and execute .llm/plans/active/org-agent-efficiency/10-triage-metaboost-guidance.md. Batches of about 15 rows, one question per batch. Commit and push llm/org-agent-efficiency. Do not open another pull request. Do not merge.
```

- [ ] **Prompt 11**

**Cursor model:** Cursor Grok 4.7 · **Reasoning:** medium

```text
Read .llm/plans/active/org-agent-efficiency/00-INDEX.md, then read and execute .llm/plans/active/org-agent-efficiency/11-small-repos-pass.md. Ask questions one at a time. Commit and push llm/org-agent-efficiency in each repo you edit. Open that repo's pull request only if it is not open. Do not merge.
```

- [ ] **Prompt 12**

Before pasting: prompts 08 to 11 are committed on `llm/org-agent-efficiency` in the repos they edit.

**Cursor model:** Cursor Grok 4.7 · **Reasoning:** high

```text
Read .llm/plans/active/org-agent-efficiency/00-INDEX.md and the architecture decision doc, then read and execute .llm/plans/active/org-agent-efficiency/12-portable-layout-migration.md. Show the dry-run file map before moving anything. Stop if the quality check regresses. Commit and push llm/org-agent-efficiency in each repo you edit. Do not open another pull request. Do not merge.
```

- [ ] **Prompt 13**

**Cursor model:** Cursor Grok 4.7 · **Reasoning:** medium

```text
Read .llm/plans/active/org-agent-efficiency/00-INDEX.md, then read and execute .llm/plans/active/org-agent-efficiency/13-guardrails.md. Commit and push llm/org-agent-efficiency in each repo you edit. Do not open another pull request. Do not merge.
```

- [ ] **Prompt 14**

Before pasting: prompts 04 to 13 are committed on `llm/org-agent-efficiency` in the repos they edit.

**Cursor model:** Opus 5.5 · **Reasoning:** high

```text
Read .llm/plans/active/org-agent-efficiency/00-INDEX.md and RESULTS.md, then read and execute .llm/plans/active/org-agent-efficiency/14-after-benchmark-and-report.md. Stop and ask me for the Cursor usage CSV where the plan says to. Write an honest verdict. Commit and push llm/org-agent-efficiency. Do not open another pull request. Do not merge.
```
