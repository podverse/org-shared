# Automatic org-shared submodule sync

Consumer repositories can bump their `org-shared` submodule pointer to the latest
`podverse/org-shared` `main` commit automatically. The shared workflow:

1. Checks out the consumer base branch and resolves the current `org-shared` gitlink.
2. Fetches `podverse/org-shared` `main` and requires a fast-forward update from the current
   pointer. Diverged pointers fail visibly for manual resolution.
3. Verifies the staged diff contains exactly one mode `160000` gitlink update for
   `org-shared` and no product files.
4. Commits and pushes a deterministic branch `chore/sync-org-shared-<target12>`, opens a
   pointer-only pull request, and reuses an existing open automation PR for that branch if
   one is already present.
5. Merges the pointer-only PR with a merge commit using the `podverse-submodule-sync` GitHub App
   token and its branch-ruleset bypass. No product tests run and no review approval is
   required.

The reusable workflow lives at
`.github/workflows/sync-org-shared-submodule.yml` in `podverse/org-shared`. Consumer
callers run on a schedule and on manual dispatch:

```yaml
name: Sync org-shared submodule

on:
  schedule:
    - cron: "17 * * * *"
  workflow_dispatch:
    inputs:
      dry_run:
        description: "Report the planned sync without opening or merging a PR"
        required: false
        default: false
        type: boolean

permissions:
  contents: write
  pull-requests: write

concurrency:
  group: sync-org-shared-submodule
  cancel-in-progress: false

jobs:
  sync:
    uses: podverse/org-shared/.github/workflows/sync-org-shared-submodule.yml@main
    with:
      base_branch: develop
      dry_run: ${{ github.event_name == 'workflow_dispatch' && inputs.dry_run == true }}
    secrets:
      app_id: ${{ secrets.PODVERSE_SUBMODULE_SYNC_APP_ID }}
      app_private_key: ${{ secrets.PODVERSE_SUBMODULE_SYNC_APP_PRIVATE_KEY }}
```

## Consumer prerequisites

- Organization secrets `PODVERSE_SUBMODULE_SYNC_APP_ID` and
  `PODVERSE_SUBMODULE_SYNC_APP_PRIVATE_KEY` for the `podverse-submodule-sync` GitHub App (app id
  `2729578`), scoped to selected repositories that include `podverse/org-shared` and each
  consumer repository (never all repositories). The App is installed on the consumer
  repository with `Contents: write`.
  The legacy per-repository `APP_ID` and `APP_PRIVATE_KEY` secrets are migration-only; remove
  them after the organization secrets and workflow references are verified (tracked in
  [#367](https://github.com/podverse/org-shared/issues/367)).
- The consumer branch ruleset (for example `develop-protection`) includes the
  `podverse-submodule-sync` integration actor (`2729578`) as a bypass actor with
  `bypass_mode: always`. The app only needs `Contents: write` to merge a pull request.
- GitHub Actions is allowed to create pull requests in the repository (`Settings ->
Actions -> General -> Allow GitHub Actions to create and approve pull requests`, or the
  equivalent API setting `can_approve_pull_request_reviews`).

The workflow uses the repository `GITHUB_TOKEN` (`contents: write`, `pull-requests:
write`) to push the branch and open the PR; PRs created by `GITHUB_TOKEN` do not start
other pull-request workflows. It then uses the `podverse-submodule-sync` installation token
only for the merge, whose bypass merges the pointer-only PR without waiting for checks or
review.

## Workflow-file changes (host-only)

Adding or updating `.github/workflows/sync-org-shared-submodule.yml` in a consumer, changing
the reusable workflow, or adding the event-driven dispatcher workflow in `podverse/org-shared`
touches `.github/workflows/*`, which `podverse-agent-<handle>` cannot push. Agents prepare the
commit and PR text and stop; an operator pushes the branch on the host with the dedicated
host-only `podverse-workflow-push` App:

```bash
python3 ~/repos/pv/org-shared/llm/scripts/github-app-command.py --openbao-path secret/infra/github/workflow-push --repo podverse/org-shared -- git -C ~/repos/pv/worktrees/org-shared_feature_example push origin feature/example
```

Use `--repo podverse/podverse` or `--repo podverse/metaboost` for a consumer workflow branch.
Then open or update the PR with the normal per-operator helper (`AGENT_GITHUB_APP_PATH`) or the
operator's human UI, and follow normal review and merge. The workflow-push App has no Pull
requests write and must not be injected into a container, set as `AGENT_GITHUB_APP_PATH`, added
as a Ruleset bypass actor, or used to widen `podverse-agent-*`; never use `gh auth login`, SSH,
or a classic PAT workaround. Daily `workstation-<handle>` logins cannot read the canonical
OpenBao path `secret/infra/github/workflow-push` without a policy grant; host use starts with
`operator` (or an `openbao-operator` admin). See
[GITHUB-TOKEN-POLICY.md](GITHUB-TOKEN-POLICY.md) for permissions, metadata, and the
`k.podcastdj.com` least-privilege policy follow-up.

When enabling the event-driven dispatcher workflow in `podverse/org-shared`, confirm the
organization secrets `PODVERSE_SUBMODULE_SYNC_APP_ID` and
`PODVERSE_SUBMODULE_SYNC_APP_PRIVATE_KEY` are available to `podverse/org-shared` and each consumer
repository. No per-repository duplicate is needed after migration. Never print secret values.

## Verification and failure behavior

- Use the caller's `workflow_dispatch` with `dry_run: true` to inspect the planned branch
  and commit update without creating a PR.
- A diverged pointer (the current recorded commit is not an ancestor of upstream `main`)
  fails the workflow instead of rewriting history.
- An existing open automation PR for the target branch is verified to change only the
  submodule path and point at the target commit before it is merged.
- A stale remote automation branch with no open PR is deleted before the new branch is
  pushed. The PR title and body record the old and new pointer SHAs and upstream commit
  summaries.
- If the `podverse-submodule-sync` secrets or bypass are missing, the sync job fails visibly;
  the existing manual `abcagentmanager` stale-submodule prompt remains a fallback until
  the automation is verified in each consumer.
