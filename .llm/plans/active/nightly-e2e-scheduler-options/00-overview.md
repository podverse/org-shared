# Nightly E2E scheduler and guard-clutter options

Status: implemented — Option 3 (external scheduler with dispatch-only nightly workflows). The
org-shared scheduler and JWT-clock fix merged in [PR #375](https://github.com/podverse/org-shared/pull/375)
and [PR #378](https://github.com/podverse/org-shared/pull/378); the Air OpenBao identity merged
in [k PR #20](https://github.com/podverse/k.podcastdj.com/pull/20); dispatch-only product
workflows merged in [Podverse PR #1268](https://github.com/podverse/podverse/pull/1268) and
[MetaBoost PR #308](https://github.com/podverse/metaboost/pull/308). Air App/OpenBao credential,
token renewal, copied scheduler files, and launchd job are installed and dry-run/kickstart
verified. Remaining live verification: confirm the next 04:00 `America/Chicago` (10:00 UTC
during CST) scheduled run creates only actual executions. This plan-only draft stays draft and
is never merged.

This record documents the prior nightly E2E scheduling and change-gate behavior in Podverse
and MetaBoost, compares options for removing ambiguous guard-only Actions history, and records
the operator's decision and implementation status.

## Prior behavior (before Option 3)

Podverse and MetaBoost both run `.github/workflows/nightly-e2e.yml`
([Podverse](https://github.com/podverse/podverse/blob/develop/.github/workflows/nightly-e2e.yml),
[MetaBoost](https://github.com/podverse/metaboost/blob/develop/.github/workflows/nightly-e2e.yml))
on two daily UTC schedules: `09:00` and `10:00`. Each scheduled run starts a guard job that
evaluates the change gate and allows the full suite only when the local hour in
`America/Chicago` is `04`. GitHub Actions cron is UTC, and `America/Chicago` observes daylight
saving time, so two UTC triggers are needed to keep 04:00 local year-round.

Scheduled runs are change-gated against the last commit that actually ran tests (success or
failure; ignoring cancelled, out-of-window, and change-gate-skipped runs). An unchanged SHA
skips as `no-changes`; documentation/non-code-only changes skip as `docs-only`; any code,
config, workflow, script, lockfile, or unknown path runs. Manual `workflow_dispatch` always runs
as the explicit override.

This matches the current policy in [TEST-TIERS.md](/docs/testing/TEST-TIERS.md) (`Full` and
`Branch and schedule`) and [ADOPTION.md](/docs/testing/ADOPTION.md) (adoption order step 5).

## Problem evidence

- The dual cron produces two scheduled workflow runs per day: one guaranteed out-of-window
  guard-only run (observed near 09:07 UTC) and one in-window run (observed near 10:03 UTC).
  GitHub Actions schedule triggers cannot be conditionally hidden or path-filtered, and a
  job-level guard still creates a workflow run record.
- The guard-only run exits successfully with every suite job skipped, so the run list shows a
  green `Nightly E2E` entry even though nothing ran. In-window `no-changes` and `docs-only`
  skips also appear as green runs with no suite execution.
- Podverse Actions history shows the ambiguity:
  - 2026-12-31: run
    [#29](https://github.com/podverse/podverse/actions/runs/52936773148) at 09:07 UTC was a
    green guard-only skip; run
    [#30](https://github.com/podverse/podverse/actions/runs/52944582644) at 10:03 UTC was the
    actual suite run, and it failed.
  - 2027-01-01: runs
    [#31](https://github.com/podverse/podverse/actions/runs/53117195851) and
    [#32](https://github.com/podverse/podverse/actions/runs/53123022756) were both green with
    all suite jobs skipped on the unchanged SHA `5509351df3aef335f77e9fbc3d163aec6b1e1d53`
    (guard-only and `no-changes`/`docs-only` skips).
  - MetaBoost shows the same pattern on the same dates (runs #12/#13 and #14/#15).
- A green skip is indistinguishable from a real full-suite pass in the run list without
  opening the run summary and inspecting skipped jobs. This caused operator confusion about a
  "successful" run followed by a failure.

## Options

| Option | Behavior | Pros | Cons |
| --- | --- | --- | --- |
| 1. Keep dual cron + in-workflow guard | Keep `09:00` and `10:00` UTC schedules with the `04` local-hour guard. | Exact 04:00 `America/Chicago` year-round; already implemented and policy-compliant; no new infrastructure or credentials. | One guaranteed guard-only run per day, plus guard-only `no-changes`/`docs-only` runs; green skips remain indistinguishable from real passes in Actions history. |
| 2. Use one fixed UTC cron | Run one scheduled workflow per day instead of two. | Half the scheduled run records; simple change. | Local time shifts by an hour across DST (03:00 or 05:00 instead of 04:00); still leaves guard-only and `no-changes`/`docs-only` green runs in history; requires relaxing the 04:00 policy or accepting drift. |
| 3. External scheduler + dispatch-only workflows | Move scheduling and change/time gating outside GitHub Actions (for example Hermes or host cron with a least-privilege GitHub App token); make workflows `workflow_dispatch` and/or `repository_dispatch` only. | Actions history shows only actual executions; scheduler can compute exact 04:00 local time; clean automated vs manual distinction is possible. | Adds external scheduler reliability and ownership; needs an `actions:write` credential/security boundary; needs state or GitHub API lookup for last-tested SHA; change gate must distinguish automated dispatch from manual override. |

### Rejected or partial ideas

- Deleting scheduled runs through the API is not a fix: it tampers with audit history and is
  unreliable.
- A separate scheduled workflow still creates Actions run history somewhere.
- GitHub schedule triggers have no timezone support and no native paths filter; job-level or
  step-level guards cannot prevent the workflow run record.

## Recommendation

If clean and unambiguous Actions history is the priority, choose **option 3** (external
scheduler + dispatch-only workflows). Otherwise keep **option 1** and explicitly accept one
guard-only green run per day, optionally improving run naming or summary observability so skips
are easier to recognize. Choose **option 2** only if exact 04:00 local time is relaxed.

Option 3 would require updating [TEST-TIERS.md](/docs/testing/TEST-TIERS.md),
[ADOPTION.md](/docs/testing/ADOPTION.md), and both product workflow files later. No
implementation is part of this record.

## Operator decision

Resolved on 2027-01-02:

1. **Direction:** Option 3 — external scheduler with dispatch-only nightly workflows.
2. **Runtime/location:** Air host scheduler running the deterministic script from `org-shared`
   (no Hermes room or model).
3. **Credential:** dedicated `podverse-nightly-scheduler` GitHub App (`Actions: write`,
   `Contents: read`, `Metadata: read`) installed only on `podverse/podverse` and
   `podverse/metaboost`, with `app_id`/`github_app_pem` in OpenBao at
   `secret/infra/github/nightly-scheduler`.

Implementation completed and merged: org-shared scheduler/tests/docs in [PR #375](https://github.com/podverse/org-shared/pull/375)
and [PR #378](https://github.com/podverse/org-shared/pull/378); Air policy/token role in
[k PR #20](https://github.com/podverse/k.podcastdj.com/pull/20); Podverse and MetaBoost
dispatch-only workflows in [PR #1268](https://github.com/podverse/podverse/pull/1268) and
[PR #308](https://github.com/podverse/metaboost/pull/308). App `podverse-nightly-scheduler`
(app id `6503551`) is created and stored at `secret/infra/github/nightly-scheduler`; Air has
the read-only token, 15-minute renewal, copied scheduler files, and the loaded launchd job
with a successful outside-window kickstart.

Remaining: verify the next 04:00 `America/Chicago` (10:00 UTC during CST) scheduled run
creates only actual executions and no guard-only/skip runs, and confirm manual
`workflow_dispatch` still runs the full suite. Optional cleanup: delete the local downloaded
App PEM if still present, remove the temporary old `id_ed25519_al` authorized key on Air, and
remove the retained merged worktrees under `worktrees/` when convenient. This plan-only draft
stays draft and is never merged.

## Follow-up and boundaries

- **Org-shared implementation:** [PR #375](https://github.com/podverse/org-shared/pull/375) and
  [PR #378](https://github.com/podverse/org-shared/pull/378) merged the scheduler
  script/tests, JWT-clock fix, policy updates, and operator installation guide.
- **Air OpenBao identity:** [k PR #20](https://github.com/podverse/k.podcastdj.com/pull/20)
  merged the `hermes-air-nightly-scheduler` policy/role; `configure.sh` and `verify.sh` were
  applied, and Air's token/renewal/launchd setup is installed.
- **Product changes:** [Podverse PR #1268](https://github.com/podverse/podverse/pull/1268) and
  [MetaBoost PR #308](https://github.com/podverse/metaboost/pull/308) removed the scheduled
  triggers and in-workflow change gates; no run deletion or Actions history cleanup was
  performed.
- **Live verification remaining:** wait for the next 04:00 `America/Chicago` scheduler firing
  (10:00 UTC during CST), inspect Air logs and both repos' Actions lists, and confirm only
  actual executions appear.
- This plan-only draft remains open as a draft and is never marked ready or merged.
