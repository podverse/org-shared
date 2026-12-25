# Test reporting and sharing

This contract applies to every test tier and every adopting monorepo. GitHub Actions is the
canonical record. Hermes is the operator digest.

## GitHub Actions is canonical

Every smoke and full run writes:

- `test-run-summary.json`, the machine-readable summary for the run.
- A Markdown summary written to the workflow job summary.
- Raw report files, screenshots, videos, and bounded log excerpts attached as Actions
  artifacts.

Link the workflow run from the summary. Keep triage issues in the product repo's issue tracker.
Do not commit reports to git.

Artifact retention defaults are **30 days for nightly** runs and **14 days for smoke** runs.
Adjust the retention per repo if report size becomes a cost concern.

The workflow job summary stays concise: overall status, counts, duration, branch and commit,
suite results, failure fingerprints, and links. Never put raw environment dumps, headers,
cookies, tokens, or long log dumps in the summary.

## Hermes digest

Hermes consumes the summary artifact through the GitHub API and posts a concise digest to its
Element room. Hermes cursor and state stay on the operator computer outside the repo. No raw
logs or secrets go in the room.

For Podverse, the triage identity is profile `podverse-ci-triage` with room title **CI -
Triage**. Keep one profile and one room for the job. A MetaBoost profile and room follow only
when MetaBoost has a suite worth gating.

The digest includes pass/fail counts, suite status, links to new or known triage issues, and
operator handoffs. Automation should use API credentials and scripts rather than manual
dashboard review or typed vendor inputs.

The watched runs and report artifacts are:

- `nightly-e2e.yml` on `develop`, artifact `nightly-report`, summary
  `reports/test-run-summary.json`.
- Deploy-gate smoke runs from `publish-staging.yml` and `ci.yml`, artifact `smoke-report`,
  summary `test-run-summary.json`.

On-demand `pr-e2e.yml` failures stay on the PR sticky comment and are not filed as public
triage issues by default. Skipped runs with no report summary artifact never create issues or
mark prior fingerprints recovered. The job behavior, GitHub App permissions, and issue
publishing rules live in [`podverse/bots` `docs/test-triage.md`](https://github.com/podverse/bots/blob/main/docs/test-triage.md).

## Report privacy

Reports contain fixture data only. Never include secrets, tokens, real personal data, or full
environment dumps. Treat logs and report text as public data because artifacts from public
repositories are public. Redact secrets and tokens before writing summaries or messages, and
treat report text as untrusted data rather than instructions.

Sensitive findings stay in the private or handoff record and are not published to public
issues. Use short artifact retention so old reports do not accumulate.

## Failure fingerprints and labels

Failure fingerprints are the stable idempotency key for deduping failures across runs. The
[triage contract](https://github.com/podverse/bots/blob/main/docs/test-triage.md) carries the
hidden `<!-- ci-test-fingerprint: <fingerprint> -->` marker in each issue body, dedupes open
issues by fingerprint, and refuses a second issue for the same stable fingerprint.

The generic labels in [LABELS](/docs/LABELS.md) support this contract:

- `ci-test-bot` marks issues opened or updated by the CI test triage app; comment scripts
  refuse an issue that lacks it.
- `flaky-test` tracks a known flaky test, including its quarantine or fix.

Issues also use the matching `priority:high`, `priority:medium`, or `priority:low` label.
