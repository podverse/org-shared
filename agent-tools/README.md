# agent-tools

Operator programs shared by Podverse and MetaBoost. This is not guidance text. Rules, skills,
and prompts stay in `llm-guidance`. Product apps and MCP servers stay in their own repos.

Commit on `main` and push with `git push origin main`. This repo has no `develop` branch, no
feature branch, and no pull request. The llm-guidance repo uses the same rule.

Clone this repo as a sibling of those checkouts:

```text
repos/pv/agent-tools
repos/pv/podverse
repos/pv/metaboost
```

There is no `plan-runner` directory beside them. The runner is `agent-tools/plan-runner`.

## Tools

| Directory | What it is |
| --- | --- |
| `plan-runner/` | Runs a plan set's `COPY-PASTA.md` with the Cursor SDK. See `plan-runner/README.md`. |

A later operator program goes in its own directory here. Each tool has its own `package.json`.
Install from a product repo:

```bash
npm --prefix ../agent-tools/plan-runner install
```

SDK login stays in `~/.cursor/sdk/auth.json`. Nothing in this repo is a secret.
