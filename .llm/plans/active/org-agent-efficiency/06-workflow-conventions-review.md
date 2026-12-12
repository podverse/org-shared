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
