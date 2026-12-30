---
name: abcremember
description: Read when the operator explicitly invokes abcremember.
metadata:
  opencode/autoinvoke: false
disable-model-invocation: true
---

# Adding guidance

Before adding guidance, ask whether a linter, script, hook, or test can enforce it. If it can, do that instead.

Path-scope an instruction that applies only to some files. Make it a skill when it applies only to some tasks. Always-on text is for what nearly every task needs and no tool can enforce.

Write the instruction. Leave the story of why it was added out of the file.

## Where it goes

| Need | Place |
| --- | --- |
| Nearly every task | The root `AGENTS.md`, inside that repo's always-on budget |
| Some files | A `.cursor/rules` file with globs |
| Some tasks, or a command | `.agents/skills/<name>/SKILL.md` |
| A hook | `.cursor/hooks.json` |

Org-wide guidance lives under `org-shared/llm/` and is linked into each consumer. Product guidance lives in that product repo. Ask when the destination is not clear.

Do not also link a skill under `.cursor/skills`. `.llm/` holds plans, not standing guidance.

## Always-on budget and guidance checks

Always-on bytes are capped per repo in `org-shared/agent-tools/guidance-inventory/budgets.json`.
Root `AGENTS.md` is the always-on file; `alwaysApply` rules and `opencode.json` `instructions`
entries count too. Do not add another always-on layer to carry policy; keep shared policy in
the root `AGENTS.md` and move detail to a skill or `reference.md`.

Run the guidance check immediately after editing any `AGENTS.md`, skill, rule, `opencode.json`
instructions, or other always-on guidance, not only before editing the root file. Fix
byte-budget and check failures in the same change, and update docs/reference splits as needed:

- org-shared: `node agent-tools/guidance-inventory/check.mjs --name org-shared`
- Podverse or MetaBoost: `node org-shared/agent-tools/guidance-inventory/check.mjs --name <repo>`

Fit by tightening the always-on file or moving detail out of it. Do not drop safety rules or
weaken behavior to make bytes fit. If fitting would cost quality, stop, explain the trade-off,
and ask the operator before continuing. Do not raise a budget cap without the operator asking.
Do not report a guidance change complete while its check fails or is unrun. This is normal
safe agent work, not `@abcrunbyagent`.
