# `abcplan`

Run this skill only when the operator explicitly says `abcplan` or `/abcplan`. A request to
plan, to save plans, or to hand work to other chats in the same window does not invoke it.
Stop and leave the primary checkout as it is. The default is one Cursor window and the
linked worktree under `worktrees/` that holds the plan. See **abcmemory-vocabulary** § One
window.

When the operator says `abcresume`, read [reference-resume.md](reference-resume.md) and follow it.
Do not run the resume commands.

A plan that is too large for one pass is separate files under `.llm/plans/active/`. Wait for
the operator to start each file. After a numbered prompt, follow the plan-completion skill.

In new plan prose, COPY-PASTA lines, and headings, write **change**, **option**, or **trial**
instead of the noun that means a person seeking a job. Write **closed**, **dropped**, or
**stuck** instead of dead. Write **nested view** or **subview** instead of child. A code
change under measurement is a change. Leave real function, file, and error names alone.

## Checkout

There is no repo word. Use the linked worktree under `worktrees/` that owns the plan. Never
write plan files in the primary checkout; a plan-only branch uses `llm/<slug>` and opens a PR.

Every plan set's draft PR body and `00-SUMMARY.md` carry a `## Handoff` section with
**Done**, **Next agent work**, **Operator decisions**, **Operator actions**, and **Open
questions and blockers** (write `none` when empty). Keep it current after planning,
review, and operator answers so the next session and `abcagentmanager` can continue.

## metaboost

When the checkout is MetaBoost, follow this section.
`./scripts/abcplan/run.sh` is the entrypoint.

Do not file a GitHub issue. Do not run `gh issue create`. MetaBoost has no
**plan-github-issue** exception. Skip that step in § When the operator invokes it. Do not add
an Issue section or a Ticket reply section. Planning steps do not run `gh issue create`. Each
area prompt includes "Do not file a GitHub issue." The implementation run does not create an
issue before the product edit, and does not recommend a comment or a close.

The worktree is `../worktrees/metaboost_<branch_slug>` from the primary checkout. Block 2 is
`git submodule update --init --recursive`, then host `make local_env_setup`, then provisioning
container-owned Linux `node_modules` inside the worktree's `org-sandbox` container
(`make sandbox_deps` or `../org-shared/sandbox/bin/org-sandbox deps --repo metaboost --worktree .`).
Never install root workspace `node_modules` on the macOS host.

Parallel worktrees share the test infrastructure; see **git-worktree-sibling** § Across
parallel worktrees.

In an area plan, `## Tests` has no Maestro flow. `## Release scratchpad` is `none`.
User-visible notes are drafted at ship time (**release-notes-suggest**).

## podverse

When the checkout is Podverse, follow the rest of this skill, including the fresh worktree,
`./scripts/abcplan/run.sh`, and **plan-github-issue**.

**abcplan** turns a request into a plan set under `.llm/plans/active/<slug>/` and hands the
operator the commands that run it with plan-runner: one fresh agent per prompt, each on the model
the plan chose. It does not implement in the invoking chat.

The models are not fixed. Every prompt, planning or implementation, gets the least expensive
eligible model in the active harness and the lowest reasoning that can reliably do it, per
[reference-model-policy.md](/.agents/skills/plan-runner/reference-model-policy.md).
In Cursor that defaults to Cursor Grok 4.7; Gemini 4 Neon requires the operator's approval before
planning begins. In OpenCode it is DeepSeek V4.1 Flash 1214 only.

Both harnesses use the same entrypoint and flags. Pass `--harness cursor` for Cursor or
`--harness opencode` for OpenCode on the commands below. When unsure which harness the chat is in,
run `printf '%s\n' "${OPENCODE:-}"` in the shell: a nonempty value means OpenCode.

Both runs are serial by default. Prompts under one heading run one at a time in the launch
checkout. Pass `--worktrees` when each prompt in the heading has a `**Worktree:**` branch; the
wrapper adds `--worktrees` itself when the set's COPY-PASTA has Worktree lines. Do not pass
`--parallel`. A set is a few large prompts: each prompt is a fresh agent and pays the full
first-turn cost.

## When the operator invokes it

1. Pick a slug for the set: lowercase words joined by hyphens, naming the work, not the date.
1. Before planning in Cursor, if any step is extremely complex and you are not confident
   Cursor Grok 4.7 can handle it, ask the operator whether Gemini 4 Neon is allowed for this
   set. Ask before beginning the planning process. If the operator says yes, record the answer
   under **Operator answers** in `00-REQUEST.md` and pass `--allow-gemini` to `plan`; if the
   operator says no, use Cursor Grok 4.7 only. OpenCode has no Gemini option; it uses DeepSeek
   V4.1 Flash 1214 only.
1. Ask the questions only the operator can answer: product decisions, scope between surfaces,
   anything two readings of the request would build differently. Use the harness's question tool
   (`AskQuestion` in Cursor, `question` in OpenCode). Look at the
   code only as far as the questions need. Questions a planning agent can answer from the code
   are left to that agent.
1. A bug fix, feature, or other behavior change follows **plan-github-issue**. Search open
   issues before writing `00-REQUEST.md` or a small set. When the behavior to name is already
   clear and no open issue covers it, create the issue in this chat before the run commands.
   Do not wait for the operator to approve the plan. When the behavior is still open, the area
   step files the issue once it is clear.
1. Decide the size.
   - **Small**: the whole request fits one or two plans you can write from what is already in
     context. Write the set in the plan's linked worktree under `worktrees/` (never the
     primary checkout), open a PR, then give the run command.
   - **Large**: anything else, including any request with several surfaces or several unrelated
     asks. Write only `00-REQUEST.md` in the plan worktree, open a PR, and give the plan
     command for that worktree. The planning run does the research, so this chat keeps no more
     context than the questions needed.
1. Reply with the commands for the operator to run next, in the two-block worktree format of
   **git-worktree-sibling** § Plan sets in a worktree. Every set gets a linked worktree under
   `worktrees/` off `develop` before any plan file is written, so planners research the code
   the implementers will edit and the primary checkout stays clean. A plan-only worktree uses
   `llm/<slug>` and opens a draft PR that stays draft until the work is complete. Block 1
   (**Root** tab of this window) creates the worktree, allows its `.envrc`, and opens it in a
   new window. Block 2 (**Root** tab of the worktree's window)
   sets up the env and deps and runs the set. Never create or move plan files from the primary
   checkout. When the request holds asks that could ship separately and share no files,
   recommend separate slugs, one `00-REQUEST.md` and one worktree each, and give every block 1
   before any block 2.

Large request, last line of block 2:

```bash
./scripts/abcplan/run.sh plan <slug> --harness cursor
```

Use `--harness opencode` when the chat runs in OpenCode. Add `--allow-gemini` on a Cursor run
only when the operator approved Gemini 4 Neon for the set.

After the planning run finishes, the operator reads `00-SUMMARY.md` and `COPY-PASTA.md` in the
set, edits anything they disagree with, then runs, in the same worktree window:

```bash
./scripts/abcplan/run.sh run <slug> --harness cursor
```

Use `--harness opencode` for an OpenCode-authored set. A small request's block 2 ends with that
`run` line instead.

Tell the operator, briefly:

- In Cursor, first time on a computer: `npm --prefix ../../org-shared/agent-tools/plan-runner install`,
  then `node ../../org-shared/agent-tools/plan-runner/run-plan-set.mjs --login`. From a primary
  checkout use `../org-shared` instead. In OpenCode, ensure `opencode` is on PATH and the
  OpenCode Go provider is authenticated; no npm install or Cursor login is needed.
- When a step stops with a question, answer by continuing that same agent:
  `./scripts/abcplan/run.sh plan <slug> --harness cursor --resume 'Your answer.'` (or `run` for
  the implementation run; use `--harness opencode` for OpenCode). Running `abcresume` then gives
  the ready-made commands, each with its message also written out as readable prose
  (**abcresume** skill). Ask in a chat of the worktree's window, and run the resume there.
- Plan sets running in parallel worktrees collide on migration numbers and share the test
  infrastructure; see **git-worktree-sibling** § Across parallel worktrees.
- Each step's final message is saved in `.artifacts/plan-runner/<set>/`. The planning run's
  Close message lists the open questions and the run command. The implementation run's last
  message holds the cumulative verification.

### Operator notes for a `--worktrees` run

- Runner output is quieter. A step's full text is in `.artifacts/plan-runner/<set>/NN.log`.
- When a step in one worktree asks a question, the other worktrees in that heading still finish
  and are ticked. Nothing under the next heading starts.
- The question appears once every step in the group has finished.
- Each `--resume 'answer'` goes to the oldest waiting step. When two steps asked, the command
  prints the second question after the first step finishes; answer it with another `--resume`.
- `--clear` drops every waiting step at once. Use it only after finishing all of them by hand.

## Request file

`.llm/plans/active/<slug>/00-REQUEST.md` is the only input the planning run gets. Nothing from
the invoking chat reaches it otherwise.

- **Request**: the operator's words, verbatim, split into paragraphs. Do not summarize, reorder,
  or drop anything. Leave out only instructions about abcplan itself.
- **Operator answers**: each question you asked and the answer, in the operator's terms.
- **Harness**: `cursor` or `opencode`, matching `--harness` on the run command. In Cursor, also
  record whether the operator approved Gemini 4 Neon for this set.
- **Glossary**: speech-to-text spellings and what they mean (for example "AdByRSS" is Add by
  RSS).
- **Orientation**: files you already found that a planner should start from, with one line each.
  Only facts you checked.
- **Issue**: the open issue URL and number when **plan-github-issue** already found or created
  one. Area steps search again before writing plans.
- **Ticket reply**: only when **abcissue** wrote the file. An operator deliverable for the last
  implementation step, not a product change. Keep it as a ledger row the last plan covers.
  The draft is saved during implementation. Posting the comment and closing the issue wait
  until the change is merged into `develop`.

## Planning steps

The planning run is a separate set, `.llm/plans/active/abcplan-<slug>/` (gitignored, removed when
the implementation run starts). Its steps come from
[plan-COPY-PASTA.md](/.cursor/prompts/abcplan/plan-COPY-PASTA.md). Every step:

- Reads `00-REQUEST.md` in full, then `00-SUMMARY.md` once it exists.
- Greps the `## Notes for later prompts` section of every earlier final message in
  `.artifacts/plan-runner/abcplan-<slug>/`. It reads a full final message or another area's plan
  only for the steps its own prompt names as dependencies, or for a plan it edits.
- Changes no product, test, or guidance code and runs no tests. It writes only inside
  `.llm/plans/active/<slug>/` and the planning set's `COPY-PASTA.md`. It may run
  `gh issue create` when **plan-github-issue** says this behavior change has no open issue.
- Does not run Prettier, align tables, or rewrap lines in plan files. Nothing checks formatting
  under `.llm/plans/`; tables need valid pipes, not padding.
- Reports `RUNNER-STATUS: BLOCKED — <question>` only for a product decision the request and
  answers leave open. It finishes what does not depend on the answer first, and writes the full
  question, the options, and what each option changes in its final message.
- Follows **llm-safe-plan-vocabulary** in everything it writes.

### Split (step 01)

Write `00-SUMMARY.md` with a **requirement ledger**: one row per distinct ask in the request,
numbered R1, R2, …, quoting the request's own words. One sentence that asks for three things is
three rows. Asides count: "Do any of the list rows display the blue dot?" is a row whose answer
goes in a plan. Write each row as one list item, so Grep and a one-line edit find and change it:

```markdown
- **R12** (area C) "the request's words" — Plan: (pending)
```

Group rows into **areas**. An area is work one planning agent can research and specify without
running out of context: one screen family, one surface, or one shared component and its callers.
Keep a row whose fix lives in a shared component in that component's area, even when the request
mentions it under another screen.

For each area, record in `00-SUMMARY.md`: its rows, the code it starts from, the areas it depends
on, the files it shares with other areas, and its **plan number block** (area A owns `10–19`,
area B owns `20–29`, and so on), so area steps never collide on file names.

Group areas into **waves**. An area goes in a later wave only when its plan builds on another
area's plan: it edits the same file, or uses a route or component that area creates. Everything
else goes in wave 1. Replace the template's `## Area plans` heading with one heading per wave,
`## Area plans — wave 1`, `## Area plans — wave 2`, …, above `## Review`. Under each, insert one
step per area, numbered 02, 03, … in wave order. Each step uses the template's three-part shape:
an unticked checkbox line with a bold `NN — Plan <area>` title, a
`**Model:** … · **Reasoning:** …` line for the active harness, then a fenced prompt that says, in
order:

- "You are step NN of abcplan planning run <set>. This set targets <harness>. Follow
  .agents/skills/abcplan/SKILL.md § Planning steps and § Area plan, and the <harness> section of
  .agents/skills/plan-runner/reference-model-policy.md."
- "Your area is <area>. Your rows are R…, R…. Your plan number block is NN–NN."
- "You depend on steps NN, NN (plans NN–NN)." or "You depend on no other step."
- One sentence on where to start in the code.

Choose each step's model by how much design the **planning** needs, using
[reference-model-policy.md](/.agents/skills/plan-runner/reference-model-policy.md):
in Cursor use Cursor Grok 4.7 unless the operator approved Gemini 4 Neon for this set, then
Gemini 4 Neon only where the area leaves architecture or behavior open or spans surfaces;
in OpenCode use DeepSeek V4.1 Flash 1214 with `high` reasoning, or `max` only where the planning
is unusually risky or open. Do not tick any checkbox.

### Area plan

Research the code for your rows, then write numbered plans in your block, `NN-<short-name>.md`.

**One change per plan.** A plan holds one coherent change one agent can finish. Split it when it
holds changes that could ship separately, or when its `## Files` list spans unrelated areas. Never
trim a plan to hit a length. Past about 500 lines, check whether it is really two changes; that is
a check, not a stop.

Each plan opens with its `**Model:** … · **Reasoning:** …` line for the
**implementation**, then has these exact headings, which Assemble greps. Other sections are
free-form.

- `## Rows` — the ledger rows it covers, as `R12, R14`.
- `## Runs after` — plan numbers it must follow, or `none`.
- `## Files` — every file it creates or edits, one path per line.
- `## Tests` — unit, API integration, Playwright spec, or Maestro flow it adds or updates, per
  **feature-implementation-testing** and **mobile-test-economics**. No operator command block.
- `## Release scratchpad` — the entry to append to this branch's
  `release-notes/scratchpad/<type>-<slug>.md` when it changes a shipped surface, or `none`.

Record `## Issue` with the open issue URL and number, or `none` when **plan-github-issue**
does not apply. Search again before writing the plan. Create the issue when none is open and
the behavior is clear. Filing does not wait on plan approval.

The plan also:

- Names exact file paths and anchors (symbol, route, key prefix) for files listed in
  **large-file-reading**.
- Resolves every either/or when the implementation model is Cursor Grok 4.7 or DeepSeek V4.1
  Flash 1214, so the implementer transcribes decisions.
- States reuse: the shared component it extends or the parity source it copies (for Add by RSS
  versus database content, the non-Add-by-RSS screen is the source of truth unless the request
  says otherwise).

Choose the implementation model from
[reference-model-policy.md](/.agents/skills/plan-runner/reference-model-policy.md)
by what kind of change it is, not by how detailed the plan is. In Cursor, use Cursor Grok 4.7
unless the operator approved Gemini 4 Neon for this set; Gemini is still only for the complex
cases its table names. In OpenCode, use only DeepSeek V4.1 Flash 1214. Pick each prompt's
reasoning from the active harness's § Reasoning table, per prompt.

Answer question rows from the code ("does the row show the dot?") in the plan that owns them,
then plan the change the answer implies. Do not edit `00-SUMMARY.md`; steps in one wave run at
once, and Close fills the ledger from each plan's `## Rows`.

End your final message with:

- `## Plans` — the plans you wrote and the files they share with other areas.
- `## Decisions` — product choices the request did not settle. Each item gives the choice made,
  the main alternative, and the plan it is in. Leave out choices that only follow the parity
  source. Write `none` when there are none.
- `## Notes for later prompts` — what a later step must know, or `none`.
- Any row you could not plan, and why.

### Decision review (Review step)

The `## Review` step runs after the last wave and before `## Assemble`, so the operator corrects
planner choices once, before the set is assembled.

- Collect every `## Decisions` list from the area steps' final messages into a
  `## Decisions to review` section of `00-SUMMARY.md`, each item naming its step and plan.
- When every list is `none`, report DONE.
- Otherwise report `RUNNER-STATUS: BLOCKED — review planner decisions`, with the list in the
  final message.
- On resume, follow § Revising after operator review for the first planning pass.

### Assemble (Close)

Write `.llm/plans/active/<slug>/COPY-PASTA.md` and `00-EXECUTION-ORDER.md` from every plan in
the set, per **parallel-plan-execution** and
[reference-model-policy.md](/.agents/skills/plan-runner/reference-model-policy.md):

- Grep `## Rows`, `## Runs after`, and `## Files` from every plan. Open a full plan only to
  settle a file conflict, a missing row, or an ordering question.
- Fill each ledger row's Plan from the plans' `## Rows`. Every row maps to at least one plan, or
  to an open question in the final message. A row with neither means a plan is missing. Write it,
  or stop and report BLOCKED.
- Every plan holds one change (§ Area plan) and carries its model line. Split any that holds two.
- Order phases by `## Runs after`. Put prompts under one phase heading only when their `## Files`
  are disjoint, counting the shared files in **parallel-plan-execution** § Shared files. Under
  each phase with several prompts, name the files each prompt owns.
- A phase may run its prompts at once only when each has its own `**Worktree:** <branch>` branch
  and the changes can merge separately. Give each truly independent prompt its own branch (for
  example `feature/<slug>-<area>`) and add `**Git:** push` when that prompt commits and pushes
  its branch. If two prompts touch a shared file, depend on each other, or must merge together,
  leave them in the same worktree and run them serially; do not invent a separate worktree.
  When in doubt, keep one worktree. The wrapper adds `--worktrees` when the set has Worktree
  lines.
- In a phase with several prompts, each prompt puts its release-notes entry in its final message
  (**release-notes-scratchpad**); the set's last prompt runs alone and appends them into this
  branch's `release-notes/scratchpad/<type>-<slug>.md`, not into `scratchpad.md`.
- Each prompt fence starts with `Read and execute .llm/plans/active/<slug>/<NN-plan>.md`. Its
  model line copies the plan's.
- Include the plan-runner line under "How to use", naming `./scripts/abcplan/run.sh run <slug>`.
- The last prompt archives the set and carries the cumulative verification for the whole set
  (**response-ending-make-verify** § Plan sets). Before it archives, it runs the lint, type-check,
  build, and unit gate from the repo root and fixes until it passes:

  ```bash
  npm run lint:build:fix
  npm run lint
  npm run type-check
  npm run build
  npm run test:unit
  ```

  It also runs the narrow API integration and headless web/management-web Playwright E2E make
  targets inside `org-sandbox` for the areas the set touched whenever the container test stack
  supports them, without host Playwright or a Docker socket. Do not defer those checks to the
  operator by default. The cumulative verification it hands the operator then lists only genuinely
  operator-only or unsupported checks (for example mobile Maestro on host devices,
  BrowserStack/cloud, secrets/credentials, or an environment gap) and reports the exact missing
  capability when the sandbox or consumer container test stack lacks support as a setup gap.

- When the request has a Ticket reply section, that last prompt also writes `proposed-reply.md`
  in the set and repeats it in a fenced `text` block. It does not post the comment or close the
  issue yet. Posting and closing wait until the change is merged into `develop`. See
  **abcissue** and **plan-github-issue**.

The final message lists, in this order: the phases with their prompts and models, the open
questions, and the command `./scripts/abcplan/run.sh run <slug> --harness cursor` (use
`--harness opencode` for an OpenCode set).

### Revising after operator review

This applies to the Review step's resume and to any review after Close. The first review is of
the first planning pass, and so on.

- Record the answers in `00-REQUEST.md` under `### Review of the <nth> planning pass`, quoting
  the operator where a quote settles the choice.
- Add new ledger rows to `00-SUMMARY.md`, continuing the R numbers, each naming its area and
  planning step, plus a short pass note under `## Order`.
- In the planning run's `COPY-PASTA.md`, add `## <Nth> pass after the <nth> review` above
  `## Assemble`, with unticked steps in the usual step format, each naming its rows, its plan
  files, and its dependencies. Steps under one heading run at once, so steps that edit the same
  plan become one step or go under separate headings.
- After Close has run, untick it and add to its prompt that it rewrites both set files from
  scratch and that every listed review answer is settled.
- Deferred items get `.llm/plans/active/<topic>-deferred/00-SUMMARY.md`: the gap, why it waits,
  and the questions to settle first.
- Edit plans by hand only for small fixes. Send larger amendments through planning steps.

## Implementation run

`./scripts/abcplan/run.sh run <slug> --harness cursor` (or `--harness opencode`) runs the set's
`COPY-PASTA.md` with plan-runner, in parallel by phase when prompts have Worktree branches. Its
prompts are ordinary plan-set prompts: they follow the plans, run the narrow container checks for
the change they make (lint, type-check, builds/unit as needed, and supported API integration and
Playwright E2E for touched areas inside `org-sandbox`), and append release-note entries, except in
a phase with several prompts (§ Assemble).
The last prompt is the exception: it runs the cumulative lint, type-check, build, unit, and
supported container API integration/Playwright E2E gate (§ Assemble) and fixes until it passes
before it archives. The first action of a bug fix, feature, or other
behavior-change prompt is **plan-github-issue**: search again, and create the issue when the
plan has none, before product edits. Commit messages for that work include the issue number. Do
not post a comment or close the issue yet; posting and closing wait until the change is merged
into `develop`. The script refuses while the planning run still has unticked steps.
