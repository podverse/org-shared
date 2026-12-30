# org-shared

Org-wide files shared by the organization's repos. Changes are pull requests into `main`.
Do not commit on `main`.

Licensed under the GNU Affero General Public License v3.0. See [LICENSE](LICENSE).

## Here today

- Nix flake (Node 24), a private npm workspace root, and Renovate config
- Cursor rules for naming, operator commands, secrets, and the `next` shorthand
- Both plan sets under `.llm/plans/`
- Org label list (`labels/`, [docs/LABELS.md](docs/LABELS.md))
- [GitHub token policy](docs/GITHUB-TOKEN-POLICY.md) (GitHub Apps/fine-grained by default; private GHCR classic-PAT exception)
- Shared terminal tabs and the workspace file
- [`@podverse/org-tokens`](packages/tokens/README.md) under `packages/`
- [`@podverse/org-react-web`](packages/react-web/PACKAGES-REACT-WEB.md) under `packages/`
- [`@podverse/org-react-native`](docs/react-native-app.md) under `packages/`
- [Testing policy, reporting, and per-monorepo adoption guide](docs/testing/ADOPTION.md) under `docs/testing/`
- [LLM guidance](llm/README.md) under `llm/`
- [Agent tools](agent-tools/README.md) under `agent-tools/`
- [Repository, worktree, and workspace layout](docs/REPOSITORY-LAYOUT.md)
- [Worktree isolation](docs/WORKTREE-ISOLATION.md) & [`worktree-env`](worktree-env/README.md) (parallel worktree slots, ports, and E2E concurrency limits)
- [Containerized agent sandbox](sandbox/README.md) under `sandbox/` (hardened OCI image, `.devcontainer/devcontainer.json`, and egress allowlist proxy)
- [Local dev stack](dev-env/README.md) under `dev-env/` (shared Podverse and MetaBoost corpus)

## Packages

A package under `packages/` publishes when a pull request merges into `main`. Leave
`version` unchanged for a patch. Set `version` above the version on npm for a minor or
major. CI tags `org-<package>-vX.Y.Z` and publishes. It does not commit the patch bump.

Podverse and MetaBoost depend on a caret range. A minor or major moves on the grouped
Renovate pull request for `@podverse/org-*`.

## Plans

- [org-shared-later](.llm/plans/active/org-shared-later/00-INDEX.md) — do not run until its gate is open
