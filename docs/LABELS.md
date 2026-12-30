# Org GitHub labels

`labels/labels.json` is the list. `labels/repos.json` says which profile each repo gets.
`labels/sync-labels.sh` creates and updates those labels. It prints labels that exist on GitHub
and are not in the repo's profiles, under "Not in the org list", and leaves them in place.

Colors are hex without a leading `#`. `major` uses the color and description on `podverse/podverse`
when this list was taken: `ededed`, and an empty description. Renovate adds that label through the
shared preset.

Every in-scope repo gets **core**. Podverse and MetaBoost also get **monorepo**.

The "Who applies it" column describes the monorepo workflows. A repo without that workflow applies
the label by hand. The issue template named Documentation applies `docs`, which is separate from
the `documentation` label.

## Core

| Name                             | Color  | Description                                                              | Who applies it                                           |
| -------------------------------- | ------ | ------------------------------------------------------------------------ | -------------------------------------------------------- |
| bug                              | 990000 | Something isn't working                                                  | Issue template (Bug Report); by hand                     |
| duplicate                        | 888888 | This issue or pull request already exists                                | By hand                                                  |
| enhancement                      | 00FF99 | New feature or request                                                   | Issue template (Feature Request); by hand                |
| invalid                          | 999999 | This issue is invalid                                                    | By hand                                                  |
| question                         | 9900FF | A question for the maintainers or community                              | Issue template (Question); by hand                       |
| wontfix                          | 999999 | This will not be worked on                                               | By hand                                                  |
| technical-improvement            | 0075ca | Code quality, refactoring, optimization, and architecture improvements   | Issue template (Technical Improvement); by hand          |
| accessibility                    | 0d9488 | Accessibility (a11y) improvements                                        | By hand                                                  |
| documentation                    | bfd4f2 | Documentation improvements or requests                                   | By hand                                                  |
| task                             | 7f8c8d | Task or chore                                                            | By hand                                                  |
| more info needed                 | fbcb04 | Needs more information from the author                                   | By hand                                                  |
| translations                     | d4c5f9 | Translations and localization                                            | By hand                                                  |
| blocked                          | 990099 | The work on this issue is blocked by another issue                       | By hand                                                  |
| published: awaiting verification | 2da44e | Published to production; awaiting operator verification                  | By hand                                                  |
| security                         | 550000 | Security vulnerabilities                                                 | Vulnerability scanner; Renovate on security fixes        |
| dependencies                     | 0366d6 | Dependency updates and security issues                                   | Vulnerability scanner; Renovate on every update          |
| docker                           | 384d54 | Docker image and container updates                                       | By hand                                                  |
| major                            | ededed |                                                                          | Renovate, through the shared preset                      |
| renovate:ready                   | 1f883d | Renovate assistant verified this PR is ready to merge as-is              | Renovate assistant / ABC agent manager                   |
| renovate:needs-attention         | d93f0b | Renovate assistant needs operator attention; do not merge until resolved | Renovate assistant / ABC agent manager                   |
| priority:critical                | e11d21 | Critical priority issues requiring immediate attention                   | Vulnerability scanner when severity is critical; by hand |
| priority:high                    | eb6420 | High priority issues                                                     | Vulnerability scanner when severity is high; by hand     |
| priority:medium                  | d4c5f9 | Medium priority issues                                                   | Vulnerability scanner when severity is moderate; by hand |
| priority:low                     | 1f8b84 | Low priority issues                                                      | Vulnerability scanner when severity is low; by hand      |

`renovate:ready` and `renovate:needs-attention` are mutually exclusive status labels on open
Renovate pull requests, applied by the Renovate assistant / ABC agent manager:
`renovate:ready` means verified safe to merge as-is; `renovate:needs-attention` means do not
merge until resolved; no status label means not yet swept or unknown. Their colon-namespaced
names follow the org bot label convention (`pr-bot`, `pr-bot:<role>` in `podverse/bots`). Where
a repository has `scripts/abcrenovate/run.sh`, the status update accompanies a PR comment with
the `<!-- abcrenovate head=<sha> -->` head marker.

## Monorepo

| Name        | Color  | Description                                                                                | Who applies it                                           |
| ----------- | ------ | ------------------------------------------------------------------------------------------ | -------------------------------------------------------- |
| apps        | 0e8a16 | Changes to apps/                                                                           | PR labeler for `apps/`                                   |
| packages    | 1d76db | Changes to packages/                                                                       | PR labeler for `packages/`                               |
| docs        | fef2c0 | Changes to docs/                                                                           | PR labeler for `docs/`; issue template (Documentation)   |
| infra       | d93f0b | Changes to infra/                                                                          | PR labeler for `infra/`; issue template (Infrastructure) |
| ci          | fbca04 | Changes to .github/                                                                        | PR labeler for `.github/`                                |
| llm         | 6e5499 | Changes to .cursor skills, rules, or .cursorrules—non-Cursor: re-run LLM alignment on pull | By hand                                                  |
| scripts     | 5319e7 | Changes to scripts/                                                                        | PR labeler for `scripts/`                                |
| tools       | e99695 | Changes to tools/                                                                          | PR labeler for `tools/`                                  |
| i18n        | c5def5 | Changes to internationalization files                                                      | PR labeler when the path contains `/i18n/`               |
| triage-bot  | 57534E | Opened or updated by the alert triage app.                                                 | By hand                                                  |
| ci-test-bot | 57534E | Opened or updated by the CI test triage app.                                               | CI test triage app; by hand                              |
| flaky-test  | B45309 | Known flaky test or quarantine/fix tracking.                                               | CI test triage app; by hand                              |
| env:alpha   | 818CF8 | Affects the alpha environment.                                                             | By hand                                                  |
| env:beta    | 4338CA | Affects the beta environment.                                                              | By hand                                                  |
| env:prod    | 1E1B4B | Affects the production environment.                                                        | By hand                                                  |

In Podverse and MetaBoost the labeler is `.github/workflows/pr-labeler.yml`, on
`pull_request_target` (`opened`, `synchronize`). `llm` is not applied by that workflow.

The vulnerability scanner (`.github/workflows/vulnerability-scanner.yml`) applies `security`,
`dependencies`, and one priority label from the advisory severity. Any other severity gets no
priority label.

## Add a label

Put it in exactly one profile in `labels/labels.json`, add a row to the matching table on this
page, then from this repo:

```bash
./labels/sync-labels.sh
./labels/sync-labels.sh --apply
```

The first command prints what would change. `--apply` writes it. Read "Not in the org list"
before you decide what to do with a label the script does not know.

## Add a repo

Add an object to `labels/repos.json` with `profiles` of `["core"]`, or `["core", "monorepo"]`
for a monorepo. Dry run one repo, then apply:

```bash
./labels/sync-labels.sh --repo owner/name
./labels/sync-labels.sh --apply --repo owner/name
```

## Authentication

Inside `org-sandbox`, the `gh` wrapper injects the per-operator GitHub App installation token, so
the script uses `gh` directly. On the host, if `gh auth status` fails, the script runs each selected
repo through `llm/scripts/github-app-command.py`, which reads the App credentials from OpenBao and
gives that repo's `gh` calls a short-lived installation token.

If the helper or its OpenBao credentials are unavailable, run the script inside `org-sandbox`, or
on the host log in with the daily workstation OpenBao user (`workstation-<handle>`) and set
`AGENT_GITHUB_APP_PATH` to the matching `secret/infra/github/agents/...` path. Do not use
`gh auth login`.
