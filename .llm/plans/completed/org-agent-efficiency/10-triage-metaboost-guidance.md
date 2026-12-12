# 10: Triage MetaBoost guidance

## Goal

Triage MetaBoost repo-only guidance with the plan 08 method: about 31 rules and 80 skills that
are not symlinks, plus `AGENTS.md` (33.5 KB, the largest single always-on file in the org),
`.cursorrules`, and `.cursor/prompts/`.

## MetaBoost-specific notes

- `AGENTS.md` is 33.5 KB and always-on. It holds a large "when to use which skill" table and
  test tier details. Brutal note: a table that routes to skills duplicates the skill
  descriptions and costs about 8k tokens per turn. The skill descriptions should do the
  routing; `AGENTS.md` should drop to the core budget from plan 03.
- Many small style skills (`avoid-line-height`, `avoid-wrapper-elements`,
  `catch-unused-error`, `avoid-unused-props-vars`, `focus-outline-visible`) are likely lint
  rules (plan 05), merges, or deletions.
- MetaBoost and Podverse have near-duplicate repo-only skills (`api`, `web`, `e2e-*`,
  `build-order`, `k8s`). Where the content is truly the same, move it to org-shared instead of
  keeping two copies. Where it differs, keep it repo-only and trim.
- `plan-execution-completion-tracking` and `plan-files-convention` follow plan 07's planning
  decisions.

## Method and git

Same batches as plan 09: one question per batch. Follow **Git for this set** in `00-INDEX.md`.
Commit and push MetaBoost `llm/org-agent-efficiency` into `develop`. Do not open another
pull request. Do not merge.

## Decision log

Before this plan is done, append every noteworthy decision to
`docs/llm/AGENT-EFFICIENCY-DECISIONS.md`. Include decisions the agent made without asking.
Each entry records the decision, the alternative, why, and who decided (operator or agent).
Leave earlier entries as they were written.

## Decisions

The operator said to approve each batch as written unless a row was ambiguous. No row was held
back. Applied on MetaBoost `llm/org-agent-efficiency`.

Always-on repo-only files (rules, root `AGENTS.md`, and `.cursorrules`) went from 63,085 bytes
to 22,194. Rules went from 11 files, 24,261 bytes, to 4 files, 1,616 bytes. `AGENTS.md` went
from 33,963 to 16,390. `.cursorrules` went from 4,861 to 4,188. Real skill descriptions went
from 80 skills, 12,924 characters, to 90 skills, 10,529 characters.

| Item | Action |
| --- | --- |
| `AGENTS.md` | Deleted the skill-routing table. Replaced the "do not run tests" subsection with the plan 06 line. The rest waits for plan 12. |
| `.cursorrules` | Replaced the "do not run tests" section with the plan 06 line. The rest waits for plan 12. |
| `release-notes-suggest`, `release-notes-scratchpad` | One `release-notes` skill. `scripts/publish/require-release-scratchpad-fragment.sh` runs on `/test`. Five unit tests passed. |
| `end-with-targeted-make-report-verify`, `response-ending-make-verify` | Shrunk the rule. The skill keeps the command catalog and the plan 06 line. |
| `org-shared-load`, `vscode-terminals-commands`, `commands-from-metaboost-root` | Shrunk to the plan 06 lines. The command catalog is a skill. |
| `api-no-pii-credentials-in-responses` | Globbed to `apps/api/**` and `apps/management-api/**`. |
| `plan-execution-completion-tracking` | Folded into `plan-files-convention`. The rule is deleted. |
| `llm-safe-plan-vocabulary` | Glob `.llm/plans/**`. |
| `abcmemory-vocabulary-metaboost` | Skill `metaboost-abc`. Repo word dropped on `abcplan` and `abctestall`. |
| `ui-response-screenshot` | Globbed to web, management-web, and `packages/ui` tsx and scss. |
| `operator-only-git-operations-metaboost` | Kept. |
| `reuse-beyond-components`, `even-content-spacing`, `screen-reader-accessibility`, `ui-copy-casing`, `i18n-user-facing-strings` | Skills. Body in `reference.md`. |
| `shared-ui-i18n`, `react-components-as-elements` | Skills. Body stays in `SKILL.md`. |
| `comments-future-forward` | Shrunk. Glob stays. No phrase check. |
| `i18n`, `e2e-page-tests`, `e2e-readability`, `git-worktree-sibling`, `api-testing`, `npm-audit` | Body in `reference.md`. |
| Long real skill descriptions | One sentence that still says when. Symlinked skills were not edited. |
| `parallel-plan-execution`, `plan-files-convention` | Same-tree parallel is an error. Each simultaneous agent has a worktree. |
| `global` | Description no longer says "when starting work". The stale test ban is gone. |
| `CURSOR-RULES.md` | Deleted. It had no frontmatter, so it never loaded. |
| Already-globbed rules, including `copy-pasta-recommend-model` | Kept. |
| E2E skills | Kept separate. None matched a Podverse skill exactly, so none moved to org-shared. |
| `.cursor/prompts/**` | Kept. |
| `apps/web/AGENTS.md`, `apps/management-web/AGENTS.md` | Kept. They are the Next.js generated blocks. |
| org-shared gitlink | Left at the plan 04 tip. Plan 08's shared shrink loads when the pointer moves. |

## Done when

Every MetaBoost item has an approved action, applied. `RESULTS.md` changes log updated.
