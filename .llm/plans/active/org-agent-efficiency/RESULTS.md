# Org agent efficiency: results

Running before-and-after record for the `org-agent-efficiency` plan set. Each plan that
measures something appends a dated section. Aggregates only. Raw Cursor CSV exports and
benchmark logs stay in gitignored `org-shared/.artifacts/agent-efficiency/`. No emails, account
ids, or other personal data here (**public-repo-no-secrets**).

## Method

Filled in by plan 02: the benchmark task list, models, reasoning levels, harnesses, how tokens
and time are captured, and how the Cursor CSV is matched to benchmark runs.

## Static baseline (Dec 11, 2026, measured by hand before plan 01)

| Scope | Always-on rules | Always-on bytes | Approx. tokens |
| --- | --- | --- | --- |
| org-shared alone | 19 | ~41 KB | ~10k |
| Podverse alone | 31 | ~78 KB | ~20k |
| MetaBoost alone | 30 | ~98 KB | ~25k |
| Multi-root workspace | all roots | ~220 KB | ~55k |

## Inventory baseline (plan 01)

Script: `node agent-tools/guidance-inventory/inventory.mjs` from an org-shared checkout.
Run on Dec 11, 2026 against the folders in `org.code-workspace` (primary checkouts beside
org-shared, not the `*_llm_org_agent_efficiency` worktrees). Podverse `develop` moved to
`f75a90263` on Dec 12 with product commits only. Those commits do not change this table.
Approximate tokens are bytes / 4, rounded. Raw CSV and Markdown stay in gitignored
`.artifacts/agent-efficiency/inventory/`.

Always-on means harness-loaded rules with `alwaysApply`, plus the repo-root `AGENTS.md` and
`.cursorrules`. The multi-root total counts a shared file once per root.

| Repo | Always-on files | Bytes | Tokens | Skill files | Rules that may never load |
| --- | ---: | ---: | ---: | ---: | ---: |
| org-shared | 20 | 40948 | 10237 | 30 | 2 |
| podverse | 33 | 78724 | 19681 | 106 | 7 |
| metaboost | 32 | 98496 | 24624 | 106 | 3 |
| podverse-ansible | 3 | 3904 | 976 | 0 | 0 |
| partytime | 4 | 4881 | 1220 | 0 | 0 |
| pv-nixos-flake | 3 | 10146 | 2537 | 0 | 0 |
| k.podcastdj.com | 3 | 2385 | 596 | 2 | 0 |
| metaboost-registry | 2 | 1186 | 297 | 0 | 0 |
| metaboost.cc | 2 | 1208 | 302 | 0 | 0 |
| renovate-config | 0 | 0 | 0 | 0 | 0 |
| Multi-root, once per root | 102 | 241878 | 60470 | 244 |  |
| Distinct texts | 58 | 177929 | 44482 | 151 |  |

The hand baseline above matches the three large roots: 19 / 31 / 30 always-on rules, and
40,948 + 78,724 + 98,496 = 218,168 bytes (~218 KB, ~55k tokens). The extra files in the
"always-on files" column are root `AGENTS.md` and `.cursorrules`. The other seven workspace
roots add the rest, up to 241,878 bytes.

Largest always-on costs in the multi-root window: root `AGENTS.md` (54,484 bytes across 6
roots, and the copies differ), `operator-only-git-operations` (21,041 across 3),
`abcmemory-vocabulary` (16,313 across 3), root `.cursorrules` (12,421 across 2), and
`public-repo-no-secrets` (9,808 across 9 roots, copies differ).

12 harness rules have neither globs nor a description, so they may never load. The shared ones
are `github-actions-yaml` and `no-runtime-change-schema-phase` (org-shared, Podverse, and
MetaBoost). Podverse also has `CURSOR-RULES.md`, `mobile-feature-requires-e2e`,
`mobile-list-virtualization`, `server-managed-copy`, and `typescript-express`. MetaBoost also
has `CURSOR-RULES.md`.

76 identical bodies, 75 of them the same relative path loaded through more than one root.
11 near-duplicate pairs (Jaccard ≥ 0.8). The closest are `abcdeployrun` and `abcdeploysteps`
(org-shared vs each product, about 0.93–0.94), `llm-safe-plan-vocabulary` (Podverse vs
MetaBoost, 0.94), and `public-repo-no-secrets` across the small repos (about 0.80–0.89).

Lint overlap is explicit config only. Preset spreads such as `eslint.configs.recommended` are
not expanded. Where guidance names the rule: `eqeqeq`, `consistent-type-imports`,
`no-explicit-any`, and `simple-import-sort/imports` are enforced. `css-var-fallback` (12 files),
`consistent-type-assertions` (9), and `import/no-default-export` (8) are lintable and not
enforced.

56 harness skill files have a description that does not say when to use the skill (4 org-shared,
29 Podverse, 23 MetaBoost). 1,206 cross-references. Staleness hints: 28 history phrases
("used to", "was removed", "no longer", "previously"), 4 dated notes, 86 missing-path rows.
Repeated missing paths include `release-notes/scratchpad.md` (the scratchpad is now a
directory), `.cursor/hooks.json`, and `.cursor/commands/`.

Local Cursor transcripts (4,330 files, 283,696 lines, 0 unparsed). Counts only. An invocation
is a user query whose text starts with the command.

| Command | Invocations | Later mentions |
| --- | ---: | ---: |
| abcwtpr | 94 | 17 |
| abcremember | 46 | 160 |
| abccommitmsg | 35 | 1 |
| abcreleasenotes | 31 | 2 |
| abcdeploysteps | 28 | 9 |
| abcplan | 25 | 526 |
| abcmcfix | 18 | 1 |
| abctestall | 16 | 116 |

`abcplan` is named inside queries far more often than it is the query. 16 skill names had no
`Read` in these transcripts, including `abccomplete`, `abcissuesclose`,
`abcpodversemetaboostalphadeploy`, `abcresetandpreparepodverse`, and `abcworktreesclean`, which
do show up as invocations. Most-read guidance files: `response-ending-make-verify` (443),
`plan-completion` (409), `podverse-github-workflows` (400), `mobile-e2e-screenshots` (297),
`mobile-reusable-components` (255).

## Benchmark baseline (plan 02)

_Pending._ Cursor CSV window: _pending_.

## Changes log

One line per merged change that should move the numbers: date, plan, repo, pull request link,
expected effect.

| Date | Plan | Repo | Pull request | Expected effect |
| --- | --- | --- | --- | --- |

## Benchmark after (plan 14)

_Pending._

## Verdict (plan 14)

_Pending._ States plainly whether the savings were meaningful, where they came from, and
what did not pay off.
