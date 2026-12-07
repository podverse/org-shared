# Agent tools

Operator programs shared by Podverse and MetaBoost. This is not guidance text. Rules, skills,
and prompts stay in [`llm/`](../llm/README.md). Product apps and MCP servers stay in their own
repos.

These files live in org-shared. Changes use an issue, a worktree, and a pull request into
`main`. Do not commit on `main`.
From a Podverse or MetaBoost checkout, this directory is the sibling
`../org-shared/agent-tools`.

## Tools

| Directory      | What it is                                                                          |
| -------------- | ----------------------------------------------------------------------------------- |
| `plan-runner/` | Runs a plan set's `COPY-PASTA.md` with the Cursor SDK. See `plan-runner/README.md`. |

A later operator program goes in its own directory here. Each tool has its own `package.json`.
Install from a product repo:

```bash
npm --prefix ../org-shared/agent-tools/plan-runner install
```

SDK login stays in `~/.cursor/sdk/auth.json`. Nothing in this directory is a secret.
