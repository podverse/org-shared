# 07: Commands and planning workflow

## Goal

Decide what the `abc*` command family and the planning workflow should look like, so they are
cheap, portable to OpenCode, and close to common practice, while keeping what works for the
operator.

## What the operator said works

- Day to day: Cursor plan mode, dictate the change, then `abcwtpr` to implement it in a
  worktree and open a pull request. This covers most work.
- Large work: a CLI command (`abcplan` with the plan runner) that runs agents in parallel to
  finish fast.
- The `abc` prefix exists so that a command is never confused with ordinary words that overlap
  skill names.
- Planning stays in the current Cursor window. The operator switches Agent chats there. Do not
  treat "plan this" as `abcplan`, and do not open a worktree or another window unless the
  operator explicitly says abcplan. `abcwtpr` still uses a worktree, and only when named.

## Assessment to present (brutal)

- **Explicit commands are good practice.** A slash command that loads one skill is the standard
  way to give an unambiguous signal. The `abc` prefix is a reasonable namespace.
- **The always-on vocabulary rule is not.** `abcmemory-vocabulary` (4.4 KB, plus product
  variants) restates every command's permissions on every turn, in every root. Each command's
  rules belong in its own skill, and the skills should be explicit-only so they do not crowd
  automatic skill selection.
- **The "repo word" requirement** (`abcplan podverse`) costs a round trip when forgotten. Most
  commands can infer the repo from the working directory or the open files. Keep it only where
  a wrong guess is dangerous (deploys).
- **Plan sets with many small prompts are expensive.** Each prompt is a fresh agent that pays
  the full first-turn cost and rereads context. Parallel prompts save wall time but not tokens.
  Fewer, larger prompts are cheaper; parallel only pays when the work really is independent
  and large.
- **Model routing.** Mechanical steps (renames, lockfile updates, applying an approved table)
  can use a cheaper, faster model. Judgment steps keep Opus or Grok at high reasoning. The
  plan runner already reads a model per prompt; the default should be cheap, with expensive
  models chosen on purpose.
- **Alternatives to compare** (state facts only after checking current docs): Cursor plan mode
  and background or cloud agents, Cursor best-of-n subagents, OpenCode subagents and commands,
  and the existing plan runner. The question is whether the plan runner is still needed for
  large work, or whether a thinner wrapper over a harness feature does the same job.

## Inputs

- Plan 01 transcript counts: how often each `abc*` command was used.
- Plan 03 decisions on commands and skills format.
- Plan 06 decisions on rituals.

## Operator questions (one at a time)

1. For each `abc*` command with low or zero use: keep, merge, or delete? (One batch question.)
2. Keep the `abc` prefix, or rename to a shorter or more standard namespace?
3. Repo word: keep for deploy commands only?
4. Large-work runner: keep the plan runner with simplifications, or replace with a harness
   feature? Present the comparison first.
5. Default model per step kind for the runner.

## Outputs

- A short decision section appended to the architecture doc from plan 03.
- A list of skill edits and deletions for plans 08 to 10 to apply.
- Plan runner changes, if any, commit on org-shared `llm/org-agent-efficiency` (issue #40),
  including a portable OpenCode path if decided. Do not open a second pull request.

## Decision log

Before this plan is done, append every noteworthy decision to
`docs/llm/AGENT-EFFICIENCY-DECISIONS.md`. Include decisions the agent made without asking.
Each entry records the decision, the alternative, why, and who decided (operator or agent).
Leave earlier entries as they were written.

## Decisions

Plans 08 to 10 apply this list. Plan 07 does not edit the skill files.

| Skill | Action | Word the operator can still type |
| --- | --- | --- |
| `abcrenovate` | Delete the skill. Leave product `scripts/abcrenovate/` in place. | none |
| `abcagentoptimize` | Delete the skill. | none |
| `abctestdeferred` | Merge into `abctestall`. | `abctestdeferred` |
| `abcmemory` | Merge into `abcremember`. | `abcmemory` |
| `abcresume` | Merge into `abcplan`. Drops if the runner is dropped. | `abcresume` |
| `abcworktreesclean`, `abconeatatime`, `abcissuesclose`, `abcissue`, `abcdeployrun`, `abcpodversemetaboostalphadeploy`, `abcresetandpreparepodverse` | Keep | the same word |
| Commands with 10 or more starts (`abcwtpr`, `abcremember`, `abccommitmsg`, `abcreleasenotes`, `abcdeploysteps`, `abcplan`, `abcmcfix`, `abctestall`, `abccomplete`) | Keep | the same word |

The prefix stays `abc`.

Repo word:

| Command | Repo word |
| --- | --- |
| `abcdeploysteps`, `abcdeployrun` | Required, plus the environment word. Do not guess either. |
| `abcreleasenotes` | Required. |
| `abcplan`, `abctestall` (including `abctestdeferred`) | Dropped. Use the checkout that has the work. Ask when more than one fits. |
| `abcpodversemetaboostalphadeploy` | None. Both products, alpha only. |
| `abcworktreesclean` | Not a repo word. The GitHub org or username stays required. |

Large work stays on plan-runner. Day to day stays Cursor plan mode, then `abcwtpr`.
`--worktrees` is the only parallel mode. `--parallel` exits with an error. No OpenCode
runner. A missing model line is Cursor Grok 4.7 at medium reasoning. Authors write low for
a mechanical edit, high for judgment, and Opus 5.5 only when that prompt needs it.

Plans 08 to 10 also apply these, on top of the table above:

- Drop the repo word from `abcplan` and `abctestall` (including the merged `abctestdeferred`).
- Copy the plan-vocabulary word list into the planning skill. Remove `next` and `r` from the
  abc vocabulary rule once the core lines exist. Fold plan-creation and plan-execution
  tracking into the planning skill.
- Stop `parallel-plan-execution` from telling a set to run two agents in one checkout.

## Done when

The command list, prefix, repo-word rule, runner design, and model defaults are decided and
written down.
