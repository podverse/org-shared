---
name: abcremember
description: Save what the operator just said as standing agent guidance, then follow it. Use when the operator runs /abcremember or says abcremember.
---

# `abcremember`

## Where it is written

There is no repo word. Choose the tree from the instruction.

- Write `org-shared` when the instruction is about how agents work, or should stay the same
  across the monorepos. Those files live under `llm/`. A body edit there still needs a
  submodule pointer update in each consumer. A new or removed file also needs
  `./org-shared/llm/link-into-consumer.sh` in each consumer.
- Write `podverse` or `metaboost` when the instruction is about that product's behavior, files,
  or domain. Those write that repo's `.cursor/`, `.cursorrules`, or `.cursorignore`.

Ask when the destination is not clear. Do not guess a product repo for guidance that should
apply to both.

Read [abcmemory](/.cursor/skills/abcmemory/SKILL.md) and follow its § abcremember workflow and
§ How to abcremember (placement guide). Search and edit only the tree you chose.
That skill is the only copy of the process.
