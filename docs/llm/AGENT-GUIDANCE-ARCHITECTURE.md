# Agent guidance architecture

Layout for Cursor and OpenCode. Plan 12 moves files to match this. The probe matrix is in
`.llm/plans/active/org-agent-efficiency/RESULTS.md`. The review log is
`docs/llm/AGENT-EFFICIENCY-DECISIONS.md`.

Measured December 12, 2026, with planted tokens in a temp git repo. Cursor was the SDK local
agent, Grok 4.7 high, project settings only. OpenCode was `opencode run` with Grok 4.7.
`opencode run` uses `PWD` when that variable is set.

## What the probes showed

| Location | Cursor | OpenCode |
| --- | --- | --- |
| Root `AGENTS.md` | Loaded with no read | Loaded with no read |
| Nested `AGENTS.md` | Loaded from the repo root with no read | Loaded when that directory is current, or after a file there is read |
| `.cursorrules` | Loaded with no read | Not loaded |
| `alwaysApply` `.mdc` | Loaded, including a nested rules file | Not loaded |
| Glob `.mdc` body | Loaded after a file under the glob is read | Not loaded |
| `.agents/skills` description | Loaded. Body stays out | Loaded. Body stays out |
| `.cursor/skills` | Description loaded | Not loaded |
| `.opencode/skills` | Not loaded | Description loaded |
| Symlink to a path that harness loads | Followed | Followed |
| `opencode.json` `instructions`, including a glob | Not loaded | Loaded at startup |
| Command directory file | Not listed | Not expanded by `opencode run` |
| Two workspace roots | Both roots' `AGENTS.md` and always-on rules load. Cursor cannot share one copy | A parent with no git repo loaded neither repo under it |

## One source

Shared bytes live once in `org-shared/llm/`. Each consumer commits a relative symlink, the
shape `link-into-consumer.sh` already writes. A worktree resolves that link only after
`git submodule update --init --recursive`, which is already the worktree setup. The link
points at that worktree's own submodule.

Do not keep a second full tree for OpenCode. Each harness is billed for the bytes it reads.
A copy of a large file still costs that size, and the two texts drift. Cursor also loads
every nested `AGENTS.md` from the repo root, so an OpenCode-only nested file would raise the
Cursor bill.

The guidance is one policy. Cursor, OpenCode, and any later harness are adapters for it.
A hook, a permission rule, and a skill apply the same decision. Do not write a harness-only
instruction that changes the outcome. When an adapter cannot express a decision, record the
gap and close it later. OpenCode permission patterns cannot see the current branch, so a bare
`git push` while the checkout is already on a protected branch is asked in Cursor and allowed
in OpenCode. The git hook still refuses that push. That is an adapter limit, not a second
policy.

| Role | File | Who loads it |
| --- | --- | --- |
| Always-on core | Root `AGENTS.md` | Both, every turn |
| On demand | `.agents/skills/<name>/SKILL.md` | Both load the description every turn. The body loads when the skill is read |
| Cursor path scope | `.cursor/rules/*.mdc` with a glob | Cursor, after a matching file is read. OpenCode does not see it |
| Explicit command | One skill in `.agents/skills`, description is one line | Both show the line. No `.cursor/commands` or `.opencode/commands` file |

A skill is not also linked into `.cursor/skills` or `.opencode/skills`.
`disable-model-invocation` stays off for commands, so the one-line trigger stays visible.

## Budgets

The root `AGENTS.md` is the always-on file both harnesses load. Cursor also loads every
`alwaysApply` rule and every nested `AGENTS.md` until those move. The budget is the cap
after that move.

| Repo | Root `AGENTS.md` |
| --- | --- |
| Podverse | 4 KB |
| MetaBoost | 4 KB |
| org-shared | 4 KB |
| Partytime | 2 KB |
| podverse-ansible, pv-nixos-flake, metaboost-registry, renovate-config, k.podcastdj.com, metaboost.cc | None |

Today those three large repos are about 41 KB, 78 KB, and 98 KB of always-on text. The 21
`abc*` descriptions are about 5 KB and become one line each, about 1.7 KB, outside the root
file. Skill bodies are about 219 KB and stay out until read.

The root file holds only rules where a miss is expensive and a tool cannot enforce them.
Git and publish checks move to Cursor hooks, OpenCode permission rules, and the git
pre-push hook in plan 04. Style rules a linter already enforces do not stay in the file.

## `.cursorrules`

Delete it. Cursor loads it every turn. OpenCode does not. Podverse's file is 6.8 KB and
MetaBoost's is 5.5 KB, mostly pointers at rules and skills that load separately, plus style
a linter can enforce. The few unique lines (runtime version, tier direction, commands that
are wrong in a dangerous way) move into the root `AGENTS.md` if they fit the budget.
Otherwise they become a skill.

## What OpenCode does not see

- Glob `.mdc` bodies. Shared on-demand text is a skill, so OpenCode still has it when the
  description says to read it. A glob may add a short pointer for Cursor. It is not a second
  copy of the body.
- `.cursorrules`, until its unique lines are in `AGENTS.md`.
- Cursor `hooks.json`. OpenCode uses permission rules for the same risky commands. Plan 04
  sets those to ask. Claude Code hooks are out of scope.
- Anything under `.cursor/skills` or `.cursor/commands`. The shared copies are not placed
  there.

An OpenCode `instructions` glob loads at startup. It counts against the budget. It is not a
path scope.

## Multi-root workspace

Keep every root. Cursor loads each root's always-on files and cannot dedupe them. The six
small repos add no always-on file, so they add no copy. No `.cursorignore` change.

## Hooks

Cursor: `beforeShellExecution` asks before a protected-branch push, a force push, a
merge, a publish, or a tag. The script is `llm/hooks/shell_approval.py`. Each repo's
`.cursor/hooks.json` points at it. The probe saw `sessionStart`, `beforeSubmitPrompt`, and
`beforeShellExecution` fire. OpenCode: the same commands are `permissions` rules set to
`ask` in that repo's `opencode.json`. Patterns cannot see the current branch, so a bare
`git push` while already on a protected branch stays with the git hook. The probe saw a
later deny block a shell after an earlier allow. The git pre-push hook stays, because it
runs when no agent is involved. The shared ref check is `llm/hooks/pre-push-protected.sh`.

## Commands and planning

Explicit commands keep the `abc` prefix. Each one is a skill. The name is the token the
operator types, and it is a string that does not appear in ordinary prompts.

The repo word stays on `abcdeploysteps`, `abcdeployrun`, and `abcreleasenotes`. The two
deploy commands also require the environment word. `abcplan` and `abctestall` use the
checkout that has the work, and ask when more than one fits. `abcworktreesclean` still
requires the GitHub org or username. The keep, merge, and delete list is in
`.llm/plans/active/org-agent-efficiency/07-commands-and-planning-workflow.md`. Plans 08 to
10 apply it.

Day to day is Cursor plan mode, then `abcwtpr`. Large work is plan-runner: one fresh local
Cursor agent per prompt, in order, with resume on a blocked prompt. `--worktrees` is the
only parallel mode. `--parallel` exits with an error, because two agents do not share one
checkout. There is no OpenCode runner. OpenCode can run one prompt and can launch a
subagent. It does not run an ordered plan file, checkbox state, or resume of a blocked
agent.

A prompt with no model line runs as Cursor Grok 4.7 at medium reasoning. Authors still
write the line: low for a mechanical edit, high for judgment, Opus 5.5 only when that
prompt needs it. Fast stays off.
