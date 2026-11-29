# llm-guidance

Shared Cursor guidance for Podverse and MetaBoost. Those are the wired consumers.

Author a shared rule, skill, or prompt here. Repo-only guidance stays in that repo's
`.cursor/`.

## Where files go

- `rules/` holds flat `*.mdc` files. Do not add `llm-guidance-load.mdc` here. That
  contract stays in each consumer.
- `skills/<name>/SKILL.md` is one folder per skill.
- `prompts/` holds flat prompt files.
- `hooks/` is reserved for a later org hook script. Do not add `hooks.json`.

## How a consumer loads this repo

Cursor loads this repo through the submodule path `llm-guidance/` and the symlinks
`link-into-consumer.sh` creates. Run the script from the consumer repo root:

```bash
./llm-guidance/link-into-consumer.sh
```

A body edit is a commit here, then a submodule pointer update in each wired consumer.
A new or removed file also needs that script run in each wired consumer before the new
symlinks are committed.

A checkout of a consumer needs `git submodule update --init --recursive` before the
marker file is present. A worktree does not do that on its own.

Do not put secrets in this repo.

## Check

From this repo:

```bash
bash test/link-into-consumer.sh
```
