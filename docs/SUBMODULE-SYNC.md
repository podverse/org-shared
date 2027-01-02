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
`.github/workflows/sync-org-shared-submodule.yml` in `podverse/org-shared`.

## Triggers

Consumer callers are event-driven. A push to `podverse/org-shared` `main` runs the dispatcher
in this repository, which sends each consumer a `repository_dispatch` event named
`org-shared-updated`. Each consumer keeps a low-frequency daily reconciliation schedule for
missed dispatches and a manual `workflow_dispatch` for dry runs or backfill:

```yaml
name: Sync org-shared submodule

on:
  repository_dispatch:
    types: [org-shared-updated]
  schedule:
    - cron: "43 6 * * *"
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
    permissions:
      contents: write
      pull-requests: write
    uses: podverse/org-shared/.github/workflows/sync-org-shared-submodule.yml@main
    with:
      base_branch: develop
      dry_run: ${{ github.event_name == 'workflow_dispatch' && inputs.dry_run == true }}
    secrets:
      app_id: ${{ secrets.PODVERSE_SUBMODULE_SYNC_APP_ID }}
      app_private_key: ${{ secrets.PODVERSE_SUBMODULE_SYNC_APP_PRIVATE_KEY }}
```

The daily schedule is only a reconciliation safety net; normal updates run immediately after
an `org-shared` `main` change. Consumer repositories pin the reusable workflow to a full commit
SHA, so update that pin when adopting a newer version of the reusable workflow.

## Dispatcher

`.github/workflows/dispatch-org-shared-submodule-sync.yml` runs on pushes to `main` and on
manual `workflow_dispatch`. Its job matrix is the explicit, auditable consumer list. Each
entry records the target repository, its `base_branch`, and the dispatch mode:

- `repository_dispatch` (current choice for both consumers): requires `Contents: write` on
  the consumer repository. The consumer's caller workflow must exist on that repository's
  default branch because GitHub delivers `repository_dispatch` to the default branch.
- `workflow_dispatch`: use when the target `base_branch` differs from the consumer default
  branch or the caller workflow is not on the default branch. Requires `Actions: write` on
  the consumer repository and targets `sync-org-shared-submodule.yml` at `ref: <base_branch>`.
  The workflow file must exist on that ref.

The dispatcher uses the `podverse-submodule-sync` GitHub App installation token, scoped to one
consumer repository per matrix job. The workflow-level concurrency group keeps only one run
per merge burst, and a 20-second debounce checks that the triggering SHA is still `main`
before dispatching. A rapid sequence of merges therefore produces one notification for the
latest `main` commit instead of one per merge. The consumer sync always resolves the latest
`org-shared` `main` and is idempotent when a duplicate event arrives.

## Consumer prerequisites

- Organization secrets `PODVERSE_SUBMODULE_SYNC_APP_ID` and
  `PODVERSE_SUBMODULE_SYNC_APP_PRIVATE_KEY` for the `podverse-submodule-sync` GitHub App (app id
  `2729578`), scoped to selected repositories that include `podverse/org-shared` and each
  consumer repository (never all repositories). The App is installed on the consumer
  repository with `Contents: write`. The same organization secrets are used by each consumer
  sync caller and by the `podverse/org-shared` dispatcher to mint its cross-repository token.
- The consumer branch ruleset (for example `develop-protection`) includes the
  `podverse-submodule-sync` integration actor (`2729578`) as a bypass actor with
  `bypass_mode: always`. The app only needs `Contents: write` to merge a pull request.
- GitHub Actions is allowed to create pull requests in the repository (`Settings ->
Actions -> General -> Allow GitHub Actions to create and approve pull requests`, or the
  equivalent API setting `can_approve_pull_request_reviews`).
- For `repository_dispatch`, the GitHub App installation must grant `Contents: write` on the
  consumer. For `workflow_dispatch`, it must grant `Actions: write` instead (or in addition).
- The consumer's caller workflow is on its default branch for `repository_dispatch`, or on
  the configured `base_branch` for `workflow_dispatch`.

The workflow uses the repository `GITHUB_TOKEN` (`contents: write`, `pull-requests:
write`) to push the branch and open the PR; PRs created by `GITHUB_TOKEN` do not start
other pull-request workflows. It then uses the `podverse-submodule-sync` installation token
only for the merge, whose bypass merges the pointer-only PR without waiting for checks or
review. The dispatcher separately uses the app token only for the cross-repository event;
the shared workflow does not use `GITHUB_TOKEN` outside the consumer repository.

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

## Onboarding another consumer

1. Add the `org-shared` submodule and a caller workflow using the triggers above with the
   consumer's `base_branch`.
2. Confirm the `podverse-submodule-sync` App is installed on the consumer with the permission
   required by the chosen dispatch mode (`Contents: write` for `repository_dispatch`, or
   `Actions: write` for `workflow_dispatch`), and confirm the organization secrets are scoped
   to that repository.
3. Confirm the branch ruleset bypass and the Actions pull-request setting above.
4. Add an explicit matrix entry in
   `.github/workflows/dispatch-org-shared-submodule-sync.yml` with `repository`,
   `base_branch`, and `dispatch`, and merge it into `podverse/org-shared` `main`.
5. Run the consumer's `workflow_dispatch` with `dry_run: true` to verify the planned update,
   then let the next `org-shared` `main` push or the daily reconciliation run the real sync.

## Verification and failure behavior

- Use the consumer's `workflow_dispatch` with `dry_run: true` to inspect the planned branch
  and commit update without creating a PR.
- If a dispatcher matrix entry fails, the other consumers still run (`fail-fast: false`); the
  failed job is visible in the org-shared Actions run. Re-run the failed job or dispatch the
  org-shared workflow manually from `main` to retry.
- If a `repository_dispatch` event is missed or a consumer sync fails transiently, the daily
  reconciliation schedule retries it within a day. Consumer syncs remain visible in the
  consumer repository's Actions tab and fail visibly if secrets or permissions are missing.
- The dispatcher's debounce can cancel an older run when a newer push to `main` arrives.
  That is intentional: the newest run resolves the latest `main` and notifies every
  consumer. Manual `workflow_dispatch` on `main` can re-notify all consumers at any time.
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
