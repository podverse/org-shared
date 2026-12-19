# plan-runner

Runs a plan set's `COPY-PASTA.md` with the [Cursor SDK](https://cursor.com/docs/sdk/typescript):
one fresh Cursor agent per prompt, each on the model and reasoning level written above its fence.
It stops at the first blocker, and nothing after that prompt starts until you clear it.

It works in any repo that keeps plan sets in `.llm/plans/active/<set>/` with a `COPY-PASTA.md`
(podverse, metaboost). It lives in the sibling org-shared checkout, at
`agent-tools/plan-runner/`. Run it from the root of the repo that owns the set. The commands
below assume that layout and paste into fish.

## 1. Install (once per computer)

From podverse or metaboost, so the repo's Nix shell provides Node (22.13 or later):

```bash
npm --prefix ../org-shared/agent-tools/plan-runner install
```

## 2. Log in (once every 90 days)

Opens the browser and saves a key to `~/.cursor/sdk/auth.json`. Nothing goes into any repo.

```bash
node ../org-shared/agent-tools/plan-runner/run-plan-set.mjs --login
```

## 3. Check the models before spending anything

Lists every model id your account can use and its parameters:

```bash
node ../org-shared/agent-tools/plan-runner/run-plan-set.mjs --models
```

Shows each prompt in a set and the model it will use. It starts no agents.

```bash
node ../org-shared/agent-tools/plan-runner/run-plan-set.mjs add-by-rss-cross-device --dry-run
```

`[x]` is ticked. `[~]` means the plan file is already in `completed/`; the runner ticks it and
skips it. `[ ]` will run. A note in brackets means the reasoning level could not be set.

The runner matches the COPY-PASTA model name ("Gemini 4 Neon", "Cursor Grok 4.7") against your model
catalog. When it picks the wrong id, pin it in `models.json` in this directory and commit it,
so every computer uses the same picks. Keys are the model name or `"<model> · <reasoning>"`; copy ids and
values from `--models`.

The committed `models.json` pins both eligible models. Cursor Grok 4.7 has one entry per
reasoning level (low, medium, high, extra high), each with `fast=false`, so the COPY-PASTA line
picks the level and Fast stays off. Gemini 4 Neon pins only the id, so its reasoning still comes from
the COPY-PASTA line. That model has no Fast parameter.

**Fast is always off.** A model's default variant can have Fast on, so the runner sends
`fast=false` for every model that offers it. A pin with `params` replaces that selection
entirely, so every pin with `params` must list `fast=false` itself. Check with `--dry-run`:
every Grok step's model should read `fast=false`. Gemini 4 Neon steps show `reasoning_effort`
and no Fast field. The shape of an entry:

```json
{
  "Gemini 4 Neon": { "id": "REPLACE_WITH_ID_FROM_MODELS" },
  "Gemini 4 Neon · high": {
    "id": "REPLACE_WITH_ID_FROM_MODELS",
    "params": [{ "id": "REPLACE_WITH_PARAM_ID", "value": "high" }]
  }
}
```

## 4. Run a set

```bash
node ../org-shared/agent-tools/plan-runner/run-plan-set.mjs add-by-rss-cross-device
```

What happens:

- Prompts run in COPY-PASTA order, one at a time, each in a new local agent with the repo's rules,
  skills, and `AGENTS.md` loaded. A prompt with no model line uses Cursor Grok 4.7 at medium
  reasoning. Write **low** for a mechanical edit, **high** for judgment, and Gemini 4 Neon only
  when that prompt needs it.
- Each agent ends with `RUNNER-STATUS: DONE` or `RUNNER-STATUS: BLOCKED — reason`. On DONE the
  runner ticks the checkbox and starts the next prompt.
- Every final message is saved to `.artifacts/plan-runner/<set>/<NN>.md` in that repo, with a log
  next to it. A later prompt told to "read 03's final message" reads it there.
- When the last prompt archives the set, the runner stops and prints where its final message is.
  That message holds the cumulative verification to run.

`--worktrees` runs one heading across one worktree per `**Worktree:**` branch. Prompts
that share a branch run in file order in that worktree. Different branches run at the same time.
A blocked lane does not cancel the other lanes in the heading. The next heading does not start
while any lane is blocked.

The worktree directory is a sibling of the launch repo: `<repoBasename>_<branch>` with `/` and
`-` turned into `_`. From MetaBoost, `chore/refresh-nix-flake` is
`../metaboost_chore_refresh_nix_flake`. The runner uses a local branch when it exists, otherwise
checks out `origin/<branch>` with tracking when that remote ref exists, otherwise creates the
branch from `develop`. An existing clean worktree is fast-forwarded; a dirty one stops the run.
A moved submodule pointer does not count as dirty.
Then it runs `git submodule update --init --recursive`. `**Setup:**` commands run once in that
directory before its first agent. `**Git:** push` on a prompt lets that agent commit and push
its worktree branch without force, and use a small set of `gh pr` read and comment commands on
the named pull request, plus `gh run view` for its checks. `**Runner:** pause` under a heading stops the run before that heading
starts.

```bash
node ../org-shared/agent-tools/plan-runner/run-plan-set.mjs metaboost-refresh --worktrees
```

Checkbox ticks stay in the launch checkout. Each prompt's final message is written in its
worktree at `.artifacts/plan-runner/<set>/<NN>.md`. `state.json` stays in the launch checkout,
so resume from that checkout.

`--stop-after 05` stops after that prompt, for example to read the result before going on.

## 5. When a prompt is blocked

The runner prints the reason, saves the agent id in `.artifacts/plan-runner/<set>/state.json`,
and exits. Running it again without a flag only reprints the block; nothing new starts.

Fix the cause, then continue **that same agent** with a note about what you changed. It keeps its
whole conversation, and the set continues after it finishes:

```bash
node ../org-shared/agent-tools/plan-runner/run-plan-set.mjs add-by-rss-cross-device --resume 'Metro is switched to E2E. Continue.'
```

If you finished that prompt yourself in a normal chat, tick its box in `COPY-PASTA.md` and run:

```bash
node ../org-shared/agent-tools/plan-runner/run-plan-set.mjs add-by-rss-cross-device --clear
```

Ctrl-C cancels the running agent and records it as blocked ("interrupted"), so `--resume` picks
it up.

## Things to know

- **Do not run a set while a prompt from it is open in a chat.** The runner would start that
  prompt again. Wait until its plan file is in `completed/`.
- **Agents run without approval prompts.** Headless SDK agents run shell commands and edits
  without asking. The runner tells them never to commit, push, or publish, and the repos' rules
  say the same, but nothing technically blocks it. Check `git status` before you commit.
- **Prompts that need a person** (Metro switch, device tap) should say "stop the turn" in the
  fence. The agent reports BLOCKED, you do the step, and `--resume` continues it.
- **Runs do not open chat tabs.** Read progress in the terminal and in `.artifacts/plan-runner/`.
- **Usage is billed like normal agent use**, on the account you logged in with.
- **Blocked state is per computer.** It lives in the repo's gitignored `.artifacts/`, and agent
  conversations live in the SDK's local store, so resume a blocked prompt on the same machine.

## Files

| Path                                             | What it is                                     |
| ------------------------------------------------ | ---------------------------------------------- |
| `run-plan-set.mjs`                               | The runner                                     |
| `models.json`                                    | Optional model pins, committed when you add it |
| `<repo>/.artifacts/plan-runner/<set>/NN.md`      | Each prompt's final message                    |
| `<repo>/.artifacts/plan-runner/<set>/NN.log`     | Streamed text and tool calls                   |
| `<repo>/.artifacts/plan-runner/<set>/state.json` | The blocked prompt, if any                     |
