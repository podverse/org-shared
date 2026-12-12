# 03: Target architecture and harness probes

## Goal

Find out by experiment what Cursor and OpenCode actually load, then choose one portable layout
and an always-on budget per repo. Write the decision. Do not migrate yet (plan 12 migrates).

## Why

Docs and memory about harness behavior go stale. The layout must rest on what each harness
does today, tested with canary files.

## Already measured (plan 02)

On Dec 12 the benchmark sent the same no-tool prompt in org-shared, Podverse, MetaBoost, and
the multi-root workspace. OpenCode used 8,920 tokens in every one. Cursor used 29k, 56k, 54k,
and 84k. The identical OpenCode total means that run did not load each repo's rules or
`AGENTS.md`. Treat that as the thing to explain, not as the layout decision. Canary files still
decide which paths each harness reads.

Probe OpenCode with `opencode run --standalone`, the same command `agent-bench` uses. Plan 14
measures that command. If the OpenCode TUI loads more than `opencode run` does, record both.

## Probes

Create a scratch repo under `org-shared/.artifacts/agent-efficiency/probes/` (or a temp dir)
with canary strings in each candidate location, then ask each harness "which canary strings
are in your context?" and "list your skills". Test at least:

- Root `AGENTS.md`, nested `AGENTS.md` in a subdirectory (loaded always, or only when files
  there are touched?).
- `.cursor/rules/*.mdc` with `alwaysApply`, with `globs`, with description only.
- Skills in `.cursor/skills/`, `.agents/skills/`, and `.opencode/skills/`. Which does each
  harness discover? Does Cursor support explicit-only skills (a frontmatter flag that keeps the
  model from auto-loading it) and does OpenCode?
- Symlinked skill folders and symlinked `AGENTS.md`: followed or not, in each harness.
- OpenCode `opencode.json` `instructions` globs, commands (`.opencode/commands/`), and agents.
- Cursor slash commands for skills, and OpenCode slash commands: can one source file serve
  both, or does one need a thin wrapper?
- Multi-root: in a two-root Cursor workspace, are both roots' `AGENTS.md` and always-on rules
  loaded? (Expected yes; confirm.)
- Hooks: Cursor `hooks.json` events available for shell commands; OpenCode permission rules
  and plugins.

Record each result in a table in the decision doc. One row per location per harness.

## Decisions to make (one operator question each, after the probe results)

1. **Source of truth for shared guidance.** Options: keep the `org-shared` submodule with
   symlinks; generate files into each repo with a script and check them in; or a mix. Symlinks
   are cheap but must be followed by both harnesses.
2. **Always-on core.** Proposed: a root `AGENTS.md` per repo of 2 to 4 KB, written for both
   harnesses, holding only what is needed on nearly every task and cannot be enforced by a
   tool. Everything else is path-scoped, a skill, a script, or deleted. Set the byte budget per
   repo.
3. **Path-scoped guidance.** Nested `AGENTS.md` in app directories (`apps/web`,
   `apps/mobile`, `apps/api`) versus `.cursor/rules` globs. Prefer whichever both harnesses
   honor. Keep `.mdc` globs only for Cursor-only needs, and say what OpenCode loses there.
4. **Skills location and format.** One folder both harnesses discover, short `SKILL.md` with
   progressive disclosure (details in sibling reference files read on demand), descriptions
   that say when to use the skill.
5. **Commands.** How an explicit command (today the `abc*` family) is defined once and invoked
   in both harnesses.
6. **Multi-root workspace.** Keep all roots, but decide whether the small repos need any
   always-on files at all, and whether `.cursorignore` changes are worth it.
7. **`.cursorrules`.** It is a legacy Cursor file. Expected decision: fold it into `AGENTS.md`
   and delete it.

## Brutal notes to weigh

- `org-shared-load.mdc` (3.4 KB always-on in each product) asks the agent to compare submodule
  SHAs before every task. That is a script's job (a session-start hook, `git submodule status`
  in a pre-commit hook, or a check in the plan runner), not an always-on instruction.
- `rule-index.mdc` exists because many rules do not load when they should. A rule that lists
  other rules is a sign the routing is broken. The fix is better globs and skill descriptions,
  not an index.
- The multi-root workspace cannot dedupe identical rules across roots. Shrinking each root's
  core is the only real fix.

## Outputs

- `org-shared/docs/llm/AGENT-GUIDANCE-ARCHITECTURE.md` (or the path the operator picks): probe
  results, decisions, per-repo budgets, and what OpenCode loses, if anything.
- `docs/llm/AGENT-EFFICIENCY-DECISIONS.md`: every noteworthy decision from this plan, including
  decisions the agent made without asking. Later plans append to that same file. Do not rewrite
  an earlier entry. After plan 14, other agents review it.
- Probe script kept in `agent-tools/` so plan 14 can rerun it.
- A row in `RESULTS.md` changes log.

## Decision log

Before this plan is done, append every noteworthy decision to
`docs/llm/AGENT-EFFICIENCY-DECISIONS.md`. Include decisions the agent made without asking.
Each entry records the decision, the alternative, why, and who decided (operator or agent).
Leave earlier entries as they were written.

## Steps

1. Follow **Git for this set** in `00-INDEX.md`. Use `llm/org-agent-efficiency`. Do not open
   another branch.
2. Install OpenCode through the Nix flake if plan 02 did not.
3. Run the probes. Write the results table.
4. Ask the decision questions one at a time.
5. Write the decision doc. Commit and push `llm/org-agent-efficiency`. Do not open a second
   pull request. Do not merge.
