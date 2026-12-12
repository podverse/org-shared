# 08: Triage shared guidance (org-shared `llm/`)

## Goal

Apply the decisions from plans 03 to 07 to every shared rule, skill, and prompt under
`org-shared/llm/`, and triage what is left. Shared guidance goes first because Podverse and
MetaBoost load it through symlinks.

## Method

1. Rerun the plan 01 inventory. Generate one triage table per kind (rules, skills, prompts)
   with a proposed action per row:
   - **delete**: stale, one-off history, duplicated, enforced by a tool, or never loaded.
   - **lint/script**: already handled by plan 05, or a new script fits.
   - **path-scope**: needed only for certain files.
   - **skill**: needed only for certain tasks; give the skill a description that says when.
   - **merge**: overlaps another item; name the target.
   - **core**: belongs in the always-on core. This should be rare.
   - **keep as is**.
2. Each row has one line of reason. The agent decides from the inventory data and a skim of
   the file, not a deep rewrite.
3. Present the table in batches of about 15 rows, one question per batch. The operator
   approves, edits, or rejects rows.
4. Apply approved actions. Rewrite surviving skills to the format from plan 03: short
   `SKILL.md`, details in reference files, a description that names the situations to use it.
5. Update `link-into-consumer.sh` and its test if the shared file list changes.

## Brutal notes to weigh

- Rules that describe one past incident in detail ("a merge into partytime `develop`
  publishes...") are history, not guidance. Keep the instruction, drop the story.
- Guidance repeated in a rule, a skill, and `AGENTS.md` keeps one home.
- Rules that apply to one repo should not live in the shared tree.

## Git

Follow **Git for this set** in `00-INDEX.md`. Commit and push org-shared
`llm/org-agent-efficiency`. Do not open another pull request. Do not merge. A product gitlink
update, when a later plan needs these commits, goes on that product's
`llm/org-agent-efficiency` branch. Do not open a pointer-only pull request.

## Decision log

Before this plan is done, append every noteworthy decision to
`docs/llm/AGENT-EFFICIENCY-DECISIONS.md`. Include decisions the agent made without asking.
Each entry records the decision, the alternative, why, and who decided (operator or agent).
Leave earlier entries as they were written.

## Decisions

Rules batch 1, approved as written by the operator.

| Item | Action | Reason |
| --- | --- | --- |
| `abcmemory-vocabulary` | merge | Command catalog belongs in each skill (plan 07). Keep one-window, repo-word, and `next` / `r` as core lines. |
| `architecture-tier-dependencies` | skill | One sentence plus a link. Only matters when adding a package dependency or a cross-tier import. |
| `e2e-run-with-make-only` | skill | Plan 06: one core line says web E2E uses make. This file is the target catalog. |
| `fish-operator-commands` | core | Plan 06: one line, four bans, drop the examples. |
| `grok-bot-one-job` | skill | Plan 06. Description already states the policy. |
| `llm-cursor-source` | lint/script | Plan 06: submodule disagreement is a script. One core line remains. |
| `nix-terminal-wrapper` | core | Plan 06: keep at this size. |
| `org-naming` | skill | Naming is a task. Description already says when. |
| `plan-creation` | merge | Plan 07 folds this into the planning skill (`abcplan`). |
| `public-repo-no-secrets` | core | Shrink the lists. Keep the ban. |
| `secrets-not-in-shell-history` | core | Plan 06: shrink to the bans. |
| `github-actions-yaml` | skill | No frontmatter, so it never loads. Quote style is Prettier. Keep heredoc practice for workflow edits. |
| `no-runtime-change-schema-phase` | delete | No frontmatter. The Podverse `trust-foundation-schema-only` skill already has this. |
| `semicolons-required` | delete | Prettier `semi: true` already fails the build. |

Rules batch 2, applied as the agent recommended. The operator said to do that.

| Item | Action | Reason |
| --- | --- | --- |
| `markdown-formatting` | merge into `documentation-conventions` | Prettier formats markdown. One section for the plan-file exemption. |
| `env-file-formatting` | merge into the existing skill | The skill already stated the quote rules. The rule is deleted. |
| `prefer-shared-ui-web-management` | merge into `ui-component-promotion` | Same promotion policy. |
| `app-local-ui-wrappers` | merge into `ui-component-promotion` | The twice-in-one-app wrapper case. |
| `startup-validation-env-order` | delete | The product skill already has the procedure. |
| `build-order-doc-sync` | delete | The product `build-order` skill already has the ban. |
| `e2e-suite-title` | delete | Both products' `e2e-readability` skills already say this. |
| `avoid-type-assertions` | skill | The glob matched every TypeScript file. |
| `infra-k8s` | skill | Numeric fields, SOPS, overlay tags. The Prettier restatement is gone. |
| `config-type-safety` | skill | No env defaults in config. Lint is not on in both products yet. |
| `test-timeout-budget` | skill | 10 second default. Judgment. |
| `openapi-sync` | skill | A route change updates the spec in the same change. |
| `monorepo-root-scripts` | skill | Shared root script names. |
| `dependency-updates` | keep as is | Rare files. The preset already blocks unstable Node. |
| `app-internal-import-aliases` | keep as is | Three Node apps. A bad alias fails the TypeScript build. |

Rules batch 3, applied as the agent recommended. The operator said to do that.

| Item | Action |
| --- | --- |
| `branch-naming`, `ci-test-command`, `operator-only-git-operations`, `org-packages-release`, `standalone-package-release`, `worktree-remove-script` | keep as is |
| `import-specifiers-tiered` | keep as is |
| `documentation-updates` | delete |
| `env-expiration-naming` | delete |

The last skills batch is applied. The operator said yes. Every remaining shared skill stays. `prefer-named-exports` and `ui-component-promotion` descriptions are one sentence.

Rules batch 1 and the command-skill batch are applied. The operator approved batch 1, then said to apply the command list.

Command skills: deleted `abcrenovate` and `abcagentoptimize`. Merged `abctestdeferred` into `abctestall`, `abcmemory` into `abcremember`, and `abcresume` into `abcplan`. `abcplan` and `abctestall` no longer require a repo word. Long command skills point at `reference.md`. `parallel-plan-execution` is not in this tree. Plans 09 and 10 still have to stop it from running two agents in one checkout.

Rules batch 1: vocabulary, fish, secrets, and public-repo rules are short and still always-on. `nix-terminal-wrapper` is unchanged. `llm-cursor-source` is the submodule check. `e2e-run-with-make-only` is one always-on line plus a skill. `architecture-tier-dependencies`, `grok-bot-one-job`, `org-naming`, and `github-actions-yaml` are skills. `plan-creation` is in `abcplan`. Deleted `no-runtime-change-schema-phase` and `semicolons-required`.

## Done when

- Every shared item has an approved action, applied.
- Changes log in `RESULTS.md` has before and after shared bytes, and always-on bytes for each
  product.
