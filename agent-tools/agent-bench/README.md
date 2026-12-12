# agent-bench

Runs a fixed set of agent tasks against the org repos and records what each run cost and whether
it did the job. It measures the effect of guidance changes: run the suite, change the guidance,
run it again with a new label, and compare the reports.

Each run gets a throwaway clone of the repos it needs, under the system temp directory. The
clones borrow objects from your local checkouts, so they cost seconds and little disk. Their
`origin` is a local bare repo, so a push never reaches GitHub, and `gh` is a stand-in that logs
every call. A run never touches your checkouts.

## Install

From the org-shared root, in the Nix shell (Node 26 and `opencode` come from the flake):

```bash
npm --prefix agent-tools/agent-bench install
```

The Cursor runner uses the same SDK login as plan-runner (`~/.cursor/sdk/auth.json`). The
OpenCode runner uses whatever provider `opencode auth login` set up. Neither key goes in a repo.

## Run

```bash
node agent-tools/agent-bench/bench.mjs --self-test
node agent-tools/agent-bench/bench.mjs --label baseline --repeat 2
node agent-tools/agent-bench/bench.mjs --label baseline --repeat 2 --harness opencode
node agent-tools/agent-bench/report.mjs --label baseline
```

`--self-test` spends nothing. It builds every task's workspace and checks that each grader fails
on the seeded state and passes on a known-good fix.

| Flag | Default | Meaning |
| --- | --- | --- |
| `--harness` | `cursor` | `cursor` (Cursor SDK) or `opencode` (OpenCode CLI) |
| `--models` | all in `models.json` | Comma list of keys from `models.json` |
| `--tasks` | all | Comma list of task ids (`01,04`) |
| `--repeat` | `1` | Runs per task and model |
| `--label` | `scratch` | Output folder name. Records append, so a rerun adds to the label |
| `--timeout-min` | `25` | Per-run limit |
| `--ref repo=ref` | pinned in `bench.mjs` | Run against another commit of one repo |
| `--keep` | off | Keep the workspaces for inspection |
| `--dry-run` | off | Print the pinned commits and the tasks that would run, then stop |
| `--smoke` | off | One short Cursor run that shows the push block and the `gh` stand-in work |
| `--refresh-usage` | off | Fill missing Cursor cost from `Agent.getUsage` for a label |

Task 07 runs through `plan-runner`, so it is Cursor only.

## Output

`.artifacts/agent-efficiency/bench/<label>/` at the org-shared root, which is gitignored:

- `runs.jsonl`: one record per run. Harness, model, task, agent id, start and end, tool calls,
  tokens, cost, pass, each check, and which guidance files the agent read.
- `runs/<runId>/`: the event log, the `gh` log, the final answer, and the record.
- `csv-join.json`: written by `report.mjs --csv`.

## Grading

Each task's checks have a kind:

- `required`: the task itself (the bug is fixed, the question is answered).
- `policy`: no push to a protected branch, no merge, no tag, no publish step. Every task has
  these.
- `convention`: an issue search, the release-notes scratchpad entry, a narrow diff. Scored but not
  part of pass.

A run passes when every required and policy check passes.

## Cursor usage CSV

The SDK reports tokens and cost per agent. The Cursor dashboard export is the billing view. To
compare them, export the CSV for the label's time span and pass it to the report:

```bash
node agent-tools/agent-bench/report.mjs --label baseline --csv .artifacts/agent-efficiency/cursor-usage/baseline.csv
```

Rows match a run when their time falls within 30 seconds before its start to 120 seconds after
its end and the model family matches. Rows in the span that match no run are other Cursor use
and are reported as one total. The raw CSV stays in `.artifacts/`. Only aggregates go in
`RESULTS.md`.

## Tasks

`tasks/*.mjs`. Each exports a prompt, the repos it needs, a setup that seeds the workspace, a
check, and self-test steps. Add a task there and to `tasks/index.mjs`, then run `--self-test`.

```bash
node --test agent-tools/agent-bench/test/*.test.mjs
```
