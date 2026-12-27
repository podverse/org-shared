# Org-Wide Passive PR-Bot Governance Plan

## Goal

Update organization-wide LLM/agent guidance so passive PR-authoring maintenance bots are first-class, safely bounded, and automatically accounted for whenever new nextgen repositories are created.

## Scope

1. Update `llm/skills/hermes-one-job/SKILL.md`:
   - Document Element space routing: MetaBoost repos route to **MetaBoost bots**; Podverse and all other org-wide repos route to **Podverse bots** (no separate Org bots space).
   - Distinguish read-only triage/observer bots from scoped PR-authoring bots (isolated scratch worktrees, deterministic check gates, never mutating read-only triage checkouts).
2. Add `llm/skills/org-pr-bots/SKILL.md`:
   - Standardize the shared contract for all 7 passive maintenance bots (`code-cleaner`, `security-scanner`, `guidance-auditor`, `docs-sync`, `ci-optimizer`, `dep-hygiene`, `test-gaps`).
   - Model standard: DeepSeek V4.1 Flash 1214 (`opencode-go/deepseek-v4.1-flash`).
   - Confidence routing: ready-for-review PRs only (never bot draft PRs); uncertain findings open a GitHub issue with options and open questions; sensitive security findings on public repos escalate privately via `private-findings.md` + Element.
   - Throttling: max 3 open PRs per bot per repo.
   - Forward-thinking new-repo onboarding checklist so newly created nextgen repos are enrolled in the bot inventory, GitHub App installations, and `docs/BRANCH-PROTECTION.md`.
3. Update `llm/skills/org-ci-and-secrets-standard/SKILL.md`:
   - Add passive PR-bot enrollment to the standard checklist when adding a new nextgen repo.

## Consumer rollout (after this PR is finalized and merged)

1. Merge the finalized guidance changes in `podverse/org-shared` (removing `.llm/plans/` per `plan-completion` before marking ready).
2. Update the `org-shared` submodule pointer and run `./org-shared/llm/link-into-consumer.sh` in each wired consumer repo (`podverse/podverse`, `podverse/metaboost`, and any other consumer linking `org-shared/llm/`).
3. Update `podverse/bots` `AGENTS.md` and `README.md` as part of the `pr-bot-harness` implementation PR so `podverse/bots` documents both read-only and scoped PR-authoring bot classes.

## Related planning draft PRs in `podverse/bots`

- `llm/pr-bot-harness` — shared execution, verification, redaction, and GitHub App publish layer
- `llm/bot-code-cleaner` — operator readability, DRY, and tidy code practices
- `llm/bot-security-scanner` — vulnerabilities, privacy/safety regressions, private escalation
- `llm/bot-guidance-auditor` — LLM/guidance trimming, contradiction resolution, sync drift
- `llm/bot-docs-sync` — OpenAPI, `.env`/K8s defaults, and documentation contract sync
- `llm/bot-ci-optimizer` — GitHub Actions, Docker, and test efficiency
- `llm/bot-dep-hygiene` — unused deps, tier boundaries, and `org-shared` submodule lag
- `llm/bot-test-gaps` — test-only PRs for untested critical logic and authz edge cases
