# 06: Workflow conventions review

## Goal

Critique every response and workflow ritual, one at a time, with the operator. For each one,
decide: keep as always-on, keep as a skill, replace with a script or hook, shrink, or drop.

## Why

Many rituals add output tokens on every turn. On Opus, output costs about five times input.
Some rituals are good practice; some were added once and never questioned. The operator asked
for a brutal, one-by-one review.

## Format for each item

Write a short block, then ask one question and wait:

- **What it is** and where it lives (files, bytes, always-on or not).
- **What it costs**: input bytes every turn, extra output per response, extra tool calls.
- **What it buys**: the failure it prevents, and how often that failure would happen without it.
- **Industry practice**: is this common, uncommon, or idiosyncratic? Say plainly.
- **Recommendation**: keep, move, script, shrink, or drop, with the reason.

Record each decision in a table at the bottom of this file, and in the changes log when it
lands.

## Items, in this order

1. **Agents do not run tests** (`end-with-targeted-make-report-verify`, AGENTS.md sections,
   abcplan and abcrenovate exceptions). Brutal note: most agent workflows let the agent run
   the narrow test for what it changed, because an unverified change costs a full extra round
   trip when the operator finds the failure. The real cost concern is long E2E suites, which
   can stay operator-run. Likely recommendation: agents run lint, type check, and the narrow
   unit test for touched code; E2E stays operator-run.
2. **Ending every implementation response with verification commands.** Useful when the
   operator runs tests. Shrinks if item 1 changes.
3. **Naming the VS Code terminal tab for every command** (`vscode-terminals-commands`, ~2.7 KB
   always-on). Idiosyncratic. Costs output on every command. Likely recommendation: a short
   skill, or drop.
4. **Fish-safe operator commands** (`fish-operator-commands`). Cheap and prevents real
   breakage. Likely keep, as one line in the core.
5. **Release-notes scratchpad on every shipped change** (`release-notes-scratchpad`, ~3.5 KB
   always-on). The idea is sound (changelog fragments are common practice, for example
   changesets or towncrier). The cost is the always-on rule. Likely recommendation: a script
   or hook that reminds when a branch touches shipped paths without a fragment, plus a short
   skill.
6. **Agent files a GitHub issue before product edits** (`plan-github-issue`). Uncommon to
   require for every change; common for features. Evaluate.
7. **Screenshot in chat after UI checks.** Cheap when it applies; path-scope it to UI work.
8. **Response length rule** ("answer as briefly as conveys the point"). Good practice. Keep,
   one line.
9. **Comments are future-forward.** Good intent; partly lintable (plan numbers, "used to").
   Likely a check plus one line.
10. **Plan prose vocabulary** (`llm-safe-plan-vocabulary`, always-on in both products). Only
    relevant when writing plans. Path-scope to `.llm/plans/**` or move into the planning
    skill.
11. **No third-party media-player style.** Product policy, rarely triggered. Path-scope or
    skill.
12. **Submodule SHA check before every task** (`org-shared-load`). Script or hook, not prose.
13. **`next` and `r` operator shorthands.** Tiny. Keep one line each, or drop if unused per
    transcript counts.
14. **Grok bot one-job rule** (always-on in every repo). Relevant only when setting up bots.
    Skill.
15. **Commands from monorepo root, copy button, fenced blocks.** Useful; shrink to two lines.
16. **Context-gathering ("What's the goal?") and scope-drift warnings** in `.cursorrules`.
    Evaluate against how the operator actually works.

Add any ritual found in the plan 01 inventory that is not listed.

## Steps

1. Read the plan 01 inventory and transcript counts for each item.
2. Go through the items one by one with the operator.
3. Write the decision table. No repo edits in this plan; plans 08 to 12 apply the decisions.

## Decision log

Before this plan is done, append every noteworthy decision to
`docs/llm/AGENT-EFFICIENCY-DECISIONS.md`. Include decisions the agent made without asking.
Each entry records the decision, the alternative, why, and who decided (operator or agent).
Leave earlier entries as they were written.

## Done when

Every item has a recorded decision.

## Decisions

| # | Item | Decision | Who |
| --- | --- | --- | --- |
| 1 | Agents do not run tests | Agents run lint, type-check, and the narrow unit test for the code they touched. API integration and E2E stay operator-run. The last abcplan prompt and every abcrenovate step keep lint, type-check, build, and the full unit gate. | operator |
| 2 | Verification commands at the end of a response | Shrink. The block lists only operator-run checks (API integration, web E2E, mobile Maestro). Omit checks the agent already ran. The command catalog stays in the skill, not the always-on rule. Plan-set intermediate prompts still omit the block. | operator |
| 3 | VS Code terminal tab names | One always-on line: name the tab, and do not put a leave-running server in the same block as a one-shot. The tab list leaves the always-on rule. The agent reads `org-shared/.vscode/terminals.json` when a reply contains an operator command. No second catalog. `vscode-terminals-mobile` stays glob-scoped. | operator |
| 4 | Fish-safe operator commands | One always-on line naming the four bans: no `<<` heredoc, no `VAR=value` prefix, no `[[ ]]`, no arrays. The fence stays `bash`. Drop the examples. | operator |
| 5 | Release-notes scratchpad | The always-on rule goes away. A check fails when the branch touches shipped paths and has no scratchpad fragment. A no-shipped-change fragment is a valid pass. A short skill holds the format and what counts as shipped. MetaBoost `release-notes-suggest` folds into that skill. | agent |
| 6 | GitHub issue before product edits | The policy stays: a Podverse behavior change has an issue before the first product edit, and the commit subject includes the number. One always-on line. The search-and-file procedure moves to a skill. | agent |
| 7 | Screenshot in chat | Path-scope to UI files. Not always-on. | agent |
| 8 | Response length | Keep one line in the core. | agent |
| 9 | Comments are future-forward | Keep the policy on the existing globs. Shrink the body to the principle and the short don't-list. A check flags history phrases and plan-number comments. | agent |
| 10 | Plan prose vocabulary | Drop `alwaysApply`. Glob `.llm/plans/**`. Plan 07 copies the word list into the planning skill. | agent |
| 11 | No third-party media-player style | Skill. The description is the ban. The body loads when writing playback UI or comments. | agent |
| 12 | Submodule SHA check | A script both harnesses run before other work. It fails when the checkout and the recorded commit disagree. One core line: stop if that script fails. The procedure prose goes away. | agent |
| 13 | `next` and `r` | One core line each. Keep both. Drop `operator-next.mdc` once the core line is in that repo. Plan 07 removes the duplicate from the abc vocabulary rule. | agent |
| 14 | Grok bot one-job | Skill. The description carries one bot per job, and scripts stay at the copied version. | agent |
| 15 | Commands from repo root, and make-only E2E | Short always-on: commands run from the repo root, no `cd` into a workspace, no `-w` on a root-only script, mobile is not an npm workspace, operator commands go in a fenced `bash` block, web E2E uses `make`. The script catalog and `e2e-run-with-make-only` move into skills. | agent |
| 16 | "What's the goal?" and scope warnings | Drop the required goal question. Keep one line: if the work is leaving the request, say so and wait. | agent |
| 17 | Nix shell | Keep `nix-terminal-wrapper` always-on at its current size. | agent |
| 18 | Secrets in pasted commands | Keep always-on. Shrink to the bans: no secret in a pasted command or in chat, use the repo secret script or the secret card. | agent |
| 19 | Plan-creation and plan-execution tracking | Not always-on. Globs stay until plan 07 folds them into the planning skill. | agent |
| 20 | Podverse rule index | Keep until plan 09. Delete it only when each listed rule's description already says when to open it. | agent |
