# 09: Triage Podverse guidance

## Goal

Triage Podverse repo-only guidance with the same method as plan 08: about 106 rules
(~400 KB) and 80 skills that are not symlinks, plus `AGENTS.md`, `.cursorrules`,
`docs/development/AGENTS-REFERENCE.md`, and `.cursor/prompts/`.

## Method

Same as plan 08: inventory, proposed action per row, batches of about 15, one question per
batch, apply. Group batches by area so each batch is coherent: mobile, web, API and
management, workers, infra and k8s, release and deploy, testing and E2E, planning and process.

## Podverse-specific notes

- Mobile guidance is large. Most of it should be path-scoped to `apps/mobile/**` (nested
  `AGENTS.md` or globs per plan 03), not always-on or catalog-wide.
- `rule-index.mdc` should not survive. Once routing works, it has no job.
- Legacy and v4 migration guidance (`legacy-app-reference`, `v4-backend-reference`, finished
  overnight-pass prompts) is likely history now. Ask before deleting anything tied to
  migration work that is still open.
- The E2E skill family (`e2e-*`, about ten skills) likely merges into two or three.
- `.cursorrules` and `AGENTS.md` overlap. Their content folds into the new core per plan 12.

## Git

Follow **Git for this set** in `00-INDEX.md`. Commit and push Podverse
`llm/org-agent-efficiency` into `develop`. Lint config from this set stays on that branch.
Do not open another pull request. Do not merge.

## Decision log

Before this plan is done, append every noteworthy decision to
`docs/llm/AGENT-EFFICIENCY-DECISIONS.md`. Include decisions the agent made without asking.
Each entry records the decision, the alternative, why, and who decided (operator or agent).
Leave earlier entries as they were written.

## Decisions

Batch 1, approved as written by the operator. Applied on Podverse `llm/org-agent-efficiency`.

| Item | Action |
| --- | --- |
| `commands-from-monorepo-root` | shrink. Catalog is a Podverse skill. |
| `end-with-targeted-make-report-verify` | shrink. Catalog stays in `response-ending-make-verify`. |
| `release-notes-scratchpad`, `release-notes-suggest` | One `release-notes` skill, plus `scripts/publish/require-release-scratchpad-fragment.sh` on `/test`. |
| `org-shared-load` | shrink to the check command. |
| `plan-github-issue` | shrink. Procedure is a skill. |
| `vscode-terminals-commands` | shrink to one line. |
| `llm-safe-plan-vocabulary` | glob `.llm/plans/**`. |
| `no-third-party-media-player-style` | skill. |
| `ui-response-screenshot` | path-scope to UI files. |
| `rule-index` | delete. Person credits are `podcast-person-credits`. The v4 rehearsal stop was already in `v4-backend-reference`; the prompt pointer was added there. |
| `abcmemory-vocabulary-podverse` | skill `podverse-legacy-and-livestreams`. The abcrenovate paragraph is gone. |
| `public-repo-no-secrets-podverse`, `operator-only-git-operations-podverse` | keep as is. |
| `AGENTS.md`, `.cursorrules` | left for plan 12. |

Repo-only always-on rules went from 12 files, 29,789 bytes, to 6 files, 2,689 bytes. Six new skill descriptions add 831 characters on every turn.

Batch 2, approved as written by the operator. Applied on Podverse `llm/org-agent-efficiency`.

| Item | Action |
| --- | --- |
| `apps/mobile/AGENTS.md` | merge the allowlist and the native-rebuild rule into `mobile-react-native`, then delete. |
| `apps/mcp/AGENTS.md` | merge the route, port, and tool-name facts into `mcp-app-boundaries`, then delete. |
| `apps/web/AGENTS.md` | delete the Podverse skill pointers. Keep the Next.js generated blocks. |
| `apps/management-web/AGENTS.md` | same as web. |

Cursor still loads the two web files. They are 1,055 and 1,066 bytes. The deleted mobile and MCP files were 9,674 and 5,206 bytes.

Batch 3, approved as written by the operator. Applied on Podverse `llm/org-agent-efficiency`.

| Item | Action |
| --- | --- |
| `mobile-anonymous-vs-account-features`, `mobile-player-fixed-region`, `mobile-react-native`, `mobile-sync-orchestration`, `mobile-row-render-cost`, `mobile-offline-mode`, `mobile-store-builds-on-demand`, `mobile-overlays-in-tree`, `mobile-perf-measured-claims`, `mobile-carplay-android-auto`, `mobile-progress-ux-and-notification-channels`, `mobile-ios-simulator` | keep as glob. |
| `mobile-screen-layout` | skill. The 37,994-byte body is `reference.md`. |
| `mobile-list-virtualization` | path-scope. Globs `apps/mobile/src/**/*.tsx`. |
| `mobile-feature-requires-e2e` | skill. |

Two new skill descriptions add 296 characters on every turn. The 39,000-byte screen-layout rule no longer loads with those screen files.

Batch 4, approved as written by the operator. Applied on Podverse `llm/org-agent-efficiency`. No file in this batch was edited.

| Item | Action |
| --- | --- |
| `mobile-account-scoped-data`, `mobile-auth-refresh-terminates`, `mobile-chapter-artwork`, `mobile-deep-links-and-prod-cutover`, `mobile-fdroid-drift`, `mobile-image-loading`, `mobile-modal-presentation-lifecycle`, `mobile-navigate-known-state`, `mobile-next-store-identity`, `mobile-pending-content-spinner`, `mobile-queue-row-gesture-contract`, `mobile-section-chrome-cache`, `mobile-settings-option-density`, `mobile-surface-async-errors`, `mobile-swipe-down-dismiss`, `mobile-tab-layout`, `mobile-tab-stack-isolation` | keep as glob. |

Batch 5, approved as written by the operator. Applied on Podverse `llm/org-agent-efficiency`.

| Item | Action |
| --- | --- |
| `mobile-playback`, `mobile-master-plan-phasing`, `mobile-reusable-components`, `mobile-expo-monorepo`, `mobile-e2e-screenshots` | skill body moves to `reference.md`. Description shortened to one sentence. |
| `mobile-theme-parity`, `mobile-legacy-screenshot-planning`, `mobile-data-layer` | description shortened to one sentence. Body stays. |
| `mobile-fdroid-flavors`, `mobile-test-economics`, `mobile-image-loading`, `mobile-abcmemory-checklist`, `mobile-worktree-scope`, `mobile-maestro-timeouts`, `mobile-feature-requires-e2e`, `mobile-screen-layout` | keep as is. |

The eight shortened descriptions go from 2,052 characters to 963.

Batches 6 through 8 were applied by the agent after the operator said to approve a batch unless the choice is ambiguous.

| Item | Action |
| --- | --- |
| `reuse-beyond-components`, `even-content-spacing`, `screen-reader-accessibility`, `filter-sort-persistence`, `ui-copy-casing`, `i18n-user-facing-strings`, `form-eyebrow-placeholder`, `shared-ui-i18n` | skill. Body in `reference.md`. |
| Narrow web and management-web globs, and the other already-scoped rules | keep. |
| `comments-future-forward` | shrink. Examples removed. Glob stays. No phrase check. |
| `domain-terms`, `server-managed-copy`, `react-components-as-elements` | skill. |
| `typescript-express` | path-scope to the API apps. |
| Long real skill descriptions | one sentence. Symlinked command skills were not edited. |
| `parallel-plan-execution` | same-tree parallel is an error. Each simultaneous agent has a worktree. |
| `k8s` | body in `reference.md`. |
| E2E skills | keep separate. |
| `.cursor/prompts/**`, including the migration prompts | keep. |
| `AGENTS.md`, `.cursorrules` | plan 12. |
| `docs/development/AGENTS-REFERENCE.md` | keep. |

## Done when

Every Podverse item has an approved action, applied. `RESULTS.md` changes log updated.
