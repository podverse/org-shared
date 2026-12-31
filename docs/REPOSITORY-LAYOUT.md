# Repository, worktree, and workspace layout

The organization keeps one clean repos root (for example `~/repos/pv`). Only primary
repository checkouts live at the top level. Linked worktrees and workspace files live in
their own subdirectories.

```text
~/repos/pv/
├── agent-tools/
├── bots/
├── k.podcastdj.com/
├── metaboost/
├── org-shared/
├── podverse/
├── ...
├── worktrees/
│   ├── metaboost_feature_example/
│   ├── org-shared_llm_example/
│   └── podverse_feature_example/
└── workspaces/
    └── org-agent-efficiency.code-workspace
```

## Rules

- Primary checkouts are direct children of the repos root. Their names are the repository
  names (`org-shared`, `podverse`, `metaboost`, and so on).
- Every linked worktree lives under `<repos-root>/worktrees/`. Its directory name is
  `<repo>_<branch_slug>`, where `/` and `-` in the branch name become `_`. For example,
  branch `feature/add-chapters` in `podverse` is
  `<repos-root>/worktrees/podverse_feature_add_chapters`.
- Multi-root workspace files (`*.code-workspace`) and other throwaway workspaces live
  under `<repos-root>/workspaces/`. Do not leave them at the top level. The committed
  `org.code-workspace` remains in the `org-shared` repository; ad-hoc workspace files go in
  `workspaces/`.
- Create a worktree from its primary checkout with a path under `../worktrees/`:

  ```bash
  git -C podverse worktree add -b feature/add-chapters \
    ../worktrees/podverse_feature_add_chapters origin/develop
  ```

- Remove a worktree from its primary checkout with `remove-worktree.sh`:

  ```bash
  cd ~/repos/pv/podverse
  ../org-shared/llm/scripts/remove-worktree.sh --delete-branch \
    ../worktrees/podverse_feature_add_chapters
  ```

- `org-sandbox spawn` and `plan-runner --worktrees` create worktrees under
  `<repos-root>/worktrees/` automatically. The operator-run `scripts/alpha-deploy` flow also
  puts temporary release-note and GitOps worktrees there.
- The shared layout helpers are in `worktree-env/src/layout.mjs`. Scripts that need a
  worktree path use that module (or the same naming rule in Python) instead of hardcoding
  a path layout.

## Migrating an existing workstation

The one-time migration moves linked worktrees that are direct children of the repos root
into `worktrees/`—including linked worktrees owned by submodule git directories such as
`podverse/.git/modules/org-shared`—moves top-level `*.code-workspace` files into
`workspaces/` while fixing their relative folder paths, and updates `worktree-env` slot
registry and sandbox session paths. It uses `git worktree repair` and fixes submodule
gitdir/worktree links. Unregistered leftover directories are not moved.

Stop running `org-sandbox` containers before running it. Preview first, then apply:

```bash
cd ~/repos/pv/org-shared
node scripts/migrate/migrate-worktree-layout.mjs --root ~/repos/pv --dry-run
node scripts/migrate/migrate-worktree-layout.mjs --root ~/repos/pv
```

The script is idempotent: worktrees already under `worktrees/` and workspace files already
under `workspaces/` are left alone. It skips linked worktrees that are not direct children
of the repos root and prints them for manual review.
