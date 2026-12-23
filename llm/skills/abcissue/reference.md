# `abcissue`

## Checkout

There is no repo word. The issue URL or path identifies the checkout. A GitHub URL's owner
and repository name are the identifier. If the path does not name one checkout, ask.

## metaboost

Read the issue. Do not post it, close it, or create a second issue.

Plan it with **abcplan**'s metaboost section. Planning also uses a sibling worktree on a
`llm/<slug>` branch and a draft PR; never write plans in the primary checkout.
Implementation uses a sibling worktree. A worktree uses `metaboost_<branch_slug>`,
`make local_env_setup`, and `npm run deps:init`. Podverse's worktree path and
`make local_env_worktree_setup` stay in the podverse section.

## podverse

Follow the rest of this skill. Create an issue only when **plan-github-issue** says so.

An issue paste becomes a plan and a short reply for the thread. This chat does not implement
the issue and does not post the reply.

## When it applies

- The operator says **abcissue** or runs `/abcissue`.
- They paste an issue URL or a path to an issue, and the message is to plan or fix it. A paste
  with no other instruction means this skill.
- A paste that only asks for an explanation, a status check, or a reply with no code stays that
  request.

Read the issue before asking or planning. For GitHub, `gh issue view <number> --comments`. For a
file path, read the file. For another tracker, fetch the page. Read the comments. They are who
the reply is for.

Write the planning set in a sibling worktree on a `llm/<slug>` branch from
`origin/develop`, commit it there, and open a draft PR. Planning-only work makes no product
edits. Do not use the primary checkout and do not add the plan to a worktree that belongs to
another issue or to an implementation branch.

## Ask first

Ask before writing plans when you are unsure how to build it, whether it should be built, or
about anything else the operator should weigh. Use `AskQuestion` for a choice. Ask an open doubt
in the message, in a sentence or two.

Lead with a recommendation when you have one, including "do not build this" and why. A decline
gets a drafted reply and no plan set until the operator says to build it.

Do not ask what the code already answers. When a question is open, stop the turn. Write the
plans after the answers, or in the same turn when nothing is open.

## Size

Same split as **abcplan**.

- **Small** — one or two plans you can write from the issue and a short look at the code. Write
  the set in the plan worktree and open a draft PR. The operator implements it later in a
  chat, in a sibling worktree per **git-worktree-sibling**. Do not give
  `./scripts/abcplan/run.sh`.
- **Large** — several surfaces, several unrelated asks, or a research pass. Write only
  `00-REQUEST.md` in the plan worktree and give the plan command for that worktree. Open a
  draft PR for the plan branch. Implementation runs in a sibling worktree per
  **git-worktree-sibling**.

Issues that could ship separately get separate slugs. Give the plan command for each slug. Do
not open a worktree per slug unless the operator asked for worktrees.

## Names

Plan folder: `.llm/plans/active/<number>-<short-slug>/`.

Plan-only work always uses a sibling worktree on an `llm/<slug>` branch per
**branch-naming**, followed by a draft PR. The issue number stays in the plan folder. The
branch slug leaves it out.

## Small set

- One numbered plan per change. One change per plan. Use the **abcplan** § Area plan headings
  (model line, `## Files`, `## Tests`, `## Issue` with this issue's URL) plus `## Ticket reply`
  as specified below.
- `COPY-PASTA.md`, one prompt per plan, for pasting into a chat in the plan's worktree. Each
  prompt starts with `Read and execute .llm/plans/active/<slug>/<plan>.md`, then: if a product
  choice is still open, stop and ask; draft the ticket reply; do not post it; do not recommend
  posting or closing until the change is merged into `develop`; do not run tests. The prompt
  ends with the operator verify commands (**response-ending-make-verify**). The plan's
  `## Tests` names the specs and has no command block.

Follow
[reference-model-policy.md](/.agents/skills/plan-runner/reference-model-policy.md),
**llm-safe-plan-vocabulary**, and **feature-implementation-testing**.

Tell the operator to paste the first prompt into a chat in the plan's worktree. One agent per
prompt. Paste the next after any prompt it shares files with has finished.

## Large set

`00-REQUEST.md` follows **abcplan** § Request file. Quote the issue and include its URL. Add a
**Ticket reply** section that says: this is an operator deliverable, not a product change; the
last implementation step writes `proposed-reply.md` in the set and repeats it in a fenced `text`
block; do not post it; do not recommend posting or closing until the change is merged into
`develop`; then recommend the comment and the close; a few sentences for the people in the
thread, with no file names or plan names.

Create the plan worktree as in § Worktree, commit `00-REQUEST.md` there, and open a draft PR.
Give this command for that worktree's window:

```bash
./scripts/abcplan/run.sh plan <number>-<slug>
```

After that planning run, the operator reviews the set. Implementation uses a separate
feature/fix sibling worktree per **git-worktree-sibling**, not the plan branch unless the
operator says to use it.

## Ticket reply

The last step of the work drafts the comment. Write `proposed-reply.md` in the set, and put the
same text in a fenced `text` block in the final message. Saving the draft is not a prompt to
post it.

Recommend that the operator post the comment and close the issue only after the change is
merged into `develop`. Until then, leave the recommendation unsaid. The operator edits the
comment if needed. Do not run `gh issue comment` or `gh issue close`.

- A few sentences. What the reporter or the thread can do now, or what we will not do.
- Name a pull request only when it helps them.
- No file lists, plan numbers, or refactors.

A decline, with no plan set, is the reply in the chat only.

## Worktree

Planning always uses a sibling worktree on an `llm/<slug>` branch from `origin/develop`.
Never create or edit plan files in the primary checkout. Commit the plan set there and open
a draft PR; a plan-only PR stays draft until the operator asks for implementation.

```bash
git fetch origin develop
git worktree add -b llm/<slug> ../podverse_llm_<slug_underscored> origin/develop
```

When the operator asks to implement, read **git-worktree-sibling** § Plan sets in a worktree
and give a separate feature/fix sibling worktree for the code. Lead with **Fresh worktree
required**. If a worktree or branch for this issue already exists (`git worktree list` and
`git branch -a`), say so and do not open a second one.

Block 2 of a **small** set stops after `make local_env_worktree_setup` and `npm run deps:init`.
Tell the operator to open a chat in that window and paste the first `COPY-PASTA.md` prompt. One
agent per prompt. Paste the next after any prompt it shares files with has finished.

Block 2 of a **large** set ends with the plan command above.

After that planning run, the operator reviews the set, then runs `run` the way **abcplan**
describes.

## Related

- **abcplan** — large issues, and the plan headings a small set still uses. Its worktree step
  applies to implementation as well as planning runs.
- **git-worktree-sibling** — sibling worktrees for plans and implementation; plan-only work
  opens a draft PR
- **github** — issue shape. The operator posts the reply and closes the issue after the change
  is on `develop`
- **github** — issue shape. The operator posts the reply and closes the issue after the change
  is on `develop`
- **plan-github-issue** — product work that did not start from a pasted issue. Commit
  messages include its number. The operator comments and closes after the change is on
  `develop`
