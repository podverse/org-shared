---
name: abcremember
description: Read this when the message says abcremember or abcmemory.
---

# abcremember

There is no repo word. Choose the tree from the instruction.

abcmemory is the committed agent guidance: `.agents/skills/**`, `.cursor/rules/**`,
`.cursor/prompts/**`, `.cursor/hooks/**` and `.cursor/hooks.json`, and `.cursorignore`.
The root `AGENTS.md` is the always-on core. `.llm/` is a planning workspace, not
abcmemory. Do not write that guidance under `.github/` or `docs/` unless the operator
says so. Do not also link a skill under `.cursor/skills`.

- Write `org-shared` when the instruction is about how agents work, or should stay the same
  across the monorepos. Those files live under `llm/`. A body edit still needs a submodule
  pointer update in each consumer. A new or removed file also needs
  `./org-shared/llm/link-into-consumer.sh` in each consumer.
- Write `podverse` or `metaboost` when the instruction is about that product's behavior,
  files, or domain.

Ask when the destination is not clear. Do not guess a product repo for guidance that should
apply to both.

## Workflow

1. Understand what the operator wants remembered.
2. Search existing guidance for an overlap.
3. Update when the instruction refines existing guidance. Create when the topic is new.
4. Write minimally. Do not put the same rule in two places.
5. Report which files were created or updated.

## Where to write

| Kind | Prefer |
| --- | --- |
| Always-on convention | The root `AGENTS.md`, when it fits the budget |
| Specific paths | A rule with globs |
| A task workflow | `.agents/skills/<name>/SKILL.md` |
| An operator command | `.agents/skills/abc<name>/SKILL.md` |
| A reusable prompt | `.cursor/prompts/` |
| A hook | `.cursor/hooks.json` |
| A plan | `.llm/plans/`, which is not standing guidance |

`.cursor/prompts/` is agent guidance. `.llm/templates/` is for people to paste.

When build orchestration changes, update the build-order skill and
`docs/development/tooling/DOCS-DEVELOPMENT-TOOLING-BUILD-ORDER.md` together.
