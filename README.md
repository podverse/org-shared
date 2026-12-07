# org-shared

Org-wide files shared by the organization's repos. Changes are pull requests into `main`.
Do not commit on `main`.

Licensed under the GNU Affero General Public License v3.0. See [LICENSE](LICENSE).

## Here today

- Nix flake (Node 24), a private npm workspace root, and Renovate config
- Cursor rules for naming, operator commands, secrets, and the `next` shorthand
- Both plan sets under `.llm/plans/`
- Org label list (`labels/`, [docs/LABELS.md](docs/LABELS.md))
- Shared terminal tabs and the workspace file
- [`@podverse/org-tokens`](packages/tokens/README.md) under `packages/`
- [`@podverse/org-react-web`](packages/react-web/PACKAGES-REACT-WEB.md) under `packages/`
- [LLM guidance](llm/README.md) under `llm/`
- [Agent tools](agent-tools/README.md) under `agent-tools/`
- [Local dev stack](dev-env/README.md) under `dev-env/` (shared Podverse and MetaBoost corpus)

## Plans

- [org-shared-now](.llm/plans/completed/org-shared-now/00-INDEX.md) — finished
- [org-shared-later](.llm/plans/active/org-shared-later/00-INDEX.md) — do not run until its gate is open
