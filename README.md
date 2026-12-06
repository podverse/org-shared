# org-shared

Org-wide files shared by the organization's repos. It commits on `main` and does not use pull
requests.

Licensed under the GNU Affero General Public License v3.0. See [LICENSE](LICENSE).

## Here today

- Nix flake (Node 24), a private npm workspace root, and Renovate config
- Cursor rules for naming, operator commands, secrets, and the `next` shorthand
- Both plan sets under `.llm/plans/`
- Org label list (`labels/`, [docs/LABELS.md](docs/LABELS.md))

## Arrives later

- Shared terminal tabs and the workspace file
- `@podverse/org-tokens` under `packages/`
- LLM guidance under `llm/`
- Agent tools under `agent-tools/`

## Plans

- [org-shared-now](.llm/plans/active/org-shared-now/00-INDEX.md) — run this set
- [org-shared-later](.llm/plans/active/org-shared-later/00-INDEX.md) — do not run until its gate is open
