# Podverse org architecture (LikeC4)

This directory contains the public, next-gen Podverse organization architecture model in
[LikeC4](https://likec4.dev). It is a single multi-level model so the system context, container
view, auth/network boundaries, and key flows stay in sync.

Legacy repositories are out of scope.

## Model files

| File                 | Purpose                                                                                                           |
| -------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `likec4.config.json` | LikeC4 project configuration.                                                                                     |
| `spec.c4`            | Element kinds (`actor`, `system`, `container`, `component`, `datastore`, `external`) and relationship styles.     |
| `org-level1.c4`      | Level 1 (System Context) for the next-gen Podverse organization.                                                  |
| `dev-sandbox.c4`     | Level 2 (Containers/Processes), Level 3 (Auth & Network Boundaries), and key flows for Local Dev & Agent Sandbox. |

## Views

| View                              | What it shows                                                                                               |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `index` (Level 1 context)         | Operators, Local Dev & Agent Sandbox, GitHub, OpenBao, K3s/GitOps, passive bots, and external providers.    |
| `level2-dev-sandbox`              | Host helpers, `org-sandbox`, per-session egress/ingress proxies, backing services, and external boundaries. |
| `level3-auth-network`             | Token, identity, pairing, and network boundaries.                                                           |
| `flow-token-refresh`              | Unattended 50-minute GitHub App token refresh.                                                              |
| `flow-pairing-link`               | One-time OpenCode pairing link redemption through loopback ingress.                                         |
| `flow-worktree-slot-isolation`    | Sticky worktree slot assignment and slot-isolated backing services/state.                                   |

## View and validate locally

Run from the repository root. The `likec4` CLI is installed on `mbp4` by `pv-nixos-flake`; on
other machines use `npx --yes likec4@1.62.0` (pin the same version in CI).

```bash
likec4 start docs/architecture
likec4 validate docs/architecture
likec4 build docs/architecture -o dist --no-use-dot
```

`--no-use-dot` uses LikeC4's built-in layout and avoids a Graphviz binary dependency.

## Public-repo rule

Treat everything in this directory as public. Never add:

- secrets, tokens, passwords, private keys, real `.env` values, or decrypted secret material;
- private IP addresses, internal hostnames, or private infrastructure addresses;
- personal contact details, account IDs, or real operator handles;
- legacy repository references.

Use logical component names and documented placeholders such as `<handle>`. Loopback
`127.0.0.1` is allowed only where it describes a local-only listener (for example the host broker
and localhost ingress proxy).

## GitHub Pages publishing

`podverse-agent-<handle>` has no Workflows write permission. Workflow-file edits use the
host-only `podverse-workflow-push` App: agents prepare the commit and stop; the operator pushes
the branch on the host with `--openbao-path secret/infra/github/workflow-push` as documented in
[GITHUB-TOKEN-POLICY.md](../GITHUB-TOKEN-POLICY.md), then normal PR/review/merge applies. Never
widen the per-operator App, inject `podverse-workflow-push` into a coding container, or use
`gh auth login`/SSH/classic PAT workarounds.

The workflow file is committed at `.github/workflows/publish-architecture.yml` and reproduced
below. To enable Pages:

1. Confirm `.github/workflows/publish-architecture.yml` is on `main`; later workflow edits use
   the host-only workflow-push procedure above.
2. In repository **Settings → Pages**, set **Source** to **GitHub Actions**.
3. Push to `main` (changes under `docs/architecture/`) or run the workflow manually. The site is
   published at `https://podverse.github.io/org-shared/`.

```yaml
name: Publish architecture diagrams

on:
  push:
    branches:
      - main
    paths:
      - "docs/architecture/**"
      - ".github/workflows/publish-architecture.yml"
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: false

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout
        uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7

      - name: Setup Node.js
        uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7
        with:
          node-version: "26"

      - name: Setup Pages
        id: pages
        uses: actions/configure-pages@45bfe0192ca1faeb007ade9deae92b16b8254a0d # v6

      - name: Validate LikeC4 model
        run: npx --yes likec4@1.62.0 validate docs/architecture

      - name: Build LikeC4 site
        run: >-
          npx --yes likec4@1.62.0 build docs/architecture
          -o dist --base /org-shared/ --no-use-dot

      - name: Upload Pages artifact
        uses: actions/upload-pages-artifact@184611a949513b20f61dfa428290541c8711cfdf # v5
        with:
          path: dist

  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    permissions:
      pages: write
      id-token: write
    steps:
      - name: Deploy to GitHub Pages
        id: deployment
        uses: actions/deploy-pages@368f82528645a54fb793d4d04e342629a3f51346 # v5
```
