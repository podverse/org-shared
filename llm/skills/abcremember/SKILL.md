---
name: abcremember
description: Requires the repo word (`abcremember podverse`, `abcremember metaboost`, or `abcremember llm-guidance`). Save what the operator just said as standing agent guidance, then follow it. Use when the operator runs /abcremember or says abcremember.
---

# `abcremember`

## Repo

The word immediately after the command is where the guidance is written. Do not infer it
from the open workspace. If that word is missing, or it is not `podverse`, `metaboost`, or
`llm-guidance`, ask and stop.

- `podverse` and `metaboost` write that repo's `.cursor/`, `.cursorrules`, or `.cursorignore`.
- `llm-guidance` writes the shared store. Use it when both products should follow the instruction.
  A body edit there still needs a submodule pointer update in each consumer. A new or removed
  file also needs `./llm-guidance/link-into-consumer.sh` in each consumer.

Read [abcmemory](/.cursor/skills/abcmemory/SKILL.md) and follow its § abcremember workflow and
§ How to abcremember (placement guide). Search and edit only the tree the repo word names.
That skill is the only copy of the process.
