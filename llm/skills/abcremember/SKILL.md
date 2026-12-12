---
name: abcremember
description: Read this when the message says abcremember or abcmemory, or when adding agent guidance.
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
