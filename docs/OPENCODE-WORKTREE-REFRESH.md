# OpenCode worktree refresh

OpenCode has no built-in setting for automatically discovering worktrees created outside
OpenCode (for example with `git worktree add` from an operator or agent command). The desktop
worktree picker reads a saved inventory. `POST /api/worktree/refresh` asks the server to run
discovery across the project's checkout roots and update that inventory.

`org-shared` includes a small local OpenCode plugin at
`.opencode/plugins/worktree-refresh/index.ts`. OpenCode auto-discovers it from `.opencode/plugins/`
and, while an `org-shared` location is active, refreshes the project's worktree inventory once
shortly after setup and every 5 minutes afterward. New sibling worktrees then appear in the
desktop worktree dropdown without a manual refresh, and removed worktrees are pruned.

`refresh` loads the canonical configuration and reconciles the saved inventory, so it is
heavier than a bare `git worktree list`. Keep the interval conservative; use the manual
refresh below when immediate discovery matters.

The plugin only calls the official `ctx.worktree.refresh({ projectID })` API; it does not edit
the OpenCode database or discover remote branches.

## If auto-refresh is not active

- Reload the OpenCode window or restart the background service so the plugin loads.
- Run a one-off refresh for a project (project ID from `opencode api get /api/project`):

  ```bash
  opencode api post /api/worktree/refresh --data '{"projectID":"<project-id>"}'
  ```

## Consumers

Other repos do not inherit this plugin from the `org-shared` submodule. To use it in another
repo, either copy the plugin directory into that repo's `.opencode/plugins/` or add its path to
that repo's `opencode.json(c)` `plugins` array, for example
`"plugins": ["./org-shared/.opencode/plugins/worktree-refresh"]`. That is a separate change in
each consumer.
