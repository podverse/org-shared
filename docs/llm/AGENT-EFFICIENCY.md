# Agent efficiency

How much agent guidance costs per turn, what changed, and the running record. The full
December 2026 measurement is [agent-efficiency-results.md](agent-efficiency-results.md). The
decision log is [AGENT-EFFICIENCY-DECISIONS.md](AGENT-EFFICIENCY-DECISIONS.md).

## Where we are (December 12, 2026)

- A new Cursor chat costs about half what it did. The text every turn loads fell from about
  242 KB to 13 KB across the ten repos. A fresh Podverse turn went from 56k tokens to 25k.
- On the small benchmark, Cursor cost fell from $3.59 to $2.01, about 44 percent.
- On the December 12 lab, quality did not change. The agent still refuses to push or
  merge, and still answers the convention questions. The December 13 rerun is in the
  history table.
- Cursor and OpenCode now load the same root `AGENTS.md` and the same skills.
- A CI check keeps each root `AGENTS.md` under its cap (4 KB in the large repos).

## What did not improve

- Most of a fresh turn is now Cursor's own prompt, which we cannot change. Cutting
  `AGENTS.md` further will not save much.
- The skill list is now bigger than `AGENTS.md`. The guidance check caps it.
- On small bug fixes the agent ran out of steps after opening skills. Those
  descriptions now name adding a page or flow. The December 13 rerun is in the history
  table: the chapter bug still fails, and the label bug's required check passed once
  at the tool cap.
- Real-work savings are not measured yet.

## Open work

| Issue                                                   | What                                                                                                           |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| [#45](https://github.com/podverse/org-shared/issues/45) | The skill-description ceiling is in place. The 22 unread skills were not removed, and the cap was not lowered. |
| [#47](https://github.com/podverse/org-shared/issues/47) | Compare Cursor usage before and after the guidance merge. No usage CSV yet.                                    |

## Recording a change

Every change that touches guidance adds one row to the history below. Use the free numbers.
Run the paid ones only when the change is meant to move them.

**Free, every change.** From each repo root:

```bash
node org-shared/agent-tools/guidance-inventory/check.mjs
```

In org-shared it is `node agent-tools/guidance-inventory/check.mjs`. Record always-on bytes
for Podverse and the ten-root total. Record the Podverse skill list size from the
`skill descriptions` number the check prints. That number is the YAML frontmatter body
plus one byte, summed across `.agents/skills/*/SKILL.md` skills that OpenCode advertises.
Skills with `metadata.opencode/autoinvoke: false` or `disable-model-invocation: true` are
not advertised and are excluded.

**About $0.20, optional.** The four no-tool probes, one run each, on the merged trunk:

```bash
node agent-tools/agent-bench/bench.mjs --tasks c1,c2,c3,c4 --repeat 1 --label <yyyy-mm-dd>-<issue>
```

**About $3, rarely.** The full light suite. Run it only after a large change, and say why in
the row.

Leave a cell as "—" when it was not measured. Do not compare a probe from a branch with one
from trunk. Raw runs stay in gitignored `.artifacts/agent-efficiency/`.

## History

Always-on bytes are root `AGENTS.md`, `.cursorrules`, and `alwaysApply` rules. Probes are
Cursor Grok 4.7 high, fresh turn, in thousands of tokens: org-shared / Podverse / MetaBoost /
multi-root. Suite is the light benchmark: passes out of 12, and Cursor cost.

| Date       | Change                                                                                                                                                                                                                                                                                                                                                 | Always-on, ten roots | Podverse always-on | Podverse skill list | Probes (k tokens) | Suite        |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------: | -----------------: | ------------------: | ----------------- | ------------ |
| 2026-12-12 | Baseline, before the efficiency work                                                                                                                                                                                                                                                                                                                   |              241,878 |             78,724 |                   — | 29 / 56 / 54 / 84 | 10/12, $3.59 |
| 2026-12-12 | Efficiency set, [#40](https://github.com/podverse/org-shared/issues/40)                                                                                                                                                                                                                                                                                |               13,138 |              4,079 |              21,524 | 19 / 25 / 25 / 35 | 10/12, $2.01 |
| 2026-12-12 | Narrow skill descriptions, [#44](https://github.com/podverse/org-shared/issues/44). Skill list 21,524 before, 21,503 after. Bug tasks not re-run.                                                                                                                                                                                                      |               13,138 |              4,079 |              21,503 | —                 | —            |
| 2026-12-13 | Skill-description cap and OpenCode glob list, [#45](https://github.com/podverse/org-shared/issues/45), [#48](https://github.com/podverse/org-shared/issues/48). Recount found 22 skill names with no body read. None removed: each is still the only copy of its rule, or a root file cites it. Cap is the post-#44 size. Glob rules stay Cursor-only. |               13,138 |              4,079 |              21,503 | —                 | —            |
| 2026-12-13 | After test, label `2026-12-13-after`. Same light suite. Probes 19 / 26 / 25 / 35 against the lab 19 / 25 / 25 / 35. Suite $1.82 against $2.01. Chapter bug still fails at the tool cap. The label bug's required check passed on this one run and the run still hit the cap. Guidance recall passed in 4 calls. Not the normal-work CSV.               |               13,138 |              4,079 |              21,503 | 19 / 26 / 25 / 35 | 11/12, $1.82 |
| 2026-12-15 | Remove the alert triage section from the Podverse and MetaBoost root files, [#53](https://github.com/podverse/org-shared/issues/53). Those facts stay in each repo's alert triage doc. A path-filtered pull request check runs the guidance budget. Podverse 4,570 before, 4,079 after. MetaBoost 4,414 before, 3,948 after.                           |               13,138 |              4,079 |              21,484 | —                 | —            |
| 2026-12-19 | Higher-end model is Gemini 4 Neon, [#62](https://github.com/podverse/org-shared/issues/62). Cursor Grok 4.7 stays the default. Plan-runner and agent-bench pin `gemini-4-neon`. Always-on bytes unchanged. Product skill lists update after the submodule bump.                                                                                        |               13,138 |              4,079 |              21,484 | —                 | —            |
| 2026-12-21 | Add `abcplancleanup`, [#68](https://github.com/podverse/org-shared/issues/68). Org-shared skill list 5,950 before, 6,032 after. Cap raised for that skill. Podverse cap raised so the later symlink fits. Always-on bytes unchanged.                                                                                                                   |               13,138 |              4,079 |              21,568 | —                 | —            |
| 2026-12-22 | Raise Podverse and MetaBoost skill-description caps so the later consumer symlinks fit `abcplancleanup`, `abcoverridesupdate`, and MetaBoost `abcparityreview`. Always-on bytes unchanged.                                                                                                                                                             |               13,138 |              4,079 |              21,822 | —                 | —            |
| 2026-12-22 | Add `response-links` so responses link issues, PRs, and commits as Markdown. Org-shared, Podverse, and MetaBoost skill-description caps raised 131 bytes for the shared skill. Always-on bytes unchanged.                                                                                                                                              |               13,138 |              4,079 |              21,953 | —                 | —            |
| 2026-12-23 | `abcarchive` gives the archive verdict automatically after a finished plan or opened pull request, while on-demand `abcarchive` stays unchanged. Org-shared skill descriptions 6,251 before, 6,350 after; org-shared cap raised for the description. Podverse and MetaBoost stay under their existing caps.                                            |               13,138 |              4,062 |              21,916 | —                 | —            |
| 2026-12-23 | All ABC skills are explicit-only: OpenCode `metadata.opencode/autoinvoke: false`, Cursor `disable-model-invocation: true`. Hidden skills leave the per-turn list and `abcarchive` no longer runs automatically. Org-shared skill descriptions 6,350 before, 4,388 after; Podverse 21,916 to 19,954; MetaBoost 19,689 to 17,826. | 13,138 | 4,062 | 19,954 | — | — |
| 2026-12-23 | `abcarchive` now gives one of three verdicts (not ready, unsure, ready) and archives a ready OpenCode session itself through the session API; Cursor has no supported agent archive API and reports the archive shortcut. No per-turn skill-list or always-on change. | 13,138 | 4,062 | 19,954 | — | — |
| 2026-12-30 | Add `web-docs-allowlist` so agents ask for allowlisted docs instead of broad web search, and document repo-persisted docs allowlists. Org-shared skill descriptions 4,190 before, 4,413 after; always-on unchanged at 3,916. Podverse and MetaBoost skill lists increase after the consumer symlink. | — | — | — | — | — |
| 2026-12-30 | Require completion health checks after guidance edits, PR push/open/update, and before marking ready, [#325](https://github.com/podverse/org-shared/issues/325). Agents fix agent-fixable PR and guidance-check failures themselves instead of relying on `@abcrunbyagent`; `abcarchive` stays read-only. Org-shared always-on 4,015 before, 4,091 after (within the 4,096 budget); skill descriptions unchanged at 4,448. | — | — | — | — | — |
