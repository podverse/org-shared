# 01: Guidance inventory script

## Goal

A deterministic script that inventories all agent guidance across the org repos, so every
later plan decides from data instead of an agent rereading hundreds of files.

## Why

Reading ~260 rules and ~250 skills with a model costs far more than one script run, and the
results differ between runs. A script gives the same table every time and can run again at
plan 14 for the "after" numbers.

## Where it lives

`org-shared/agent-tools/guidance-inventory/` (Node, no dependencies beyond what
`agent-tools/plan-runner` already uses, or plain Node built-ins). Output goes to
`org-shared/.artifacts/agent-efficiency/inventory/`. Add `.artifacts/` to org-shared
`.gitignore` in the same pull request.

## What it reports

Per file, for org-shared, podverse, metaboost, and the small repos in `org.code-workspace`:

- Path, repo, kind (`rule`, `skill`, `skill-reference`, `prompt`, `AGENTS.md`, `.cursorrules`,
  hook, command), symlink target if any.
- Bytes and approximate tokens (bytes / 4 is fine; say so in the output).
- Load mode: `always`, `globs`, `description` (agent-requestable), `manual`, `skill`.
  Flag rules with neither globs nor description; they may never load.
- For skills: description length, whether the description says when to use it, body size,
  referenced files.
- Duplicates: identical or near-identical bodies (normalized hash and a simple shingle
  similarity), and the same rule reached through more than one root.
- Lint overlap hints: rule or skill text that names something an ESLint, stylelint, or
  Prettier rule already enforces in that repo. Read the real configs (`eslint.config.*`,
  `.stylelintrc*`, `.prettierrc*`) and report "enforced" or "lintable, not enforced".
- Staleness hints: references to files or paths that no longer exist, plan numbers, dated
  notes, "used to", "was removed".
- Cross-references: which rules and skills name each other.

Roll-ups:

- Always-on bytes per repo opened alone, and for the multi-root workspace.
- Skill catalog entries per repo and for the multi-root workspace.
- Top 20 always-on items by bytes.

## Transcript usage (local only)

A second mode reads Cursor agent transcripts under
`~/.cursor/projects/*/agent-transcripts/*.jsonl` and counts, per skill and rule file, how often
an agent read it, and how often each `abc*` command was invoked. Output counts only. Never
copy transcript text into the repo or into `RESULTS.md`. If the transcript format cannot be
parsed reliably, report that and skip this mode rather than guess.

## Steps

1. File the issue in `podverse/org-shared` (done: #40). The script, README section, fixture
   test, and `.gitignore` entry were committed on `chore/guidance-inventory` (pull request #41)
   before this set chose one branch. Cherry-pick that commit onto `llm/org-agent-efficiency`.
   Do not push `chore/guidance-inventory` again. The operator closes pull request #41.
2. Write the script, a short README section in the existing `agent-tools` README, and a test
   that runs it on a fixture directory. Done on the cherry-picked commit.
3. Run it on the real checkouts. Write the summary tables into `RESULTS.md` under
   "Inventory baseline". Done. The Dec 12 Podverse commits do not require a rerun.
4. Stop and show the operator the top findings: largest always-on items, duplicates, rules
   that never load, lint overlap, unused skills. Done.
5. Push `llm/org-agent-efficiency` and open the org-shared pull request into `main` if it is
   not open. Later plans push the same branch. Do not merge.

## Done when

- One command prints the roll-ups and writes the CSV and Markdown reports.
- `RESULTS.md` has the inventory baseline.
- The script has a fixture test.

## Out of scope

Changing any guidance. Plans 04 to 12 do that.
