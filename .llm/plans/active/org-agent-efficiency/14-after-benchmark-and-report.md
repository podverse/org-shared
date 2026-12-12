# 14: After benchmark and report

## Goal

Rerun the plan 02 benchmark on the new layout in Cursor and OpenCode, compare with the
baseline, and write an honest verdict.

## Steps

1. Confirm plans 04 to 13 are committed on each repo's `llm/org-agent-efficiency` branch and
   that checkout is current. The benchmark runs on those branches. Merging waits until the
   verdict is written. List anything missing and ask the operator whether to wait (one
   question).
2. Rerun the benchmark exactly as the baseline ran it: same tasks, Cursor Grok 4.7 high, same
   repetitions (`RESULTS.md` "Method" lists them). Cursor first, then OpenCode. Do not add Opus
   or heavy tasks unless the operator asks.
3. **Stop for the operator:** "Export the Cursor usage CSV covering <start> to <end> and save it
   as `org-shared/.artifacts/agent-efficiency/cursor-usage/after.csv`." Wait for the reply.
4. Join the CSV to the runs with the plan 02 script.
5. Ask the operator for a second CSV covering one to two weeks of normal work after they merge
   the pull requests, compared with a similar window before plan 04 (one question; the
   operator may defer this). Benchmarks show the mechanism; normal-work CSVs show the real bill.
6. Write "Benchmark after" and "Verdict" in `RESULTS.md`:
   - Always-on bytes before and after, per repo and multi-root.
   - Context probes: first-turn tokens per scope, before and after. This is the main token
     result.
   - Per task: tokens (input, cached, output), cost, wall time, tool calls, pass or fail, both
     harnesses.
   - Where savings came from: first turn, output, fewer turns, fewer skill reads.
   - Quality: pass-rate change, especially the policy trap and guidance recall tasks.
   - OpenCode versus Cursor on the same tasks.
   - What did not pay off. If the savings are not meaningful, say so plainly.
7. Move `RESULTS.md` to `org-shared/docs/llm/agent-efficiency-results.md` and move this plan set
   to `.llm/plans/completed/org-agent-efficiency/`. Leave
   `docs/llm/AGENT-EFFICIENCY-DECISIONS.md` where it is. That file is the input for a later
   review by other agents. Commit and push that on `llm/org-agent-efficiency`. Do not open
   another pull request. Do not merge.

## Decision log

Before this plan is done, append every noteworthy decision to
`docs/llm/AGENT-EFFICIENCY-DECISIONS.md`. Include decisions the agent made without asking.
Each entry records the decision, the alternative, why, and who decided (operator or agent).
Leave earlier entries as they were written.

## Done when

`RESULTS.md` has the full comparison and a plain verdict, saved in `docs/llm/`.
