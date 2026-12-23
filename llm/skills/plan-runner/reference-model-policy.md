# Model policy

Every prompt, planning or implementation, gets the least expensive eligible model in the active
harness that can reliably do it, and the lowest reasoning that suffices. **Fast is off.**

A plan set belongs to the harness that authored it:

- **Cursor** plans name Cursor models: Cursor Grok 4.7, or Gemini 4 Neon only with the operator's
  approval.
- **OpenCode** plans name only DeepSeek V4.1 Flash 1214, without Fast.

Put the model line above the fenced prompt in `COPY-PASTA.md`, and repeat it at the top of each
numbered plan file. The runner parses `**Model:**` plus `**Reasoning:**`; the older
`**Cursor model:**` and `**OpenCode model:**` labels are still accepted.

Universal placement:

```markdown
- [ ] **01 — Example step**

**Model:** Cursor Grok 4.7 · **Reasoning:** high

\`\`\`
Read and execute .llm/plans/active/feature/01-example.md
\`\`\`
```

The model and reasoning depth are selected in the harness UI or runner, not by text the LLM
reads. Keep the line outside the fence; the runner reads it and the operator sees it before
pasting. A phase-level summary table with Model and Reasoning columns is fine in addition to
per-prompt lines.

## Cursor

Default to **Cursor Grok 4.7**. **Gemini 4 Neon** is allowed only when a step is extremely
complex and you are not confident Cursor Grok 4.7 can handle it. Before beginning the planning
process, ask the operator to confirm whether Gemini 4 Neon is allowed for the set. If the operator
says yes, proceed and use Gemini 4 Neon where that threshold is met. If the operator says no, use
Cursor Grok 4.7 only. Do not use Gemini 4 Neon without that approval.

| Model               | Cost                       | Use for                                                                                                                                                                                                                                                     |
| ------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Gemini 4 Neon**   | highest; approval required | Design the plan leaves open; money, entitlement, or auth correctness logic; destructive schema or data migrations; native / engine work; concurrency and idempotency; architecture other prompts build on                                                   |
| **Cursor Grok 4.7** | lowest — **default**       | Pattern-following features, UI, CRUD and admin screens, E2E and test scaffolding, config, docs, mechanical edits, archiving. Also a clear spec: signature verification, webhook auth, a third-party SDK call, a multi-package contract, a tricky test suite |

**Pick the least expensive model that can reliably complete the prompt.** Start from Cursor Grok
4.7 and move up only for a reason from the table and only with the operator's Gemini approval.
A prompt that is merely long is not a reason; split it instead. A clear spec stays on Cursor Grok
4.7.

### Cursor reasoning

For Cursor Grok 4.7, pick the **lowest reasoning that reliably completes the prompt**, per prompt.
A set's prompts do not need to share a level. **Fast stays off**: it costs more and only buys
speed, which an unattended run does not need. Turn it on only when the operator asks for speed.

| Reasoning      | Use for                                                                                                                                                                                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **low**        | Archive-only or close-only prompts; one-line config or copy edits                                                                                                                                                                                                         |
| **medium**     | Mechanical edits: file moves with import fixes, docs and guidance, E2E specs and fixtures that follow an existing spec, a small change in one or two files                                                                                                                |
| **high**       | Default: pattern-following features, UI across several files, data plumbing with a precise plan                                                                                                                                                                           |
| **extra high** | Persisted data (SQL or SQLite migrations, rewriting stored device data), credentials, auth, or security scope; playback, sync, or concurrency; an invariant several later prompts rely on; edits inside very large files or files many earlier prompts in the set changed |

Judge by risk, not length: a long plan of mechanical edits is still medium. Prompts in a long set
that runs tests only at the end lean one level up when a mistake would be built on by later
prompts.

plan-runner's `models.json` pins Cursor models at each reasoning level, each with Fast off. Fast
off is never assumed: a model's default variant can have Fast on, so the runner sends `false` for
every model that offers it, and any pin with `params` lists it itself. Before handing over a run
command for a set that uses a model not yet seen in a run, confirm with `--dry-run` that each step
reads Fast off. Gemini 4 Neon uses **high**, and **extra high** only for billing, concurrency, or
safety-critical design.

**Plans written for a cheaper model are more explicit.** When a prompt goes to Cursor Grok 4.7,
its numbered plan resolves every either/or choice and names exact paths, so the model transcribes
decisions instead of making them.

**Plans written for Gemini 4 Neon can be shorter.** They fix the product decisions, what must stay
true, the files, and the tests. They may leave line-level anchors and step-by-step edits to the
implementer, who researches the code anyway. Choose the model by what kind of change it is, not by
how detailed the plan is.

**Escalation:** if a Cursor Grok 4.7 prompt stalls or produces the same wrong result twice, rerun
it one reasoning level higher. If it already ran at extra high, make the plan more explicit and
rerun Cursor Grok 4.7 at extra high. Rerun on Gemini 4 Neon only when the failure is a design
question and the operator allowed Gemini for the set.

## OpenCode

Use only **DeepSeek V4.1 Flash 1214** (`opencode-go/deepseek-v4.1-flash`). Do not select its Fast
variants (`-fast`, `-ultra-fast`, or Fast turned on in the UI). It is the only eligible OpenCode
model; there is no separate approval tier.

| Reasoning | Use for                                                                                                                                                                                                                                                                   |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **low**   | Archive-only or close-only prompts; one-line config or copy edits; tiny mechanical edits                                                                                                                                                                                  |
| **high**  | **default:** mechanical edits, file moves with import fixes, docs and guidance, E2E specs and fixtures that follow an existing spec, pattern-following features, UI, small changes in one or two files                                                                    |
| **max**   | Persisted data (SQL or SQLite migrations, rewriting stored device data), credentials, auth, or security scope; playback, sync, or concurrency; an invariant several later prompts rely on; edits inside very large files or files many earlier prompts in the set changed |

Reasoning is per prompt and chosen by risk, not length. Start at **high** and move to **max** only
for a reason from the table; use **low** only for prompts at the low end. The runner maps a
Cursor-style `low` / `medium` / `high` / `extra high` label from a Cursor-authored plan when an
OpenCode run is explicitly forced onto it: `low` stays `low`, `medium` and `high` use `high`, and
`extra high` uses `max`.

**Plans written for DeepSeek are explicit when the change is risky.** Resolve every either/or
choice and name exact paths in the plan so the implementer transcribes decisions. Choose the
model/reasoning by what kind of change it is, not by how detailed the plan is.

**Escalation:** if a DeepSeek prompt stalls or produces the same wrong result twice, rerun it one
reasoning level higher (`low` → `high` → `max`). If it already ran at max, make the plan more
explicit and rerun DeepSeek at max. Do not switch to another model.

## Universal model-line rules

- Each prompt gets a model line above its fence, with the active harness's label and a reasoning
  level from its table.
- Numbered plan files (`01-*.md`, …) in a set repeat the same model line at the top so operators
  see it when opening the plan directly (`00-*` meta files point to `COPY-PASTA.md` instead of
  naming a model).
- Do not recommend Auto or any model outside the active harness's section.
- Keep plan sets in the harness that authored them. The runner accepts both
  `**Cursor model:**` and `**OpenCode model:**` labels, but plans should use the active harness.
