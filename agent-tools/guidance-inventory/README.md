# Guidance inventory

Inventories agent guidance for every folder in `org.code-workspace`. One command prints the
roll-ups and writes CSV and Markdown. No dependencies beyond Node.

From the org-shared root:

```bash
node agent-tools/guidance-inventory/inventory.mjs
node agent-tools/guidance-inventory/inventory.mjs --transcripts
node --test agent-tools/guidance-inventory/test/inventory.test.mjs
```

`--workspace` points at a different `.code-workspace` file. `--out` sets the report directory.
The default directory is `.artifacts/agent-efficiency/inventory/` under the org-shared folder.
`--transcripts` reads `~/.cursor/projects/*/agent-transcripts/*.jsonl` and writes counts only.
`--transcripts-root` points that mode at another directory.

Approximate tokens are bytes / 4, rounded. Always-on bytes for a repo opened alone are
harness-loaded rules with `alwaysApply`, the repo-root `AGENTS.md`, and the repo-root
`.cursorrules`. The multi-root total counts a shared file once per root.
