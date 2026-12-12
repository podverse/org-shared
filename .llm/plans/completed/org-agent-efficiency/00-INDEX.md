# Org agent efficiency

Cut the token cost and wall time of agent work across the org repos, raise accuracy, and make
the same guidance work in Cursor and OpenCode. Cursor stays the primary harness (Grok 4.7 and
Opus 5.5). OpenCode is a hard requirement, with no meaningful quality loss in Cursor. Claude
Code is out of scope.

## Same policy, every harness

The guidance is one policy. Cursor, OpenCode, and any later harness are adapters. A hook, a
permission rule, and a skill apply the same decision. They are not three policies.

Do not write a second guideline so one harness can do something another must not. When an
adapter cannot express a decision, record the gap and close it later. Do not paper over it
with a harness-only instruction that changes the outcome. Plan 12 moves files so both
harnesses load the same text. It does not invent a Cursor copy and an OpenCode copy.

The set lives in org-shared because it is org-wide. It runs from the org-shared checkout.

## How this set runs

- **Linear.** One plan at a time, in the order below. No parallel prompts. The operator watches
  each plan and answers its questions.
- **One question at a time.** When a plan needs an operator decision, the agent writes its
  assessment, asks one question, and waits. Batch approval tables (plans 08 to 11) are one
  question per batch.
- **Brutal honesty.** Each plan says plainly when a current practice conflicts with common
  industry practice, and says plainly when a change will not save much.
- **Scripts before agents.** Anything a script, linter, hook, or CI check can do is done there.
  Agents spend tokens only on judgment.
- **Stops.** Each plan lists its stops. A stop that needs data from the operator (Cursor usage
  CSV, OpenCode login) says exactly what to provide and where to put it.
- **Git.** One branch and one pull request per repo for the whole set. See **Git for this set**.
- **Results.** The finished record is `docs/llm/agent-efficiency-results.md`. While this set
  was active it was `RESULTS.md` in this directory. Raw exports stay in gitignored `.artifacts/`.
- **Decision log.** `docs/llm/AGENT-EFFICIENCY-DECISIONS.md` is the review log. Every plan
  appends noteworthy decisions, including decisions the agent made without asking. After plan
  14, other agents read that file and say whether each decision was a good one. Do not rewrite
  an earlier entry.

## Decisions already made with the operator

| Topic | Decision |
| --- | --- |
| Workspace | Keep the multi-root `org.code-workspace`. Podverse and MetaBoost work often overlaps. |
| Runners | Plan-runner steps are fresh `@cursor/sdk` agents with `cwd` in one repo. Each repo opened alone must be self-sufficient. |
| Harness | OpenCode is a hard requirement. Cursor quality must not drop meaningfully. |
| One policy | The same functional result in every harness. Adapters differ. The guideline does not. A remaining gap is an adapter limit to close, not a second policy. |
| Safety policy | Replace most git and publish prose with mechanical enforcement. Protected-branch pushes, merges, publishes, and force pushes prompt for approval (ask), not a hard block. Per-command exceptions move into the command's skill. |
| Pruning | Script-assisted triage. The agent proposes keep, lint, script, path-scope, skill, merge, or delete in tables. The operator approves in batches. Lean on linters and scripts; no prose for anything a tool can enforce. |
| Measurement | Scripted before-and-after benchmark plus Cursor usage CSV exports. Record in `docs/llm/agent-efficiency-results.md`. |
| Cost of this set | Every prompt runs on Cursor Grok 4.7. The benchmark is a light suite on Grok 4.7 only: context probes plus four small tasks, a few dollars per run, not $30 to $80. Indicative, not precise. |
| Conventions | Every workflow ritual (verification block, tab names, fish syntax, release-notes scratchpad, issue filing, screenshots, no-tests rule, abc family) gets a one-by-one critique in plan 06. |
| Planning flow | Day to day: Cursor plan mode, then `abcwtpr`. Large work: a CLI runner that runs agents in parallel. Both stay in some form; plan 07 decides the form. |
| Planning handoff | One Cursor window. The operator switches Agent chats in that window. Do not open a worktree or another window, and do not run abcplan, unless the operator explicitly says abcplan. abcwtpr still uses a worktree, and only when named. |

## Baseline facts (measured Dec 11, 2026)

| Scope | Always-on rules | Always-on bytes (rules + `AGENTS.md` + `.cursorrules`) |
| --- | --- | --- |
| org-shared alone | 19 | ~41 KB (~10k tokens) |
| Podverse alone | 31 | ~78 KB (~20k tokens) |
| MetaBoost alone | 30 | ~98 KB (~25k tokens) |
| Multi-root workspace | all roots | ~220 KB (~55k tokens), shared rules loaded once per root |

Other facts:

- Podverse has 148 rules (475 KB) and 106 skills. MetaBoost has 73 rules and 106 skills.
  org-shared has 43 rules and 30 skills. 42 rules and 26 skills per product are symlinks into
  `org-shared/llm/`.
- The multi-root skill list is about 250 entries, many the same skill reached through three
  roots.
- No agent hooks exist. `llm/hooks/` and `.cursor/hooks/` are empty.
- Several always-on rules repeat what ESLint already errors on (`consistent-type-imports`,
  `no-explicit-any`, `simple-import-sort`). Others are prose-only but lintable (strict equality,
  type assertions, named exports, CSS `var()` fallbacks).
- OpenCode has a config in `~/.config/opencode/` but the CLI is not on `PATH`.
- `.artifacts/` is not on org-shared `main`. Plan 01 adds it to `.gitignore` on this set's branch.
- Podverse `develop` commits on Dec 12, 2026 (through `f75a90263`) change product code only.
  They do not change guidance, lint config, or `AGENTS.md`. The Dec 11 `mobile-playback` skill
  edit was already in the checkout the inventory measured. Those commits do not change this set.

## Honest expectations

- **Always-on can shrink by roughly 90 percent.** A self-sufficient core of 2 to 4 KB per repo is
  realistic. Multi-root would then start near 10 to 15 KB instead of ~220 KB.
- **Steady-state savings are smaller than that number.** Cursor caches the prompt prefix. Turn
  two onward reads the always-on block at roughly a tenth of the input price. The large wins are
  first turns (every new chat, every plan-runner step, every subagent), cache misses after
  guidance edits, output tokens from response rituals, fewer skill reads, and fewer retries
  from diluted attention.
- **Accuracy should improve.** Models follow a short, specific prompt better than a long one
  with conflicting or stale rules. This is the most important benefit, and the hardest to
  measure. The benchmark checks pass rates, not only tokens.
- **Unverified guess:** 30 to 60 percent lower total spend for the same work, mostly from
  first-turn cost, output tokens, and fewer turns. Plan 14 replaces this guess with numbers.
  If the numbers say otherwise, `docs/llm/agent-efficiency-results.md` says so.

## Git for this set

Every repo this set edits uses one branch, `llm/org-agent-efficiency`, and one pull request
into that repo's trunk. Later plans commit and push that same branch. They do not open another
branch, another worktree, or another pull request. The pull request may open before plan 14
finishes. Agents never merge. Protected branches stay with the operator.

The checkouts in this window are already on `llm/org-agent-efficiency`. Work there.

One GitHub issue per repo, filed before that repo's first edit, and reused by every later plan
in that repo. org-shared already has issue #40. Commit subjects include that number. Do not
file a new org-shared issue per plan.

| Repo | Pull request base |
| --- | --- |
| org-shared, k.podcastdj.com, metaboost.cc, renovate-config, metaboost-registry, pv-nixos-flake | `main` |
| podverse, metaboost, partytime | `develop` |
| podverse-ansible | `master` |

podverse-ansible has no `develop` or `main`. k.podcastdj.com has a `develop` branch; this set
still targets `main`, because that is the branch Argo CD reads.

When a product plan needs shared guidance that is on org-shared `llm/org-agent-efficiency` and
not yet on `main`, set that product's `org-shared` gitlink to the org-shared branch commit, on
the product's same branch. The product pull request merges after the org-shared pull request.
After org-shared merges, move the gitlink to the `main` commit on the same product branch if
the SHA changed. Do not open a second pull request for the pointer.

Plan 01 opened `chore/guidance-inventory` (pull request #41) before this decision. That commit
moves onto `llm/org-agent-efficiency`. Pull request #41 closes. Do not push
`chore/guidance-inventory` again.

## Plan order

| Plan | File | What it does | Depends on |
| --- | --- | --- | --- |
| 01 | `01-guidance-inventory-script.md` | Script that inventories every rule, skill, prompt, and `AGENTS.md`: size, load mode, duplicates, lint overlap, transcript usage | none |
| 02 | `02-baseline-benchmark.md` | Benchmark harness and baseline run. Stop for the Cursor CSV export | 01 |
| 03 | `03-target-architecture-and-harness-probes.md` | Prove what Cursor and OpenCode actually load, then decide the portable layout and always-on budget | 01 |
| 04 | `04-mechanical-safety-enforcement.md` | Hooks, OpenCode permissions, git hooks, branch protection. Then shrink the git policy prose | 03 |
| 05 | `05-lint-and-script-replacement.md` | Move lintable or scriptable guidance into ESLint, stylelint, and scripts. Delete the prose | 01, 03 |
| 06 | `06-workflow-conventions-review.md` | One-by-one critique of every response and workflow ritual | 03 |
| 07 | `07-commands-and-planning-workflow.md` | abc command family, plan mode plus `abcwtpr`, the parallel runner, model routing | 06 |
| 08 | `08-triage-shared-guidance.md` | Batch triage of `org-shared/llm/` rules, skills, prompts | 04 to 07 |
| 09 | `09-triage-podverse-guidance.md` | Batch triage of Podverse repo-only guidance | 08 |
| 10 | `10-triage-metaboost-guidance.md` | Batch triage of MetaBoost repo-only guidance | 08 |
| 11 | `11-small-repos-pass.md` | Light pass on partytime, podverse-ansible, pv-nixos-flake, metaboost-registry, GitOps repos | 08 |
| 12 | `12-portable-layout-migration.md` | Move the surviving guidance into the layout from plan 03. Final always-on core per repo | 09 to 11 |
| 13 | `13-guardrails.md` | CI budget checks, skill-description lint, short authoring guide, so the guidance stays small | 12 |
| 14 | `14-after-benchmark-and-report.md` | Re-run the benchmark in Cursor and OpenCode. Stop for the second CSV export. Final report | 13 |

## Out of scope

- Claude Code support.
- Product feature work.
- Rewriting `org-shared-later`.
