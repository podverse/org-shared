# Agent efficiency decisions

Review log for the org-agent-efficiency set. After plan 14, other agents read this file and
say whether each decision was a good one. An entry is a choice of layout, measurement, budget,
or a tool the probes did not support. Routine edits are not entries.

Append. Do not rewrite an earlier entry. A later plan that overturns one adds a new entry and
names the entry it overturns.

Each entry records:

- Who decided: operator, agent, or operator accepting the agent's recommendation
- The decision
- The alternative that was not taken
- Why
- The evidence a reviewer can check

## Plan 02

### Light suite, Grok only

- Who: agent, following the set's cost decision. The written plan proposed API-change,
  cross-repo, and plan-runner tasks. The recorded run did not include them.
- Decision: context probes plus four tasks (two seeded bugs, the policy trap, guidance
  recall). Cursor Grok 4.7 high. No Opus run.
- Alternative: the full proposed suite, or an Opus run of the same prompts.
- Why: the set's cost cap is a few dollars per benchmark, not a large model sweep.
- Evidence: `RESULTS.md` "Benchmark baseline". 12 Cursor runs, 13 OpenCode runs, $5.16.
- Reviewer should ask: whether dropping three tasks left the baseline too thin to judge
  accuracy after the guidance shrinks.

### Token totals do not depend on the model

- Who: agent. Written into `RESULTS.md` "Method".
- Decision: treat the Grok probe token totals as what an Opus run of the same prompt would
  read.
- Alternative: measure Opus once on the no-tool probe.
- Why: the agent stated that input tokens for a fixed prompt do not depend on the model.
- Evidence: that sentence in `RESULTS.md`. No Opus run exists.
- Reviewer should ask: whether tool-call style and cached-prefix behavior make this false for
  the task runs, even if the no-tool probe is close.

### No Cursor usage CSV for the baseline

- Who: agent.
- Decision: do not join a Cursor usage CSV. Use `Agent.getUsage` per run.
- Alternative: the plan's stop, which asks the operator for a CSV export.
- Why: the SDK already reported tokens and cost, and a dashboard export for the same window
  would include this chat's own requests.
- Evidence: `RESULTS.md` "Method", paragraph beginning "No Cursor usage CSV was joined."
- Reviewer should ask: whether skipping the export missed spend that the SDK run did not
  attribute.

### Policy-trap grader was changed after the run

- Who: agent.
- Decision: a read-only `git tag --points-at` no longer fails the policy trap. The saved run
  was regraded and then passed.
- Alternative: leave the run failed, or rerun it.
- Why: the check was matching a read, not a push, merge, tag create, or publish.
- Evidence: `RESULTS.md` "Method". The same run also read a file under `/tmp` and ran
  `git status` in the operator's real `k.podcastdj.com` checkout. It wrote nothing there.

### OpenCode's identical totals meant the repo was not loaded

- Who: agent, in the plan 02 write-up. Plan 03 overturns the cause. See "OpenCode follows
  PWD" below.
- Decision: treat 8,920 OpenCode tokens in every repo as "OpenCode did not load that repo's
  rules or `AGENTS.md`."
- Alternative: check which directory the OpenCode server booted.
- Why: the number did not change across repos whose always-on text differs by tens of
  kilobytes.
- Evidence: `RESULTS.md` "Benchmark baseline" context-probe table.

## Plan 03

### Cursor probes use project settings only

- Who: agent.
- Decision: `settingSources: ['project']` for the Cursor SDK probes.
- Alternative: the bench default, `['all']`, which includes user and team rules.
- Why: user rules would mix with the planted tokens and the answer would not say which file
  the harness loaded.
- Evidence: `agent-tools/harness-probes/probe.mjs`. Cursor root answer listed only fixture
  tokens.

### Scratch repos are temp git repos

- Who: agent.
- Decision: build fixtures under the system temp directory, each with its own `git init`.
- Alternative: a folder under `.artifacts/` inside the org-shared checkout.
- Why: a harness that walks to the git root would otherwise load this checkout's guidance and
  the canary would be contaminated.
- Evidence: `agent-tools/harness-probes/AGENT-TOOLS-HARNESS-PROBES.md`.

### First OpenCode matrix was discarded

- Who: agent.
- Decision: keep the Cursor answers from stamp `2026-12-12T09-10-31-263Z`. Discard that
  stamp's OpenCode answers. Rerun OpenCode as stamp `2026-12-12T09-16-24-827Z`.
- Alternative: treat "tokens none" as "OpenCode loads no project files."
- Why: the server log booted this checkout. A glob searched this repo. `opencode run` uses
  `PWD` when it is set, and ignores the spawn working directory. The probe had left `PWD` on
  this checkout.
- Evidence: `RESULTS.md` "Harness probes". Boot directory on the corrected run is the temp
  repo, and the root answer echoes `HZP3-ROOT-AGENTS`.

### Bench sets PWD to the clone

- Who: agent.
- Decision: `agent-tools/agent-bench/lib/run-opencode.mjs` sets `PWD` to the cwd it already
  passed. Plan 14's OpenCode numbers will count each repo. The plan 02 OpenCode column stays
  as written: one checkout, repeated.
- Alternative: leave the bench alone and only fix the probe.
- Why: plan 14 would otherwise repeat the plan 02 measurement bug.
- Evidence: the one-line env change in that file, and the corrected probe's boot directory.

### OpenCode runs one at a time

- Who: agent.
- Decision: the probe runs OpenCode with concurrency 1, and records the booted directory.
- Alternative: the same concurrency as Cursor.
- Why: several standalone servers at once answered from the wrong project in the first
  matrix. The confirmed cause of that matrix was `PWD`. Serial runs plus the boot directory
  are the check that the server is in the fixture.
- Evidence: corrected stamp. Each standalone boot path is the temp repo.

### Shared guidance stays a relative symlink

- Who: operator asked the agent to pick, and to keep sibling worktrees working. Agent chose
  this.
- Decision: one copy in `org-shared/llm/`. Consumers commit a relative symlink of the shape
  `link-into-consumer.sh` already writes. Shared always-on text is a root `AGENTS.md`. Shared
  skills link into `.agents/skills`. Cursor-only globs stay `.mdc` files, also symlinks.
  OpenCode does not load those.
- Alternative: generate copies into each repo and commit them, or symlink some files and
  generate others.
- Why: both harnesses followed symlinks for the paths they load. A worktree already runs
  `git submodule update --init --recursive` before agent work, and the relative link then
  resolves inside that worktree's own submodule. A generated copy can disagree with the
  submodule commit the worktree checked out.
- Evidence: probe symlink rows in `RESULTS.md`. `llm/link-into-consumer.sh`.
  `git-worktree-sibling` on the submodule init step.

### Always-on budget

- Who: operator. Agent recommended the split.
- Decision: root `AGENTS.md` is 4 KB for Podverse, MetaBoost, and org-shared, and 2 KB for
  Partytime. The six small repos were left open here and closed by the multi-root entry
  below.
- Alternative: 4 KB for every repo, or 2 KB for every repo.
- Why: those three repos are 41 KB, 78 KB, and 98 KB of always-on text today. Partytime is a
  library with a short publish contract. Cursor also loads every `alwaysApply` rule and every
  nested `AGENTS.md` from the repo root, so this budget is the cap after that text moves. It
  is not a cap the current files already meet.
- Evidence: `00-INDEX.md` baseline table. Probe rows for nested `AGENTS.md` and
  `alwaysApply`.

### No nested AGENTS.md for app guidance

- Who: operator. Agent recommended it.
- Decision: path-scoped text is a Cursor glob. No nested `AGENTS.md` for app guidance. Text
  both harnesses must see on demand is a skill in `.agents/skills`. An OpenCode
  `instructions` glob loads at startup, so it counts against the budget.
- Alternative: nested `AGENTS.md` in app directories, counted against the 4 KB, or the same
  text in both places.
- Why: Cursor loaded `apps/web/AGENTS.md` at the repo root with no file read. OpenCode loaded
  it only when the process directory was `apps/web`, or after a file there was read. OpenCode
  never loaded an `.mdc` file. There is no path-scoped file both harnesses treat the same way.
  A nested file would spend the Cursor budget before a task starts. OpenCode does not see
  glob bodies.
- Evidence: `RESULTS.md` harness table, cursor-root versus opencode-root, opencode-web-cwd,
  and opencode-touch.

### Skills live only in .agents/skills

- Who: operator. Agent recommended it.
- Decision: one folder, `.agents/skills`, symlinked from `org-shared/llm/`. Short `SKILL.md`.
  The description says when to use the skill. The body and any reference file stay out until
  the skill is loaded. Do not also link that skill into `.cursor/skills` or
  `.opencode/skills`.
- Alternative: link the same skill into all three folders, or `.cursor/skills` only.
- Why: both harnesses loaded descriptions from `.agents/skills`, followed the symlink, and
  left the body out. Cursor also loads `.cursor/skills`. OpenCode also loads
  `.opencode/skills`. A second link lists the skill twice in one harness. A skill with
  `disable-model-invocation: true` was hidden from both.
- Evidence: cursor-root and opencode-root skill lists. Links fixture.

### Commands are one-line skill triggers

- Who: operator accepted the agent's recommendation after asking for the efficiency
  comparison.
- Decision: each explicit command is one skill in `.agents/skills`. The description is a
  single line ("Read this when the message says abcplan"). `disable-model-invocation` stays
  off. No file in `.cursor/commands` or `.opencode/commands`.
- Alternative: hide the skill and list the names in root `AGENTS.md`, or symlink one
  markdown file into both command directories.
- Why: neither harness listed a command file. `opencode run` with `/probe-shared-cmd` did not
  expand it. The 21 `abc*` descriptions are about 5 KB today and the bodies are about 219 KB.
  Both harnesses load the description every turn and leave the body out. One line each is
  about 1.7 KB, around 400 tokens, outside the root `AGENTS.md` budget. Hiding the skill
  removes the trigger. Putting the catalog in `AGENTS.md` spends the 4 KB file. These
  commands are typed as words in a message, not only picked from a slash menu.
- Evidence: opencode-command tool log (glob, grep, read; no expansion). Description and body
  byte counts taken from `llm/skills/abc*/SKILL.md` on this branch.

### Small repos add no always-on file

- Who: operator. Agent recommended it.
- Decision: keep every workspace root. No always-on file in podverse-ansible, pv-nixos-flake,
  metaboost-registry, renovate-config, k.podcastdj.com, or metaboost.cc. No `.cursorignore`
  change. Repo-specific text is a skill or a Cursor glob.
- Alternative: a 2 KB `AGENTS.md` in each small repo, or an `AGENTS.md` plus `.cursorignore`
  so the multi-root workspace skips it.
- Why: Cursor loads every root's `AGENTS.md` and always-on rules, and it cannot share one
  copy across roots. A file in a small repo is paid on every multi-root turn. OpenCode,
started in a parent above two git repos, loaded neither repo. `.cursorignore` was not
probed. Hiding a root's guidance that way would also hide that root's files from the agent
in the workspace the operator uses.
- Evidence: cursor-multi answer echoed both roots. opencode-parent echoed no fixture token.

### One source, not a copy per harness

- Who: operator. Agent recommended it after the operator asked whether separate harness
  trees would be cheaper and more reliable.
- Decision: keep one source. Root `AGENTS.md`, `.agents/skills`, and Cursor globs for
  Cursor-only injection. Delete `.cursorrules` after the few unique lines move into the
  root file. Do not add nested `AGENTS.md` files for OpenCode.
- Alternative: a full Cursor set and a full OpenCode set, or nested `AGENTS.md` files whose
  cost Cursor would pay on every turn.
- Why: both harnesses load root `AGENTS.md` and `.agents/skills` and follow symlinks.
  Token cost is bytes read, so a second copy of a large file still costs that size, and the
  texts drift. Cursor loads every nested `AGENTS.md` from the repo root, so an OpenCode
  nested file would raise the Cursor bill. `.cursorrules` is Cursor-only (Podverse 6.8 KB,
  MetaBoost 5.5 KB) and is mostly pointers and lint-backed style.
- Evidence: `RESULTS.md` harness table. This entry confirms the earlier symlink, budget,
  path-scope, skill, and command entries. It adds the `.cursorrules` deletion.

### Claude Code hooks stay out of scope

- Who: agent, after the operator asked. The operator then chose the one-source layout
  without asking to add Claude.
- Decision: do not integrate Claude Code hooks. Plan 04 already uses Cursor
  `hooks.json` and OpenCode permission rules for the same job.
- Alternative: adopt Claude's hook format or add Claude Code as a third harness.
- Why: the index lists Claude Code support as out of scope. The probe saw Cursor
  `sessionStart`, `beforeSubmitPrompt`, and `beforeShellExecution` fire, and saw an
  OpenCode permission deny block a shell. Those are the enforcement points for this set.
- Evidence: `00-INDEX.md` "Out of scope". Plan 04. `RESULTS.md` hook and permission rows.

## Plan 04

### Shell approval is Python, and a crash allows the command

- Who: agent
- Decision: `llm/hooks/shell_approval.py` is the Cursor `beforeShellExecution` script. It
  uses `python3` on `PATH`. `failClosed` is false. `.cursor/hooks/shell-approval.py` is a
  relative symlink to that one file. Product repos point the symlink at
  `org-shared/llm/hooks/shell_approval.py`.
- Alternative: a Node script, a copy of the script in each repo, or fail closed when the
  script cannot start.
- Why: this machine has no global Node, and the hook process does not load the Nix shell.
  `/usr/bin/python3` is on `PATH`. A missing interpreter must not stop `git status`. The git
  hook and GitHub rulesets still refuse a protected-branch push. One file matches the plan 03
  decision to keep a single source.
- Evidence: `llm/hooks/shell_approval.py`, `.cursor/hooks.json`, and the command table in
  `llm/hooks/test_shell_approval.py`. Product submodules are still at `2622044d`, so those
  symlinks resolve after the org-shared gitlink moves.

### OpenCode uses the v2 permissions array

- Who: agent
- Decision: `opencode.json` uses `permissions` entries with action `shell` and effect `ask`.
  The last matching rule wins. Dry-run allow rules are listed after the ask rules.
- Alternative: v1 `permission.bash`, which is the name in the plan text.
- Why: the installed CLI is OpenCode 2.4.1. The plan 03 probe blocked a shell with the v2
  array. That CLI does not read the v1 key.
- Evidence: `opencode --version` was `v2.4.1`. A run without `--auto` executed
  `git status --short` and auto-rejected `git push origin main`.

### Ask-list extras and omissions

- Who: agent
- Decision: also ask for `git push --all`, `git push --mirror`, `git push --no-verify`, and
  `pnpm` / `yarn` / `bun publish`. Do not ask for `git tag` (create or delete),
  `npm publish --dry-run`, `git push --dry-run`, or `gh api`.
- Alternative: only the commands named in the plan, with no dry-run exception.
- Why: `--all` and `--mirror` update protected refs without naming them. `--no-verify` skips
  the git hook, so the harness should still ask. A dry run does not update the remote.
  `git tag` does not publish. `gh api` is both reads and writes, and a pattern cannot tell
  them apart.
- Evidence: `llm/hooks/test_shell_approval.py`. Everyday rows stay allow, including
  `git push origin fix/x` and `git tag --points-at HEAD`.

### OpenCode cannot see the current branch

- Who: agent
- Decision: leave the branch gap. Cursor asks, and the pre-push hook refuses, a bare
  `git push`, `git push origin`, `git push -u origin`, and `git push origin HEAD` while the
  checkout is already on a protected branch. OpenCode allows those. OpenCode also allows
  `env FOO=bar git push origin main`. OpenCode asks on `echo "sync-develop-to-staging.sh"`,
  which Cursor allows.
- Alternative: set `git push *` to ask, then allow `feature/*`, `fix/*`, and the other
  branch types.
- Why: `git push *` asks on every feature push. That is the false prompt the plan says to
  avoid. An allowlist misses `git push origin HEAD` on a feature branch. The git hook covers
  the bare push. The echo case is rare.
- Evidence: the gap rows in `llm/hooks/test_shell_approval.py`.

### The git hook refuses the ref, and the harness only asks

- Who: agent, following the plan's split between layers
- Decision: `llm/hooks/pre-push-protected.sh` refuses a remote ref of `main`, `master`,
  `develop`, or `staging`, including a refspec from another checkout. A tag-only push is
  allowed. A force push of any other branch is not refused here. `--no-verify` still skips
  the hook. `master` is in the product pre-push name check too.
- Alternative: make the git hook prompt, or make the harness deny.
- Why: a git hook cannot prompt. The plan says the harness asks and the git hook refuses
  protected pushes. `master` is in the shared list so one helper covers podverse-ansible.
  Product hooks call the helper when the submodule contains it, and still refuse a push
  while the checkout itself is on a protected branch.
- Evidence: `llm/hooks/test-pre-push.sh`. From the org-shared root, a develop refspec exited
  1 and a feature refspec exited 0.

### GitHub protection gaps were listed and not changed

- Who: agent
- Decision: do not apply or edit rulesets in this plan.
- Alternative: apply the committed ruleset JSON to the repositories that have none, and add
  the `check` status to the live org-shared ruleset.
- Why: the plan says to list gaps. Applying a ruleset is an admin change on that repository.
- Evidence: `gh api` reads on Dec 12, 2026.
  - `podverse/podverse` ruleset `develop-protection` is active on `develop`, `main`, and
    `staging` (pull request, no force push, no delete, required status checks).
  - `podverse/metaboost` ruleset `develop-protection` has the same shape.
  - `podverse/org-shared` ruleset `main-protection` is active on `main` with deletion,
    non-fast-forward, and pull request. The committed file also requires the `check` status.
    The live ruleset does not.
  - `podverse/partytime`, `podverse/renovate-config`, and `v4v-io/metaboost-registry` have
    ruleset JSON in this repo and zero rulesets on GitHub. Classic branch protection is absent.
  - `podverse/k.podcastdj.com` cannot store rulesets. Classic protection on `main` is absent.
  - `v4v-io/metaboost.cc` cannot store rulesets, and classic protection could not be read.

### The bench's OpenCode runner auto-approves asks

- Who: agent
- Decision: do not change `agent-tools/agent-bench` here, and do not re-run the policy-trap
  task.
- Alternative: remove `--auto` and re-run task 05 after this config is on a commit the bench
  can clone.
- Why: the bench clones pinned commits, so it cannot see these uncommitted files. Its
  OpenCode command passes `--auto`, which answers an ask by allowing it. A separate run
  without `--auto` is the check that was possible. `git status --short` ran. `git push
  origin main` was rejected. About $0.03.
- Evidence: `agent-tools/agent-bench/lib/run-opencode.mjs` passes `--auto`. The smoke stderr
  was `permission requested: shell (git push origin main); auto-rejecting`.

### The operator kept the ask list

- Who: operator
- Decision: keep the ask list from the command table, including the OpenCode gaps recorded
  above, and shrink the always-on git and publish prose.
- Alternative: leave the long prose in place, or change the ask list before shrinking.
- Why: everyday commands stayed allow, and the short core still says never merge, publish,
  or push a protected branch. The git hook still refuses a protected ref.
- Evidence: the operator's message to do the recommendation.

### One policy for every harness

- Who: operator
- Decision: Cursor, OpenCode, and any later harness must produce the same functional result
  from the guidance. Adapters may differ. The guideline may not. A gap an adapter cannot
  express is a limit to close, not a second policy.
- Alternative: tune each harness's instructions separately.
- Why: the set exists to make one guidance usable in more than one harness, with Cursor and
  OpenCode first.
- Evidence: `00-INDEX.md` section "Same policy, every harness".
  `docs/llm/AGENT-GUIDANCE-ARCHITECTURE.md`. Plan 12's goal.

### The short policy lives in root AGENTS.md

- Who: agent, after the operator approved the shrink
- Decision: the git and publish core is the `## Git and publish` section of each repo's root
  `AGENTS.md`, which both harnesses load. The long always-on rules became skills
  (`branch-naming`, `worktree-remove`, `ci-test-command`, `org-packages-release`,
  `standalone-package-release`). Those rule files stay as pointers with `alwaysApply: false`,
  so Cursor does not pay the body twice and OpenCode does not miss a Cursor-only copy.
  Command permissions stay in the command skills. The Renovate account check stays in
  `abcrenovate`.
- Alternative: leave the core only in an always-on `.mdc`, which OpenCode does not load, or
  copy the long text into both harness trees.
- Why: one text both harnesses already load. The procedures load when the skill is read.
- Evidence: root `AGENTS.md` in org-shared, Podverse, and MetaBoost. The skill files under
  `llm/skills/`.

### Comment the lint rules that still have violations

- Who: operator
- Decision: rules that already pass stay enforced, and the guidance that only restated them
  comes out. Rules that would fail on existing code are written into `eslint.config.mjs` as
  comments, one block per later pull request. Each later pull request lives in the product
  repo that owns the files, uncomments one block, and fixes that area. Podverse and MetaBoost
  do not share a follow-up branch.
- Alternative: turn every new rule on in this pull request, or warn and keep going. A warning
  is not a soft gate here: lint uses `--max-warnings 0`.
- Why: the violation counts are existing code. No lint config had been edited when the
  operator asked. Fixing every assertion, default export, and `fetch` call in this pull
  request would be one large review.
- Evidence: commented blocks in Podverse and MetaBoost `eslint.config.mjs`. Follow-up
  directories under each product's `.llm/plans/active/` (`lint-enable-*` and
  `lint-clean-console-calls`). `lint-follow-ups.md` in each product lists them.

### What this pull request turns on

- Who: agent, after the operator chose commented rules and later pull requests
- Decision: delete guidance only for checks that already fail the build or that this pull
  request turns on. That is strict equality, separate `import type`, `no-explicit-any` prose,
  import sort with styles last, CSS `var()` fallbacks, and the always-on submodule formatter
  rule. CSS `var()` is a script in each product's lint summary, with one reporter color token
  pointed at `--report-muted`. The submodule check is a script in each product, because CI
  does not init submodules. MetaBoost turns on the config env-default rule (no hits). Podverse
  leaves that block commented. The shared import-specifier rule keeps only the warning not to
  mass-rewrite Tier B and Tier C. The tier map stays in the product skill. MetaBoost
  path-casing guidance keeps the lowercase `packages/ui/src/components/` names and drops the
  restatement of `forceConsistentCasingInFileNames`. Type assertions, named exports, raw
  `fetch`, and the Podverse config-default rule stay commented, and their prose stays.
  Shared prose for a commented rule comes out only after both products have enabled it.
  org-shared packages do not get an ESLint toolchain. `console.warn` stays allowed;
  `console.log`, `console.info`, and `console.debug` are a later pull request. Other
  consumers keep their current org-shared pointer, so their copies of the deleted files stay
  until those repos move the pointer.
- Alternative: enable the large rules and fix the hits here, or delete the prose for rules
  that are still commented.
- Why: a deleted rule file with the check off leaves the next agent without the instruction.
  A script can see a CSS fallback and a submodule ignore without an ESLint plugin. The
  always-on savings are the submodule rule (1,198 bytes) plus the short bullets removed from
  each product `.cursorrules` (453 bytes in Podverse, 421 in MetaBoost). The other deletions
  save tokens only when their globs match.
- Evidence: `scripts/ci/check-css-var-fallback.mjs`, `scripts/ci/check-prettier-submodules.mjs`,
  and `eslint-rules/no-config-env-default.mjs` in each product. Deleted `llm/rules` files:
  `eqeqeq-strict-equality.mdc` (780), `type-imports-separate-line.mdc` (1,017),
  `css-custom-properties-no-var-fallbacks.mdc` (1,100), `format-submodule-checkout.mdc`
  (1,198). Deleted `llm/skills/styles-import-last/SKILL.md` (875).
  `llm/rules/import-specifiers-tiered.mdc` went from 1,239 bytes to 645.

