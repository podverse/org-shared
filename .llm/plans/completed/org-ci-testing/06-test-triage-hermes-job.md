# 06 — Hermes test-failure triage and fix proposals

**Repos:** podverse-bots (job behavior + scripts) + org-shared (policy hooks) + podverse (labels
or report fields if missing) · **Covers:** R7, R8 · **Depends on:** 02, 03, 04, plus OpenBao
live, available, and functional for plan completion. Starts after both smoke and nightly reports
exist; can then run concurrently with 05 Phase C and 08b. Owns podverse-bots files plus the
org-shared `docs/testing/TEST-REPORTING.md` edit; does not edit Podverse CI workflows or
selector/provider files. This plan is not complete until OpenBao is live, available, and
functional and the triage credential path is verified through OpenBao.

## Goal

After smoke or nightly failures, a Hermes job sweeps the runs, checks for existing open issues,
classifies each failure, and either opens/updates one issue per fingerprint with a proposed fix
or records a private/handoff result. Modeled on the existing alert-triage job: one profile, one
Element room, GitHub App tokens minted by scripts, state on the operator computer, model never
holds keys or calls `gh`.

## Files

- `podverse-bots/docs/test-triage.md` (new job behavior)
- `podverse-bots/README.md` (edit job table)
- `podverse-bots/docs/podverse.md` (edit app room/credential notes if needed)
- `podverse-bots/docs/site.example.json` (or a new `test-triage-site.example.json` shape)
- `podverse-bots/scripts/test-triage-digest.py` (new — fetch completed watched runs and reports
  through the GitHub App API, emit sanitized failure digest)
- `podverse-bots/scripts/publish-test-issue.sh` (new)
- `podverse-bots/scripts/comment-test-issue.sh` (new)
- `podverse-bots/scripts/test-triage-site.sh` (new or shared helper)
- `podverse-bots/scripts/check-public.sh` (edit only if it needs to know about the new state
  files so it still refuses committing them)
- `org-shared/docs/testing/TEST-REPORTING.md` (edit if the room/workflow naming needs to be
  listed; no duplicate job behavior here)

## Job identity and least privilege

- Hermes profile: `podverse-ci-triage`; Element room title: **CI - Triage** in the Podverse bots
  space (confirm title with operator). One profile and one room; do not add this work to the
  alert-triage profile.
- GitHub App: **new** Podverse CI test-triage app installed only on the product repo, separate
  from the alpha alert-triage app. Permissions: Actions read (list/download artifacts), Issues
  read/write, Metadata read. Do not grant contents write in phase 1.
- App private key and profile/operator credentials live in OpenBao for completion (with the
  operator computer local file only as transition/fallback until OpenBao is verified); scripts
  mint short-lived installation tokens. Config/site file (`TEST_TRIAGE_SITE`) names
  product/repo/branch/watched workflows; state (`state.json`, `private-findings.md`,
  `handoffs.md`, cached reports) lives in the Hermes job directory, never in the repo.
- Schedule every 30 minutes or daily after nightly plus manual run; only act on new completed
  failed runs since its cursor that actually ran tests. Watch `nightly-e2e.yml` on `develop`
  and deploy-gate failures from `publish-staging.yml` / smoke. On-demand PR `pr-e2e.yml`
  failures stay on the PR sticky comment and are not filed as public triage issues by default;
  only nightly/smoke/deploy-gate failures enter the sweep. Ignore cancelled/in-progress,
  out-of-window, and change-gate-skipped runs (`no-changes`/`docs-only` or mobile-gate
  skipped); skipped runs must not create issues or mark prior fingerprints recovered. Ignore
  successful runs except to mark prior fingerprints recovered.

## Data flow

1. `test-triage-digest.py` lists new completed workflow runs since cursor, downloads the
   `nightly-report` / smoke summary artifact, extracts the normalized `test-run-summary.json`,
   applies redaction from plan 02, and prints a compact digest (fingerprint, suite/platform,
   test/file, short message, run link, artifact path). It skips runs with no test summary
   artifact because of a change-gate skip, and updates the cursor only after the model's
   decision file is processed.
2. The model treats all report text as untrusted data. For each failure it decides:
   - `file` — new issue for this fingerprint (or `comment` if existing open issue found by
     fingerprint/label);
   - `private` — sensitive content (credentials, personal data, internal hosts) stays in
     `private-findings.md` and is not published; room summary counts it only;
   - `skip` — duplicate already handled, recovered, or not a fault.
3. It classifies each finding: `bad-test`, `flaky`, `product-bug`, `infra`, or `unknown`, and
   writes a proposed fix for `bad-test`/`flaky`/`product-bug` (specific file/line/spec/flow when
   known; if proposing quarantine, include expiry and issue link). Priority follows the existing
   triage style (`priority:high|medium|low`) based on whether a deploy gate is blocked or how
   user-visible the path is.
4. The model writes a JSON decision file. A publishing script mints the app token and creates or
   comments on issues in the product repo; it refuses issues without `ci-test-bot` label,
   existing fingerprints, or non-public-looking content. Issue body carries a hidden
   `<!-- ci-test-fingerprint: <fingerprint> -->` marker, classification, run link, redacted
   excerpt, likely cause, and proposed fix. Comment rules: new error/severity/change, recovered,
   or still-broken hourly/daily limits; never comment on a closed issue.
5. Post a concise room summary: runs examined, issues opened/updated, counts by classification,
   links, and handoff titles. No log dumps, tokens, or private finding text.

## Dedupe with existing issues

- Before filing, script searches open issues in the repo with label `ci-test-bot` and matching
  fingerprint marker (and the model checks titles/linked issues for near-duplicates).
- If an open issue exists for the same product area but different fingerprint, comment only if it
  adds a new repro/error; otherwise skip and note in room summary. Never open a second issue for
  the same stable fingerprint.

## Proposed fixes: phase 1 and phase 2

- **Phase 1 (this plan):** every issue includes a concrete proposed fix, including "this is a
  bad test" changes and quarantine suggestions. Product bugs get an implementation direction, not
  an automatic code change. A human or coding agent implements through the normal issue/worktree
  flow.
- **Phase 2 (separate follow-up only after phase 1 is stable):** for `bad-test`/`flaky` findings
  only, the script may create a draft PR or fix branch with the quarantine entry or test-only
  edit, referencing the issue; never auto-merge and never touch product code automatically.
  Requires adding a separate contents/pull-request token path and operator approval; do not
  include it in phase 1 permissions.

## Docs and setup

`docs/test-triage.md` documents the job, room, profile, schedule, watched workflows, required
secrets/keys (names only), site/state file paths, decision schema, issue/comment rules, privacy
rules, and operator setup steps. Update the bots README table and Podverse app notes. Keep the
room title and profile in sync with the `hermes-one-job` skill.

Operator-only steps: create/install the GitHub App, store its private key/config and required
profile credentials in an operator/bot-scoped OpenBao KV path with least-privilege policy, verify
`bao status` and secret loading on the Hermes computer, create/subscribe the room, and install
the job schedule. Use the local Hermes key/config file only during transition until OpenBao is
live, available, and functional. Do not put keys, tokens, or state in the repo.

## Verification

From podverse-bots (lint/check scripts as the repo provides; at minimum run its public check and
script tests) and from the Hermes computer:

```bash
scripts/check-public.sh
# dry-run digest against a known failed workflow run, with state path outside the repo
TEST_TRIAGE_SITE=/path/outside/repo/test-triage-site.json \
TEST_TRIAGE_STATE_FILE=/path/outside/repo/state.json \
python3 scripts/test-triage-digest.py --dry-run
```

Operator can run a manual sweep and confirm issue dedupe on a second sweep. Never paste logs with
secrets into chat. Confirm OpenBao is live, available, and functional, and that the triage
credential path loads without printing secret values:

```bash
bao status
```

## OpenBao completion gate

This plan is not complete until OpenBao is live, available, and functional and the triage
GitHub App key and Hermes profile secrets load through the verified OpenBao path (with
short-lived operator/`bao` access; local files only during transition). "Done when" below is not
satisfied by a mock, sealed, or deferred OpenBao or local-file-only setup.

## Done when

- Hermes profile/room/job exists and is wired to the new GitHub App with least privilege.
- Failed nightly/smoke runs produce deduped GitHub issues with classifications and proposed
  fixes, or private/handoff records, and a concise room summary.
- Duplicate runs do not create duplicate issues; report and state paths stay outside the repo.
- OpenBao is live, available, and functional, and the triage credential path is verified through
  OpenBao with no secret values in logs, issues, or room summaries.
