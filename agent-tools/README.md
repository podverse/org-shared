# Agent tools

Operator programs shared by Podverse and MetaBoost. This is not guidance text. Rules, skills,
and prompts stay in [`llm/`](../llm/README.md). Product apps and MCP servers stay in their own
repos.

These files live in org-shared. Changes use an issue, a worktree, and a pull request into
`main`. Do not commit on `main`.
From a Podverse or MetaBoost primary checkout, this directory is `../org-shared/agent-tools`.
From a linked worktree under the repos root's `worktrees/`, it is `../../org-shared/agent-tools`.

## Tools

| Directory             | What it is                                                                                   |
| --------------------- | -------------------------------------------------------------------------------------------- |
| `plan-runner/`        | Runs a plan set's `COPY-PASTA.md` with Cursor or OpenCode. See `plan-runner/README.md`.       |
| `guidance-inventory/` | Inventories rules, skills, prompts, and `AGENTS.md` across the org repos. See below.        |
| `agent-bench/`        | Benchmarks agent tasks across models and harnesses. See `agent-bench/README.md`.            |
| `harness-probes/`     | Canary probes for which files Cursor and OpenCode load. See below.                          |
| `portable-layout/`    | Moves skills to `.agents/skills` and prints the file map. Dry-run unless `--apply`.        |

A later operator program goes in its own directory here. Each tool has its own `package.json`.
Install from a product repo:

```bash
npm --prefix ../org-shared/agent-tools/plan-runner install
```

SDK login stays in `~/.cursor/sdk/auth.json`. Nothing in this directory is a secret.

## Guidance inventory

`guidance-inventory/` writes a deterministic inventory of rules, skills, prompts, hooks,
commands, `AGENTS.md`, and `.cursorrules` for every folder in `org.code-workspace`. Approximate
tokens are file bytes divided by 4, rounded. Reports go to
`.artifacts/agent-efficiency/inventory/`, which is gitignored.

From the org-shared root:

```bash
node agent-tools/guidance-inventory/inventory.mjs
node agent-tools/guidance-inventory/inventory.mjs --transcripts
node agent-tools/guidance-inventory/check.mjs
node --test agent-tools/guidance-inventory/test/inventory.test.mjs agent-tools/guidance-inventory/test/check.test.mjs
```

`check.mjs` reads `budgets.json` and fails when a repo's always-on text or a skill is over
its cap.

The first command prints the roll-ups and writes CSV and Markdown. `--transcripts` adds counts
from local Cursor transcripts: how often each guidance file was read, and how often each `abc*`
command led a user query. It writes counts only. If the transcript format cannot be parsed, that
mode says so and skips the counts.

## Harness probes

`harness-probes/` asks Cursor and OpenCode which canary files they loaded.
`agent-tools/harness-probes/AGENT-TOOLS-HARNESS-PROBES.md` has the commands. Reports go to
`.artifacts/agent-efficiency/probes/`.
