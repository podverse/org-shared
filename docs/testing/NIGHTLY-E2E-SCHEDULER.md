# Nightly E2E scheduler

The Podverse and MetaBoost `nightly-e2e.yml` workflows are `workflow_dispatch`-only. A
deterministic scheduler on the bot host runs the 04:00 `America/Chicago` gate outside GitHub
Actions and dispatches only actual executions, so Actions history contains no scheduled
guard-only, `no-changes`, or `docs-only` runs.

The scheduler script lives in [`scripts/testing/nightly-e2e-scheduler.mjs`](/scripts/testing/nightly-e2e-scheduler.mjs).
Manual `workflow_dispatch` remains the explicit full-suite override.

## Behavior

At 04:00 `America/Chicago` on the bot host, the scheduler evaluates `podverse/podverse` and
`podverse/metaboost` on `develop`:

- Outside the 04:00 `America/Chicago` hour it exits without calling GitHub (`outside-window`).
- It reads completed `nightly-e2e.yml` runs from the Actions API and ignores cancelled,
  guard-only, and non-executing runs. The last SHA with suite jobs actually run (success or
  failure) is the tested baseline.
- If the branch SHA matches the last tested SHA, it skips as `no-changes`.
- If every changed path is documentation/non-code (`docs/**`, `**/*.md`, `.llm/**`,
  `.agents/**`, `.cursor/**`, `release-notes/**`, `LICENSE`), it skips as `docs-only`.
- Any code, config, workflow, script, lockfile, unknown path, failed comparison, or truncated
  compare response fails closed and dispatches.
- Podverse also applies the mobile-relevant path gate before dispatch and passes
  `mobile=run|skip`; MetaBoost has no mobile jobs.
- A skipped evaluation exits 0 and logs the reason. It creates no Actions run, no job summary,
  no test-summary artifact, and does not mark prior failures recovered.
- A dispatched workflow records `source=scheduler`. Manual dispatches default to
  `source=manual` and always run the full suite on the requested ref.

## Credential and permissions

Use the dedicated `podverse-nightly-scheduler` GitHub App, installed only on
`podverse/podverse` and `podverse/metaboost` with:

- `Actions: write`
- `Contents: read`
- `Metadata: read`

The App has no `Workflows` or `Contents` write permission, no pull-request permission, and no
ruleset bypass. Do not reuse `podverse-workflow-push`, `podverse-submodule-sync`, the PR-bot
App, or the CI test-triage App for dispatch.

Store the credential in OpenBao KV v2 at `secret/infra/github/nightly-scheduler` with keys
`app_id` and `github_app_pem`. Set `custom_metadata` per the `secret-expiry-tracking` standard:
`owner`, `purpose`, `rotation_due_at`, `rotation_interval_days`, `last_reviewed_at`,
`review_interval_days`, and `verification_method=metadata-only`. Never print or commit values.

The Air host scheduler runs the script through `openbao-secrets.mjs` and only maps the two
keys into the child environment:

```bash
node scripts/testing/openbao-secrets.mjs \
  --path secret/infra/github/nightly-scheduler \
  --map app_id=NIGHTLY_SCHEDULER_APP_ID \
  --map github_app_pem=NIGHTLY_SCHEDULER_APP_PRIVATE_KEY \
  -- node scripts/testing/nightly-e2e-scheduler.mjs
```

The host needs read-only access to that OpenBao path through a host-only least-privilege
policy in `podverse/k.podcastdj.com`. The App key stays on the bot host, never in a coding
container, repo file, command argument, log, or artifact.

## Air host installation

The bot host is operator-only: coding agents never SSH to it or hold its credentials. After
this change merges, the operator:

1. Creates the `podverse-nightly-scheduler` GitHub App with the permissions above and installs
   it on `podverse/podverse` and `podverse/metaboost`.
2. Stores `app_id` and `github_app_pem` at `secret/infra/github/nightly-scheduler` through
   hidden input and sets the KV metadata.
3. Grants the Air host identity read-only access to
   `secret/data/infra/github/nightly-scheduler` and provides the host OpenBao address/token
   through the existing host OpenBao mechanism.
4. Copies `scripts/testing/nightly-e2e-scheduler.mjs` and `scripts/testing/openbao-secrets.mjs`
   into a reviewed host scheduler directory (for example
   `~/.local/share/podverse/nightly-e2e-scheduler/`) and runs only those copied files. Update
   the copies only when a reviewed PR changes them.
5. Adds a launchd job at `~/Library/LaunchAgents/com.podverse.nightly-e2e-scheduler.plist` for
   04:00 local time with logs outside the repo, then loads it. If Air is not on
   `America/Chicago`, adjust the local hour so it still runs during 04:00 `America/Chicago`;
   the script itself checks the timezone and skips `outside-window` otherwise.

   ```xml
   <?xml version="1.0" encoding="UTF-8"?>
   <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
   <plist version="1.0">
   <dict>
     <key>Label</key>
     <string>com.podverse.nightly-e2e-scheduler</string>
     <key>ProgramArguments</key>
     <array>
       <string>/bin/bash</string>
       <string>-lc</string>
       <string>exec "$HOME/.local/share/podverse/nightly-e2e-scheduler/run.sh"</string>
     </array>
     <key>StartCalendarInterval</key>
     <dict>
       <key>Hour</key>
       <integer>4</integer>
       <key>Minute</key>
       <integer>0</integer>
     </dict>
     <key>StandardOutPath</key>
     <string>/tmp/podverse-nightly-e2e-scheduler.log</string>
     <key>StandardErrorPath</key>
     <string>/tmp/podverse-nightly-e2e-scheduler.err.log</string>
   </dict>
   </plist>
   ```

6. Verifies a dry run before enabling dispatch:

   ```bash
   node scripts/testing/openbao-secrets.mjs \
     --path secret/infra/github/nightly-scheduler \
     --map app_id=NIGHTLY_SCHEDULER_APP_ID \
     --map github_app_pem=NIGHTLY_SCHEDULER_APP_PRIVATE_KEY \
     -- node scripts/testing/nightly-e2e-scheduler.mjs \
       --dry-run --now 2027-01-02T10:00:00Z
   ```

   The dry run prints one `repo=... action=would-dispatch|skip` line per repository without
   dispatching. Confirm the next 04:00 run creates only real executions in
   `podverse/podverse` and `podverse/metaboost` Actions history.

## Verification

- `node --test scripts/testing/nightly-e2e-scheduler.test.mjs`
- Dry run with `--now` inside and outside the 04:00 `America/Chicago` hour; confirm outside hours
  print `skipReason=outside-window` with no GitHub API calls.
- Manual `workflow_dispatch` on any ref still runs the full suite with default `source=manual`.
