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
  `env FOO=bar git push origin main`.
- Alternative: set `git push *` to ask, then allow `feature/*`, `fix/*`, and the other
  branch types.
- Why: `git push *` asks on every feature push. That is the false prompt the plan says to
  avoid. An allowlist misses `git push origin HEAD` on a feature branch. The git hook covers
  the bare push.
- Evidence: the gap rows in `llm/hooks/test_shell_approval.py`.

### Sync-script asks match invocations, not quoted names

- Who: operator, after a PR body triggered an OpenCode permission prompt.
- Decision: anchor the sync-script ask patterns to direct script paths and shell
  interpreters. A quoted script name in another command's arguments stays allowed in
  OpenCode, matching the Cursor parser.
- Alternative: keep the leading-wildcard pattern and rely on later allow rules for GitHub
  writes.
- Why: OpenCode matches raw command text, so a PR body or log query naming a publish sync
  script prompted even though no script ran. Later allow rules did not cover other commands.
- Evidence: quoted-mention, direct-path, and interpreter rows in
  `llm/hooks/test_shell_approval.py`; issue org-shared#109.

### Argument prose and branch names do not trigger asks

- Who: operator, after a sweep of remaining OpenCode false prompts.
- Decision: allow read-only Git query families and read-only or API GitHub command families
  after the ask rules. Require push flags to appear as a flag after `push` or as a separate
  argument.
- Alternative: keep broad `git *` and `gh *` ask patterns and leave quoted argument matches
  as prompts.
- Why: OpenCode matches raw command text. Quoted grep or search text containing a risky
  keyword prompted read-only commands, and branch names containing flag-like substrings
  prompted ordinary pushes. Cursor parses argv and allows them.
- Evidence: quoted-argument, search-text, and branch-name rows in
  `llm/hooks/test_shell_approval.py`; issue org-shared#113.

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

### Issue actions are allowed, deletion asks

- Who: operator
- Decision: allow `gh issue create`, `comment`, `edit`, `close`, and `reopen` after the ask
  rules so quoted issue text cannot trigger an ask; ask for `gh issue delete` (including
  global flags before `issue`) in both Cursor and OpenCode. Agents may handle non-destructive
  issue actions; deletion stays with the operator.
- Alternative: add no issue patterns and keep the default-allow behavior, or gate every issue
  write.
- Why: `*sync-*-to-*.sh*` matched a `gh issue create --body` that named the publish script,
  and issue deletion was not gated. The explicit allow rules come after asks, like
  `git commit`.
- Evidence: `llm/hooks/shell_approval.py`, `opencode.json`,
  `llm/hooks/test_shell_approval.py`.

## Plan 06

### Agents run the narrow check

- Who: operator, accepting the agent's recommendation
- Decision: agents run lint, type-check, and the narrow unit test for the code they
  touched. API integration tests and E2E stay operator-run. The last abcplan prompt and
  every abcrenovate step still run lint, type-check, build, and the full unit gate
  (`npm run test:unit`).
- Alternative: keep the ban, including lint. Or run lint and type-check only. Or also
  have the agent run the focused E2E spec.
- Why: a unit failure the agent never ran costs another full turn. Lint and one
  workspace's unit tests are short. Playwright, Maestro, and API integration need a
  seeded stack and large logs, so those stay with the operator. The two exceptions
  already run the full gate.
- Evidence: Podverse `end-with-targeted-make-report-verify.mdc` (3,613 bytes, always-on)
  and the MetaBoost copy (3,545). The same ban is restated in both `AGENTS.md` files,
  both `.cursorrules`, and `response-ending-make-verify` (Podverse skill, 407 reads;
  MetaBoost, 39). The operator chose this in the plan 06 review.

### Verification block lists only operator-run checks

- Who: operator, accepting the agent's recommendation
- Decision: an implementation response ends with a command block only for checks the
  agent did not run: API integration, web E2E, and mobile Maestro. Omit lint, type-check,
  and unit tests the agent already ran. The command catalog stays in
  `response-ending-make-verify`. It leaves the always-on rule. A plan-set prompt that is
  not the last in its set still omits the block.
- Alternative: keep a block on every implementation response, including commands the
  agent already ran. Or drop the block.
- Why: the catalog is most of the always-on rule (about 3.6 KB per product), and the
  skill was read hundreds of times to copy it. After agents run the narrow check, the
  block's remaining job is the slow suite. Output tokens on every response were the cost
  of repeating commands the agent had already run.
- Evidence: Podverse `response-ending-make-verify` is 6,207 bytes and was read 407 times.
  MetaBoost's copy is 7,069 bytes and was read 39 times. The operator chose the shrink
  in the plan 06 review.

### Terminal tab names shrink to one line

- Who: operator, accepting the agent's recommendation. The agent chose where the names
  live.
- Decision: one always-on line. Name the terminal tab, and do not put a leave-running
  server in the same block as a one-shot. The tab catalog leaves the always-on rule.
  When a reply contains an operator command, the agent reads
  `org-shared/.vscode/terminals.json` and uses a name from that file. There is no skill
  that copies the list. `vscode-terminals-mobile` stays glob-scoped.
- Alternative: keep the always-on catalog (about 2.7 KB per product). Or a skill that
  duplicates the names. Or stop naming tabs.
- Why: the catalog is about 5.3 KB in the multi-root window on every turn, and it only
  matters when a command is pasted. The names already have one source. A copied skill
  would drift. The one line keeps the two failures that matter: the wrong tab, and a
  server start glued to a one-shot.
- Evidence: Podverse `vscode-terminals-commands.mdc` is 2,700 bytes, always-on, 37
  reads. MetaBoost's copy is 2,610 bytes, 9 reads. `vscode-terminals-mobile.mdc` is
  6,186 bytes and glob-scoped. The operator said to do the recommendation.

### Confident plan 06 decisions do not wait for a question

- Who: operator
- Decision: for the rest of plan 06, the agent records a decision without asking when it
  is extremely confident. Ask only when the choice is ambiguous. Keep the behavior that
  prevents a real failure. Spend tokens on that behavior, not on the examples.
- Alternative: one question per item, including items with an obvious recommendation.
- Why: the operator said so in this chat, and asked for reliability first and savings
  after that.
- Evidence: this chat. The entries below are the decisions made under that instruction.

### Fish pastes shrink to one line

- Who: operator, accepting the agent's recommendation
- Decision: one always-on line. Operator pastes parse in fish. The fence stays `bash`.
  No `<<` heredoc, no `VAR=value` prefix, no `[[ ]]`, no arrays. The agent's own shell
  may use those. The examples leave the always-on rule.
- Alternative: keep the 1,177-byte rule with examples. Or move the bans to a skill.
- Why: the four bans are the whole policy. A missed skill is how a heredoc gets pasted,
  and fish then rejects the block before any line runs. The examples are most of the
  file. Five roots load the same text.
- Evidence: `fish-operator-commands.mdc` is 1,177 bytes, always-on, in org-shared,
  Podverse, MetaBoost, partytime, and k.podcastdj.com. Transcript re-reads are rare
  (partytime 3, k.podcastdj.com 1).

### Release notes are a failing check, not an always-on rule

- Who: agent, under the operator's instruction to decide when confident
- Decision: delete the always-on scratchpad rules. A check fails when the branch touches
  shipped paths and has no fragment under `release-notes/scratchpad/`. A fragment that
  says there is no shipped change is a valid pass. A short skill holds the entry format
  and what counts as shipped. MetaBoost `release-notes-suggest` (4,120 bytes, always-on)
  folds into that skill. It is not always-on.
- Alternative: keep the prose and hope the agent writes the fragment. Or a reminder
  that does not fail.
- Why: the benchmark's bug tasks finished their tool budget with no scratchpad entry.
  Prose did not produce the fragment. A missing fragment loses the release note. An
  extra fragment is cheap, because abcreleasenotes can drop it. `abcreleasenotes` was
  invoked 31 times in local transcripts.
- Evidence: Podverse `release-notes-scratchpad.mdc` is 3,580 bytes, always-on, 22 reads.
  MetaBoost's copy is 3,093 bytes, 5 reads. MetaBoost `release-notes-suggest.mdc` is
  4,120 bytes, always-on. `RESULTS.md` benchmark tasks 01 and 03.

### Podverse issue filing stays, as one line

- Who: agent, under the operator's instruction to decide when confident
- Decision: a Podverse behavior change still has a GitHub issue before the first product
  edit, and the commit subject still includes the number. That is one always-on line.
  The search, create, and close procedure moves to a skill. The policy does not shrink
  to features only.
- Alternative: keep the 2,965-byte always-on rule. Or stop requiring an issue for every
  behavior change.
- Why: the number is how a change gets a comment and a close after it is on `develop`.
  Dropping that loses traceability. The procedure is what costs 741 tokens on every
  Podverse turn. MetaBoost does not use this rule.
- Evidence: Podverse `plan-github-issue.mdc` is 2,965 bytes, always-on, 36 reads.

### Chat screenshots load with UI files

- Who: agent, under the operator's instruction to decide when confident
- Decision: `ui-response-screenshot` is path-scoped to UI files. It is not always-on.
  When a UI change was checked in the browser, the reply still includes one screenshot
  of the finished screen.
- Alternative: keep 802 bytes always-on in both products. Or drop screenshots.
- Why: the rule applies when UI files are open. API-only turns should not pay it.
- Evidence: the rule is 802 bytes, always-on, in Podverse and MetaBoost.

### Brevity stays one line

- Who: agent, under the operator's instruction to decide when confident
- Decision: the core keeps one line: answer as briefly as conveys the point, and do not
  drop a command the operator must run or a risk they need.
- Alternative: drop it, or expand it back into a section.
- Why: it cuts output tokens. It is already a few lines inside `.cursorrules`.
- Evidence: Podverse and MetaBoost `.cursorrules`, "Response length".

### Comment policy shrinks, and a check catches history phrases

- Who: agent, under the operator's instruction to decide when confident
- Decision: comments still describe the code as it stands. The rule stays on its
  current globs. The body shrinks to the principle and the short don't-list (history,
  plan numbers, reviewer justification). A check flags history phrases and plan-number
  comments.
- Alternative: keep the 3.8 KB examples on every code edit. Or drop the policy.
- Why: the globs already match almost every source edit, so the long examples are paid
  on implementation turns. The check holds the mechanical cases. The principle holds
  the rest.
- Evidence: Podverse `comments-future-forward.mdc` is 3,868 bytes, globs, 49 reads.
  MetaBoost's copy is 3,712 bytes, globs, 1 read.

### Plan-prose word list loads with plan files

- Who: agent, under the operator's instruction to decide when confident
- Decision: drop `alwaysApply` on `llm-safe-plan-vocabulary`. Glob `.llm/plans/**`.
  Plan 07 copies the three-word list into the planning skill so a plan written before
  the file is open still sees it. The words stay banned in plan prose and pasted prompts.
- Alternative: keep about 1.3 KB always-on in both products. Or delete the ban.
- Why: the safety check scores those words when it reads a plan. The ban is useless on
  a code turn and necessary on a plan turn.
- Evidence: Podverse copy 1,359 bytes, always-on, 12 reads. MetaBoost copy 1,319 bytes,
  always-on, 1 read.

### Media-player shorthand becomes a skill

- Who: agent, under the operator's instruction to decide when confident
- Decision: `no-third-party-media-player-style` becomes a skill. The description is the
  ban. The body loads when writing playback UI or comments.
- Alternative: keep 1,184 bytes always-on in Podverse. Or drop the ban.
- Why: it was read 3 times. The ban is a product policy that rarely triggers. The
  description stays in the skill catalog, so the ban is not invisible.
- Evidence: Podverse `no-third-party-media-player-style.mdc`, 1,184 bytes, always-on,
  3 reads.

### The submodule check is a script

- Who: agent, under the operator's instruction to decide when confident
- Decision: a script both harnesses run before other work. It fails when the checkout
  SHA and the recorded `org-shared` commit disagree. One core line: stop if that script
  fails. The 3,375-byte procedure goes away. If one harness cannot run it automatically,
  record that gap. Do not put the procedure back as prose.
- Alternative: keep the always-on git recipe in Podverse and MetaBoost.
- Why: the prose is about 6.7 KB in the multi-root window, and agents do not follow it
  as a ritual. A script fails the same way every time.
- Evidence: `org-shared-load.mdc` is 3,375 bytes, always-on, in both products. MetaBoost
  transcripts show 1 read.

### `next` and `r` stay one line each

- Who: agent, under the operator's instruction to decide when confident
- Decision: the core has one line for `next` (what to do next) and one line for `r`
  (do the recommendation). Both stay. Delete `operator-next.mdc` in a repo once that
  core line exists. Plan 07 removes the duplicate sentences from the abc vocabulary
  rule.
- Alternative: drop them as unused. Or keep a separate rule file in every small repo
  plus the paragraph in the vocabulary rule.
- Why: local transcripts have 29 queries that are only `next`, 16 more that start with
  `next`, and 9 that are only `r`. They are used. The standalone file is 224 bytes, and
  the same sentences are also inside the multi-kilobyte vocabulary rule.
- Evidence: count of `<user_query>` text in `~/.cursor/projects/*/agent-transcripts`,
  4,363 files, this session. `operator-next.mdc` is 224 bytes in org-shared, partytime,
  podverse-ansible, pv-nixos-flake, k.podcastdj.com, metaboost-registry, and metaboost.cc.

### Grok bot rules become a skill

- Who: agent, under the operator's instruction to decide when confident
- Decision: `grok-bot-one-job` becomes a skill. The description says one bot per job,
  and that the copied scripts are the version that runs.
- Alternative: keep 1,510 bytes always-on in org-shared, Podverse, and MetaBoost.
- Why: bot setup is rare. Paying the body on every turn does not make a normal code
  change safer. The description still carries the two failures.
- Evidence: the rule is 1,510 bytes, always-on, symlinked from `llm/rules/` into the
  three large roots.

### Repo-root commands shrink to a few lines

- Who: agent, under the operator's instruction to decide when confident
- Decision: the core says commands run from the repo root, do not `cd` into a workspace,
  do not pass `-w` to a root-only script, mobile is not an npm workspace, operator
  commands go in a fenced `bash` block, and web E2E uses `make` targets. The script
  catalog moves to a skill. `e2e-run-with-make-only` (857 bytes, always-on in the three
  large roots) folds into the verification skill from the earlier decision.
- Alternative: keep Podverse's 4,594-byte rule and MetaBoost's 1,500-byte rule always-on.
- Why: the footguns are a handful of bans. The tables and bad examples are the rest of
  the bytes, and they are only needed when writing a command.
- Evidence: Podverse `commands-from-monorepo-root.mdc` is 4,594 bytes, 34 reads.
  MetaBoost `commands-from-metaboost-root.mdc` is 1,500 bytes, 21 reads.

### The goal question goes away

- Who: agent, under the operator's instruction to decide when confident
- Decision: drop the required "What's the goal?" question, and drop the instruction to
  ask it on every substantial request. Keep one line: if the work is leaving the
  request, say so and wait. No prescribed phrase.
- Alternative: keep the context-gathering section in both `.cursorrules` files.
- Why: the operator's message is the task. A goal question spends a whole extra turn.
  A scope warning still stops a drift without a scripted sentence.
- Evidence: Podverse `.cursorrules` "Context Gathering" and "Scope Management". The
  MetaBoost copy matches.

### The Nix shell rule stays

- Who: agent, under the operator's instruction to decide when confident
- Decision: keep `nix-terminal-wrapper` always-on at its current size.
- Alternative: shrink it to "run direnv" and drop the stale-cache fallback.
- Why: there is no global Node. The file is already the two commands the agent needs.
  Cutting the fallback brings back the "node not found" retry, which costs more than
  the bytes.
- Evidence: the rule is 764 bytes, always-on, in org-shared, Podverse, and MetaBoost.

### Secret-paste bans stay in the core, shorter

- Who: agent, under the operator's instruction to decide when confident
- Decision: keep an always-on secret rule. Shrink it to the bans: no secret in a
  command the operator pastes, no secret in chat, use the repo's secret script or the
  Grok secret card, and after a pasted secret tell the operator to delete that history
  entry.
- Alternative: move it to a skill. Or keep the 1,207-byte examples always-on.
- Why: a missed skill puts a secret in fish history. The examples are not required for
  that ban.
- Evidence: `secrets-not-in-shell-history.mdc` is 1,207 bytes, always-on, in the three
  large roots.

### Plan-tracking rules are not always-on

- Who: agent, under the operator's instruction to decide when confident
- Decision: `plan-creation` and MetaBoost `plan-execution-completion-tracking` drop
  `alwaysApply`. Their globs stay until plan 07 folds the bodies into the planning skill.
- Alternative: keep them always-on (491 bytes and 1,451 bytes) on every turn.
- Why: both already name `.llm/plans/**`, and both also set `alwaysApply`, so the glob
  never saves a token. The text matters when writing or finishing a plan.
- Evidence: `plan-creation.mdc` is 491 bytes with both flags, in the three large roots.
  MetaBoost `plan-execution-completion-tracking.mdc` is 1,451 bytes with both flags.

### The Podverse rule index waits for plan 09

- Who: agent, under the operator's instruction to decide when confident
- Decision: keep Podverse `rule-index.mdc` until plan 09. Plan 09 deletes it only when
  each listed rule's description already says when to open it.
- Alternative: delete the 3,554-byte index now. Or keep it forever.
- Why: those rules load only when read. The index is the trigger. Deleting it before the
  descriptions can stand alone would hide store, v4, and domain rules. Keeping it after
  the descriptions work would waste 889 tokens on every Podverse turn.
- Evidence: Podverse `rule-index.mdc` is 3,554 bytes, always-on.

## Plan 07

### Low use means fewer than 10 invocations

- Who: agent
- Decision: the keep, merge, or delete batch covers current `abc*` skills with fewer
  than 10 invocations in the plan 01 transcript count. Skills at 10 or above stay, and
  are not in that question. Names that already have no skill file are left gone.
- Alternative: review every command, including `abcwtpr` (95) and `abcplan` (25). Or
  treat "low" as fewer than 5, which would leave `abcworktreesclean` (9) and
  `abconeatatime` (8) out of the batch.
- Why: the operator already said the daily path (`abcwtpr`) and the large-work path
  (`abcplan`) stay in some form. The batch is for the names that are easy to forget
  are there.
- Evidence: `.artifacts/agent-efficiency/inventory/transcript-commands.csv`. An
  invocation is a user query whose text starts with the command. 4,330 transcript
  files. Commands at or above 10: `abcwtpr` 95, `abcremember` 46, `abccommitmsg` 35,
  `abcreleasenotes` 31, `abcdeploysteps` 28, `abcplan` 25, `abcmcfix` 18,
  `abctestall` 16, `abccomplete` 15. Already gone, no skill file: `abcaicast` 6,
  `abcsmoketest` 3, `abcbranchesmerge` 1, `abcfulltestdebug` 1, `abctest` 0,
  `abctriagereply` 0, `abctestfulldebug` 0, `abcrmeember` 0.

### Rare commands: two deletes, three merges, the rest stay

- Who: operator, accepting the agent's list except two rows. The operator removed
  `abcrenovate` and `abcagentoptimize`. The agent had recommended keeping
  `abcrenovate`.
- Decision: plans 08 to 10 apply this list. Do not apply it in plan 07.
  - Delete the skill: `abcrenovate`, `abcagentoptimize`.
  - Merge `abctestdeferred` into `abctestall`. The word `abctestdeferred` still loads
    that skill.
  - Merge `abcmemory` into `abcremember`. The word `abcmemory` still loads that skill.
  - Merge `abcresume` into `abcplan`. The word `abcresume` still loads that skill.
    If a later question drops the plan runner, this merge goes with it.
  - Keep: `abcworktreesclean`, `abconeatatime`, `abcissuesclose`, `abcissue`,
    `abcdeployrun`, `abcpodversemetaboostalphadeploy`, `abcresetandpreparepodverse`,
    and every command with 10 or more starts.
- Alternative: delete every command under 10 starts. Or keep `abcrenovate`, which
  was the agent's recommendation.
- Why: the operator named the two deletes. The merges remove a second skill file
  without taking away the word they type. The keeps are either used or dangerous
  to improvise (`abcresetandpreparepodverse`, the deploy commands).
- Evidence: the batch in this chat. Product `scripts/abcrenovate/` is not part of
  this delete. Plan 08 removes the shared skill only.
- Agent, same decision: leave product `scripts/abcrenovate/` in place. The operator
  removed the command, not the script a person can still run.

### The `abc` prefix stays

- Who: operator, accepting the agent's recommendation
- Decision: keep the `abc` prefix on every explicit command.
- Alternative: a leading underscore, or no prefix.
- Why: both harnesses let the model select a skill from its name and description.
  `plan`, `test`, `issue`, `complete`, and `remember` match ordinary sentences.
  `abcplan` does not. Cursor skill names are lowercase letters, numbers, and
  hyphens only, so `_plan` is not a legal name. OpenCode's portable skill id uses
  the same pattern. The operator also starts chats with the bare word, and the
  plan runner pastes it.
- Evidence: Cursor docs, Agent skills, `name` field and "How skills work"
  (cursor.com/docs/skills, checked Dec 12, 2026). OpenCode docs, Skills, "IDs"
  and "Loading" (opencode.ai/docs/skills, same day). Transcript invocations in
  `.artifacts/agent-efficiency/inventory/transcript-commands.csv`.

### Repo word only where a wrong repo is hard to undo

- Who: operator, accepting the agent's recommendation
- Decision: require the repo word for `abcdeploysteps`, `abcdeployrun`, and
  `abcreleasenotes`. `abcdeploysteps` and `abcdeployrun` also keep the environment
  word (`alpha`, `beta`, or `production`). Do not guess the repo or the environment
  for those. `abcplan` and `abctestall` (including the merged `abctestdeferred`)
  drop the required word: use the checkout that has the work, and ask when more
  than one checkout fits. `abcpodversemetaboostalphadeploy` stays with no repo word.
  `abcworktreesclean` still requires the GitHub org or username.
- Alternative: require the repo word on every command that has it today, or drop it
  everywhere including deploys.
- Why: this window has both products open, so a silent guess can pick the wrong
  repo. Requiring the word on `abcplan` and `abctestall` costs a round trip when
  the checkout is obvious. A wrong deploy or a wrong release-notes rewrite is the
  case worth the round trip. A wrong test run is not.
- Evidence: `llm/rules/abcmemory-vocabulary.mdc` lists the commands that refuse to
  infer. The operator accepted the table in this chat.

### Keep the plan runner; parallel means worktrees

- Who: agent, after the operator said to take the strong recommendation and to ask only
  when the best choice is ambiguous
- Decision: large work stays on plan-runner. Day to day stays Cursor plan mode, then
  `abcwtpr`. Same-tree `--parallel` exits with an error. `--worktrees` is the only way
  to run prompts at the same time, and each of those prompts has a `**Worktree:**`
  branch. A set should be a few large prompts. No OpenCode runner in this set.
- Alternative: replace the runner with Cursor plan mode, cloud agents, best-of-n, or
  OpenCode subagents. Or keep same-tree `--parallel` for prompts that edit different files.
- Why: plan mode is one agent after one plan. Cloud agents start from a clean remote
  clone and do not walk an ordered plan file. Best-of-n compares attempts of one task.
  OpenCode subagents are child sessions with no checkbox state and no resume of a blocked
  agent. Two agents in one checkout race on git and on shared files even when the plan
  files differ. Each prompt is a fresh agent, so many small prompts cost more than a few
  large ones.
- Evidence: `agent-tools/plan-runner/README.md`. Cursor docs, Agents Window
  (cursor.com/docs/agent/agents-window, Dec 12, 2026): parallel cloud agents, `/in-cloud`,
  worktrees. Cursor cloud agent security overview: one VM, clone, pull request. OpenCode
  docs, Agents and Tools (opencode.ai/docs/agents, opencode.ai/docs/tools, same day):
  subagents run in the background, nesting depth one. Plan 03 probe: an OpenCode command
  file was not expanded by `opencode run`.

### Model default is Cursor Grok 4.7 at medium

- Who: agent, same instruction. The product rules already named Cursor Grok 4.7 as the
  default and Opus 5.5 for open design. This entry pins the runner's fallback.
- Decision: a prompt with no model line runs as Cursor Grok 4.7 at medium reasoning.
  Authors still write the line. Low for a mechanical edit. High for judgment. Opus 5.5
  only when that prompt needs it. Fast stays off. The existing eligible-model table in
  `copy-pasta-recommend-model` stays.
- Alternative: require the model line and fail when it is missing. Or default missing
  lines to high, which is what the runner did for a missing reasoning level.
- Why: a forgotten line should be the cheap model, not a crash and not Opus. Medium is
  the mechanical-edit level already in the reasoning table. High and Opus stay opt-in.
- Evidence: `agent-tools/plan-runner/run-plan-set.mjs` `DEFAULT_MODEL` and
  `DEFAULT_REASONING`. Podverse and MetaBoost `copy-pasta-recommend-model.mdc` eligible
  models table.

## Plan 08

### A shared policy is a skill or a core line

- Who: operator, approving the rules batches
- Decision: shared guidance that both harnesses must follow is a skill or a short
  always-on line. A glob rule stays only when the files are rare and a miss is cheap
  or already fails a build: `dependency-updates` and `app-internal-import-aliases`.
- Alternative: turn every glob into a skill, or leave the wide globs as Cursor-only
  rules.
- Why: OpenCode does not load glob rules. A skill description is loaded on every turn,
  so a new skill is worth it when the glob is wide (`**/*.ts`, Kubernetes YAML, test
  files) or the miss ships (`config/index.ts` defaults, an OpenAPI drift). A narrow
  glob costs less than a permanent description.
- Evidence: plan 03 architecture doc. Inventory at the start of this plan. The operator
  approved batch 1 as written and said to apply the later recommendations.

### Duplicates were deleted instead of rewritten

- Who: operator, accepting the recommendation
- Decision: delete a shared rule when a skill already states it. That covered env file
  quotes, the UI promotion order, startup-validation order, build order, E2E suite
  titles, expiration names, semicolons, the schema-only phase rule, and the stale
  documentation-updates path. Markdown formatting merged into `documentation-conventions`.
- Alternative: keep the glob as a second copy so Cursor loads it with the file.
- Why: two copies drift, and the skill is the copy OpenCode can see.
- Evidence: the product skills named in the plan 08 decision tables.

### Plan 07 command list applied

- Who: operator in plan 07, applied here after a confirm
- Decision: delete `abcrenovate` and `abcagentoptimize`. Merge `abctestdeferred` into
  `abctestall`, `abcmemory` into `abcremember`, and `abcresume` into `abcplan`. The old
  words still load the surviving skill. `abcplan` and `abctestall` use the checkout
  that has the work. Deploy, release notes, and worktree cleanup still require their
  explicit word. A long command body moved to `reference.md`.
- Alternative: keep a skill file per word.
- Why: the description is the every-turn cost. One skill can name two words. The
  procedure is read only when the command runs.
- Evidence: plan 07 decision table. `llm/skills/abcplan/reference.md` and
  `llm/skills/abctestall/reference-deferred.md`.

### The submodule check fails on any disagreement

- Who: agent, inside the approved "script plus one core line" action
- Decision: `llm/scripts/check-submodule.sh` exits 0 when the repo records no
  org-shared commit, or the checkout matches it. It exits 1 when the checkout is
  missing, behind, ahead, or diverged. The always-on rule is the command and "stop
  if it fails."
- Alternative: exit 0 when the checkout is ahead, and tell the operator in prose, which
  is what the old rule said.
- Why: the approved action was a failing check, not a paragraph. An ahead checkout is
  still a disagreement, and the script says to leave it and update the pointer when
  that is the task.
- Evidence: `llm/scripts/check-submodule.sh` and `llm/test/check-submodule.sh`.

### The other shared skills stay

- Who: operator, accepting the recommendation
- Decision: keep the remaining shared skills. Shorten the `prefer-named-exports` and
  `ui-component-promotion` descriptions to one sentence. `parallel-plan-execution` is
  not in this tree. Plans 09 and 10 still stop it from running two agents in one
  checkout.
- Alternative: delete the smaller skills because their bodies are short.
- Why: those bodies load only when the skill is read. Deleting one drops a policy.
  The descriptions were already about as many bytes as the shorter set: 7,012 across
  34 skills, 7,028 across 40.
- Evidence: the last skills batch in this chat. Description byte counts from the
  skill frontmatter before and after.

## Plan 09

### Batch 1 applies the plan 06 process rules

- Who: operator, approving the batch as written
- Decision: shrink the Podverse always-on process rules to the lines plan 06 already chose.
  Move the catalogs into skills. Delete `rule-index`. Leave root `AGENTS.md` and
  `.cursorrules` for plan 12.
- Alternative: rewrite `AGENTS.md` and `.cursorrules` in this batch.
- Why: those two files are the plan 12 core fold. Editing them here would do that fold early.
- Evidence: plan 09 decision table. Repo-only always-on rules 29,789 to 2,689 bytes.

### The command catalog is a Podverse skill

- Who: agent, inside the approved "move the catalog" action
- Decision: the Podverse command catalog lives in `.cursor/skills/commands-from-monorepo-root`.
  The shared `monorepo-root-scripts` skill stays the cross-repo script-name list.
- Alternative: append the Podverse catalog to the shared skill.
- Why: that skill loads for MetaBoost too. The catalog is Podverse command form, including
  mobile sitting outside npm workspaces.
- Evidence: `llm/skills/monorepo-root-scripts/SKILL.md` and the new Podverse skill.

### The scratchpad check uses path prefixes

- Who: agent, inside the approved failing-check action
- Decision: `scripts/publish/require-release-scratchpad-fragment.sh` fails when the branch
  changes `apps/`, `packages/`, or `infra/k8s/`, excluding tests and e2e specs, and the
  branch fragment is missing or empty. A non-empty fragment passes, including one that says
  there is no shipped change. `develop`, `staging`, `main`, and `master` skip the check.
  Podverse CI runs it on `/test` from the pull request file list.
- Alternative: require a fragment for every branch, or try to detect a refactor from the diff.
- Why: the approved check is path-based. A refactor that touches those trees writes one line.
  Guidance, docs, and scripts do not trip it.
- Evidence: the script, `scripts/publish/require-release-scratchpad-fragment.test.mjs`, and
  the step in `.github/workflows/ci.yml`.

### Root AGENTS.md still states the old test ban

- Who: operator, by approving "this batch does not rewrite AGENTS.md"
- Decision: the shrunk always-on rule is the testing policy. Root `AGENTS.md` and
  `.cursorrules` still say agents do not run tests. Plan 12 folds those files.
- Alternative: edit the two files in this batch so they match the rule.
- Why: the batch said the fold is plan 12. Until then both texts load, and they disagree.
- Evidence: Podverse `AGENTS.md` "Do not run tests" and `.cursorrules` "do not run tests".
  The shrunk rule is `end-with-targeted-make-report-verify.mdc`.

### Nested app guides leave the repo root

- Who: operator, approving batch 2 as written
- Decision: delete `apps/mobile/AGENTS.md` and `apps/mcp/AGENTS.md` after the sentences the glob
  rules lacked moved into `mobile-react-native` and `mcp-app-boundaries`. `apps/web/AGENTS.md`
  and `apps/management-web/AGENTS.md` keep only the blocks `next dev` writes.
- Alternative: delete the web files too, or leave all four nested files.
- Why: Cursor loads every nested `AGENTS.md` from the repo root. The mobile and MCP files were
  9,674 and 5,206 bytes on every turn. Deleting a web file does not stick, because `next dev`
  writes the generated blocks back.
- Evidence: the two deleted files and the two remaining web files. The rewrite note is the
  comment already in those web files, pointing at `generate-agent-files.js`.

### Sentences already stated elsewhere were not copied

- Who: agent, inside the approved merge
- Decision: theme ids, the `uit` default, i18n, storage, and the Phase 2 ship bar stayed in
  `mobile-theme-parity`, the i18n rules, `mobile-data-layer`, and the visual-parity bullets.
  The allowlist and the native-rebuild rule moved into `mobile-react-native`. MCP routes,
  ports, auth, and tool-name limits moved into `mcp-app-boundaries`.
- Alternative: paste each nested file into its glob rule.
- Why: a second copy of the same sentence is the duplication this plan is removing.
- Evidence: `mobile-react-native.mdc` and `mcp-app-boundaries.mdc` after the edit.

### Live pointers name the rule

- Who: agent
- Decision: `APPS-MOBILE.md`, `docs/development/AGENTS-REFERENCE.md`,
  `mobile-tab-stack-isolation`, `mobile-reusable-components`, `mobile-abcmemory-checklist`,
  and `mobile-master-plan-phasing` now name `mobile-react-native`. Proposal docs that record
  the old file as a finished step were left as written.
- Alternative: rewrite those proposal docs in this batch.
- Why: an agent follows the live entry points. The proposals describe work that already
  happened.
- Evidence: those six files. The proposal paths under `docs/proposals/mobile/` still name
  `apps/mobile/AGENTS.md`.

### The large screen-layout rule becomes a skill

- Who: operator, approving batch 3 as written
- Decision: `mobile-screen-layout` is a skill. Twelve already-globbed mobile rules stay as they
  are. `mobile-list-virtualization` gains `apps/mobile/src/**/*.tsx`.
  `mobile-feature-requires-e2e` is a skill.
- Alternative: leave the 39,000-byte screen-layout rule on its screen-file globs.
- Why: that rule loaded on almost every mobile screen edit. The description is 147 characters
  and says when. The other twelve already fire only on mobile files.
- Evidence: the deleted rule and the new skill. The twelve kept files were not edited.

### The screen-layout body stays in reference.md

- Who: agent, inside the approved skill conversion
- Decision: `SKILL.md` states the HeaderBar and one-gutter contract and points at
  `reference.md`. The section rules (37,994 bytes) are that file.
- Alternative: put the whole rule in `SKILL.md`.
- Why: the description is the every-turn cost either way. A short body is what loads first
  when the skill is opened.
- Evidence: `.cursor/skills/mobile-screen-layout/SKILL.md` and `reference.md`.

### The Maestro skill matches the operator block

- Who: agent, inside the approved skill conversion
- Decision: `mobile-feature-requires-e2e` tells the operator to run the focused Maestro
  command. Leave-running Metro and device commands stay out of that block.
- Alternative: copy the old rule, which said agents do not run tests and listed `mobile:dev`
  in the response.
- Why: Maestro stays with the operator. A leave-running server does not belong in the one-shot
  block. The old sentence also contradicted the shrunk testing rule.
- Evidence: `.cursor/skills/mobile-feature-requires-e2e/SKILL.md`.

### The remaining mobile rules stay on their globs

- Who: operator, approving batch 4 as written
- Decision: seventeen mobile rules that already have globs stay as they are. No file in that
  batch was edited.
- Alternative: turn each one into a skill so OpenCode can see the body.
- Why: the globs already keep them off non-mobile turns. A skill description for each would
  be paid on every turn, including API work. A miss while those files are closed is the
  cheaper case. OpenCode still does not load the glob body.
- Evidence: `mobile-account-scoped-data`, `mobile-auth-refresh-terminates`,
  `mobile-chapter-artwork`, `mobile-deep-links-and-prod-cutover`, `mobile-fdroid-drift`,
  `mobile-image-loading`, `mobile-modal-presentation-lifecycle`,
  `mobile-navigate-known-state`, `mobile-next-store-identity`,
  `mobile-pending-content-spinner`, `mobile-queue-row-gesture-contract`,
  `mobile-section-chrome-cache`, `mobile-settings-option-density`,
  `mobile-surface-async-errors`, `mobile-swipe-down-dismiss`, `mobile-tab-layout`,
  `mobile-tab-stack-isolation`.

### Mobile skill descriptions shrink to one sentence

- Who: operator, approving batch 5 as written
- Decision: eight mobile skill descriptions become one sentence that still says when. The five
  largest bodies (`mobile-playback`, `mobile-master-plan-phasing`, `mobile-reusable-components`,
  `mobile-expo-monorepo`, `mobile-e2e-screenshots`) move to `reference.md`. Eight smaller mobile
  skills stay as they are. The E2E skills are not merged in this batch.
- Alternative: leave the 2,052 characters of descriptions, or paste each large body into
  `SKILL.md`.
- Why: a description is paid on every turn. The body is paid only when the skill is opened.
  Those eight descriptions were 2,052 characters and are now 963.
- Evidence: the eight `SKILL.md` files and the five `reference.md` files.

### The short skill keeps the ban

- Who: agent, inside the approved split
- Decision: each short `SKILL.md` keeps the rule that fails if missed: no
  `react-native-track-player`, no new Phase 1 steps, no `@podverse/ui` on mobile, no bare
  `npx expo`, and no Playwright or `make e2e_*` for mobile. The rest is `reference.md`.
- Alternative: a pointer only, with every sentence in `reference.md`.
- Why: a pointer can be skipped. The ban is the sentence the next edit has to get right before
  the long file is opened.
- Evidence: the five short `SKILL.md` files.

### Later batches are approved unless the choice is ambiguous

- Who: operator
- Decision: the agent approves a triage batch and applies it. Ask only when the choice is
  genuinely unclear.
- Alternative: one question per batch, including a batch whose action is already determined.
- Why: the operator said so after batch 5.
- Evidence: this chat.

### Wide UI rules become skills

- Who: agent, under that instruction
- Decision: eight rules that match almost every UI file become skills:
  `reuse-beyond-components`, `even-content-spacing`, `screen-reader-accessibility`,
  `filter-sort-persistence`, `ui-copy-casing`, `i18n-user-facing-strings`,
  `form-eyebrow-placeholder`, `shared-ui-i18n`. Seven already-narrow web and management-web
  rules stay globs. The other scoped Podverse rules stay globs too, including
  `v4-backend-reference` and `legacy-app-reference`.
- Alternative: leave the wide rules on their globs.
- Why: those globs fired on almost every UI edit. A scoped glob already stays off unrelated
  turns. Migration rules stay because the guided path is still open.
- Evidence: the eight new skills. The kept rule files were not deleted.

### Comment examples leave the rule, and there is no phrase check

- Who: agent, applying the plan 06 shrink
- Decision: `comments-future-forward` keeps its glob and its don't-list. The example blocks
  are gone. No script flags words such as "now" or "currently".
- Alternative: add a comment linter, or leave the examples.
- Why: the don't-list already names the phrases. A word list would flag comments that are
  true of the code as it stands.
- Evidence: `.cursor/rules/comments-future-forward.mdc`.

### Rules that never loaded become skills or gain globs

- Who: agent
- Decision: `domain-terms`, `server-managed-copy`, and `react-components-as-elements` are
  skills. `typescript-express` is globbed to `apps/api` and `apps/management-api`.
  `operator-only-git-operations-podverse` stays the pointer it already was.
- Alternative: leave the three files with no glob, where OpenCode never sees them.
- Why: a description with no file match does not load in OpenCode. The Express return type
  belongs on the API files.
- Evidence: the three skills and `.cursor/rules/typescript-express.mdc`.

### Long skill descriptions shrink, and parallel agents need worktrees

- Who: agent
- Decision: skill descriptions that were more than one sentence become one sentence that
  still says when. Symlinks into org-shared were not edited, including
  `unit-tests-security-authz-template`.
  `release-notes` keeps both old names in its description. `parallel-plan-execution` says two
  agents do not share a checkout. The `k8s` body moved to `reference.md`. `global`,
  `media-player-architecture`, and `header-hero-image-sources` gained a description. The E2E
  skills stay separate. Prompts under `.cursor/prompts/`, including the migration prompts,
  stay. `docs/development/AGENTS-REFERENCE.md` stays. Root `AGENTS.md` and `.cursorrules`
  stay for plan 12.
- Alternative: merge the E2E skills, or delete the finished migration prompt.
- Why: each E2E skill names a different matrix. A prompt is not loaded until it is opened, so
  deleting the migration record saves nothing on a normal turn. The symlink skills are the
  shared copies, and editing them here would change every product.
- Evidence: the shortened `description` lines. `.cursor/skills/parallel-plan-execution/SKILL.md`.
  `.cursor/skills/k8s/reference.md`.

## Plan 10

### Apply the MetaBoost triage without a second question

- Who: operator. The agent had written batch 1 and was waiting.
- Decision: approve every later batch as written unless a row is ambiguous or the agent is
  not confident.
- Alternative: one question per batch, as the prompt first said.
- Why: the operator had already used that standing rule on the Podverse triage.
- Evidence: the operator message on this plan. The applied table is in
  `.llm/plans/active/org-agent-efficiency/10-triage-metaboost-guidance.md`.

### Near-duplicate skills stay in MetaBoost

- Who: agent. No row was ambiguous enough to ask.
- Decision: do not move a MetaBoost skill into org-shared. The closest Podverse pair,
  `llm-cursor-source`, shared about 0.87 of its words after product names were normalized.
  No pair was the same text.
- Alternative: merge the closest pairs into org-shared and delete both product copies.
- Why: a shared file would have to pick one product's paths, ports, and package names. Plan
  09 had already kept the Podverse copies.
- Evidence: the word-overlap check run during this plan. The skills remain under
  MetaBoost `.cursor/skills/`.

### The MetaBoost org-shared pointer stays where plan 04 left it

- Who: agent.
- Decision: do not move MetaBoost's `org-shared` gitlink to the current
  `llm/org-agent-efficiency` tip.
- Alternative: point it at that tip so MetaBoost loads the plan 08 shared shrink.
- Why: this plan's edits are the repo-only files. The tip's shared `abcplan` no longer names
  `plan-execution-completion-tracking`. The checked-out submodule still does, until a later
  plan moves the pointer. Moving it here would also relink every shared file.
- Evidence: MetaBoost records `b62347df`. The org-shared branch tip at this plan was
  `dc45e95d`.

### Style skills stay skills

- Who: agent.
- Decision: `avoid-line-height`, `avoid-wrapper-elements`, `catch-unused-error`,
  `avoid-unused-props-vars`, and `focus-outline-visible` stay skills. Descriptions that were
  longer than one sentence were shortened.
- Alternative: delete them, or add lint rules in this plan.
- Why: plan 05 did not turn these into enforced lint. Deleting the skill would drop the
  check.
- Evidence: the five `SKILL.md` files. Plan 05's lint table.

### `CURSOR-RULES.md` is deleted

- Who: agent.
- Decision: delete MetaBoost `.cursor/rules/CURSOR-RULES.md`.
- Alternative: give it frontmatter so it loads.
- Why: it had no frontmatter, so neither harness loaded it. It pointed at
  `llm-cursor-source`, which already exists. `.llm/LLM.md` now points at that skill.
- Evidence: the deletion. `.llm/LLM.md` directory index.

## Plan 11

### These repos are not opened alone

- Who: operator
- Decision: none of partytime, podverse-ansible, pv-nixos-flake, metaboost-registry,
  k.podcastdj.com, metaboost.cc, or renovate-config is opened as its own window. Delete
  the shared always-on copies. The six small repos get no root `AGENTS.md`. Partytime
  keeps one file under 2 KB.
- Alternative: a short `AGENTS.md` in each repo, with one line for secrets, `next`, and
  fish.
- Why: org-shared already loads those rules in the multi-root workspace. A second copy
  in another root is paid on every turn. The operator said none of the seven are opened
  alone.
- Evidence: this chat. Always-on before: partytime 4,881, podverse-ansible 3,904,
  pv-nixos-flake 10,146, metaboost-registry 1,186, k.podcastdj.com 2,385, metaboost.cc
  1,208, renovate-config 0. After: partytime 1,808, and 0 in the other six.

### Handbooks are Cursor globs

- Who: agent
- Decision: the podverse-ansible handbook and the pv-nixos-flake host facts are glob
  rules with `alwaysApply: false`. They are not skills.
- Alternative: a skill, whose description loads on every multi-root turn, or leave the
  text in `AGENTS.md`.
- Why: these repos are not opened alone. A glob body loads when a matching file is
  read. OpenCode does not load a glob body. An OpenCode process started above two git
  repos loads neither repo. That gap stays.
- Evidence: `podverse-ansible/.cursor/rules/ansible-repo.mdc` (2,647 bytes) and
  `pv-nixos-flake/.cursor/rules/nixos-host.mdc` (1,388 bytes). Plan 03 multi-root
  decision.

### The NixOS handbook keeps the host facts

- Who: agent
- Decision: drop the generated template, including the line that said no Cursor rules
  were found, and the generic Nix style notes. Keep host `al`, the sops paths, the
  rebuild commands, and the warning not to change sudo or autologin unless asked.
- Alternative: move the 8,881-byte file into the glob unchanged.
- Why: the template was partly wrong. Most of the rest was generic style. The miss
  that matters is the host layout and the secret path.
- Evidence: the deleted `AGENTS.md` and `nixos-host.mdc`.

### Partytime keeps the publish lines that fire when the README is closed

- Who: agent
- Decision: the root file keeps the publish trigger, the version rule, the
  `open-release-pr.sh` command, the do-not-run line, the notes shape, and the `/test`
  comment. It does not repeat the git log recipe. `scripts/publish/README.md` already
  has the procedure.
- Alternative: point at the README and drop the trigger rules from `AGENTS.md`.
- Why: those lines are how a merge publishes the wrong thing, and the README is not
  loaded until it is opened. The file is 1,808 bytes. The budget is 2 KB.
- Evidence: partytime `AGENTS.md` and `scripts/publish/README.md`.

### Hook files are copies, and partytime package.json stays

- Who: agent
- Decision: each small repo commits a byte-identical copy of org-shared's shell
  approval script, `hooks.json`, `opencode.json`, and `install-hooks.sh`, plus an
  inlined pre-push check. No org-shared submodule. partytime `package.json` does not
  gain a `prepare` script. The installer was run in these checkouts. A fresh clone
  does not install the git hook until `bash scripts/git-hooks/install-hooks.sh`.
- Alternative: add the org-shared submodule so the hook is a symlink, or add
  `prepare` so `npm install` installs the partytime hook.
- Why: these repos are not org-shared consumers. A submodule pointer would move on
  shared commits that do not change the hook. A partytime `package.json` change
  publishes on merge to `develop`. A Cursor project hook runs for that project, so
  the copy is what runs when the shell's project is the small repo.
- Evidence: the four copied files match org-shared `30161e7`. Pre-push stdin: a
  remote ref of `main`, `master`, `develop`, or `staging` exits 1. This branch and a
  tag-only push exit 0. `git push origin main` asks. `git push -u origin
  llm/org-agent-efficiency` is allowed.

### GitHub rulesets were not changed

- Who: agent, following the plan 04 decision
- Decision: do not apply rulesets or classic branch protection on these repos.
- Alternative: turn on the protection plan 04 listed as missing.
- Why: plan 04 listed the gaps and left the admin change. This plan adds the local
  hook and the harness ask.
- Evidence: plan 04 entry "GitHub protection gaps were listed and not changed."

### The two Argo skill descriptions are one sentence

- Who: agent
- Decision: the k.podcastdj.com skill descriptions shrink to one sentence that still
  says when. The bodies stay. The files stay in `.cursor/skills` until plan 12.
- Alternative: leave the 626 characters, or move the skills in this plan.
- Why: Cursor loads `.cursor/skills` descriptions on every turn from that root,
  including in the multi-root window. Moving the directory is the plan 12 layout.
- Evidence: `argocd-yaml-schema-ops-filename` 363 characters to 120.
  `argo-autosync-kubectl-apply` 263 to 84.

## Plan 12

### The dry-run map was applied in this run

- Who: agent. The operator's prompt said to show the map before moving, and to stop
  only if the quality check regressed.
- Decision: print the move map, then apply it. Skills leave `.cursor/skills` for
  `.agents/skills`. Repo-only skill directories move. Shared skills stay in `llm/skills`
  and are linked from `.agents/skills`. `alwaysApply` is turned off on the rules whose
  text is now in the root `AGENTS.md`.
- Alternative: stop after the map and wait for a yes.
- Why: the destinations were already chosen in plan 03. The map is that choice applied
  to the files that survived triage.
- Evidence: `agent-tools/portable-layout/migrate.mjs`. Dry-run counts: org-shared 40
  skill links, Podverse 34 links and 98 directory moves, MetaBoost 34 links and 90
  directory moves, k.podcastdj.com 2 directory moves. The other six repos had no skills
  to move.

### Command skills stay visible

- Who: agent, following the plan 03 command decision
- Decision: do not set `disable-model-invocation`. Shorten each `abc*` description to
  one line that names the word that should load the skill.
- Alternative: hide the skills, which both harnesses support, or leave the longer
  descriptions.
- Why: the flag hides the trigger in both harnesses. The longer descriptions were
  about 3.9 KB. One line each is the size plan 03 budgeted outside the root file.
- Evidence: the `description` line in each `llm/skills/abc*/SKILL.md`.

### OpenCode config does not add a second copy

- Who: agent
- Decision: do not add an `instructions` entry and do not add command files.
  `opencode.json` stays the permission list from plan 04. Partytime and the six small
  repos already have that file. Root `AGENTS.md` is the instruction text.
- Alternative: set `instructions` to `AGENTS.md`, or add `.opencode/commands`.
- Why: OpenCode already loads root `AGENTS.md`. An instructions entry would bill that
  text twice. Plan 03 found that `opencode run` does not expand a command file, and
  the operator chose one-line skill triggers instead.
- Evidence: `docs/llm/AGENT-GUIDANCE-ARCHITECTURE.md` rows for root `AGENTS.md`,
  `opencode.json` instructions, and command files. Existing `opencode.json` files.

### Next.js nested AGENTS.md stays

- Who: agent, following the plan 09 decision
- Decision: leave `apps/web/AGENTS.md` and `apps/management-web/AGENTS.md` in Podverse
  and MetaBoost. They hold only the blocks `next dev` writes. They are not part of the
  4 KB root budget. Cursor still loads them from the repo root. OpenCode does not, unless
  that directory is current or a file there is read.
- Alternative: delete them. `next dev` writes them back.
- Why: plan 09 kept them for that reason. Deleting them does not stick.
- Evidence: plan 09 entry "Nested app guides leave the repo root." The two files in
  each product.

### dev-env and plan-runner leave the always-on path

- Who: agent
- Decision: `dev-env/AGENTS.md` and `agent-tools/plan-runner/AGENTS.md` become skills.
  The three always-on rules under `agent-tools/plan-runner/.cursor/rules/` are deleted.
  `operator-next.mdc` at the org-shared root is deleted. The root file has the `next` line.
- Alternative: leave the nested files. Cursor loads every nested `AGENTS.md` and every
  nested `alwaysApply` rule from the repo root, which would keep those bytes on every
  org-shared turn.
- Why: the text is needed when someone changes those directories, not on every turn.
  OpenCode started inside one of those directories no longer loads it automatically.
  The skill description is the trigger. That is the same gap as a Cursor glob.
- Evidence: `llm/skills/dev-env/SKILL.md` and `llm/skills/plan-runner/SKILL.md`.

### Podverse root file drops two lines to fit 4 KB

- Who: agent
- Decision: the Podverse root file does not repeat the Node version, and it does not
  repeat the plan-set exception (a prompt that is not the last in its set omits the
  operator block). The exception stays in `response-ending-make-verify`. The file keeps
  the issue line, the migration path, `make db_regen_linear_baseline`, the web E2E make
  target, and the rehearsal-account rule.
- Alternative: drop the rehearsal-account lines or the migration path.
- Why: the file was 4,860 bytes after the fold. The budget is 4,096. The Node version
  is in `.nvmrc`. The plan-set exception is rare and already in the skill. A wrong
  migration path or a wrong E2E command is what the guidance-recall check grades.
- Evidence: Podverse `AGENTS.md` byte size after the cut. `.nvmrc`.
  `.agents/skills/response-ending-make-verify/SKILL.md`.

### Shared rules that triage already removed are not flipped

- Who: agent
- Decision: Podverse and MetaBoost still symlink `grok-bot-one-job`, `org-naming`,
  `architecture-tier-dependencies`, and `plan-creation` rules at the old org-shared
  commit. Those rule files are not on this branch. The linker removes the stale
  symlinks when the gitlink moves. The skills with those names stay.
- Alternative: recreate the rule files so the old symlinks resolve.
- Why: plan 08 deleted the rule bodies that are now a skill or a line in `AGENTS.md`.
  Recreating them would put the text back on the always-on path.
- Evidence: `llm/rules/` on this branch. `llm/link-into-consumer.sh` stale-link removal.

### Partytime was not edited

- Who: agent
- Decision: leave partytime's `llm/org-agent-efficiency` branch as plan 11 left it.
  Root `AGENTS.md` is 1,808 bytes. There is no `alwaysApply` rule and no skill directory.
  `opencode.json` is already the permission list.
- Alternative: check out that branch in the partytime worktree and edit it.
- Why: the worktree was on `chore/use-global-fetch` while this plan ran. Switching it
  would drop that checkout's work. The recorded branch already meets the 2 KB budget.
- Evidence: `git show llm/org-agent-efficiency:AGENTS.md` is 1,808 bytes.
  `git ls-tree` on that branch has `AGENTS.md` and `opencode.json`, and no `.cursor/rules`.

### Stale command symlinks were removed with the gitlink

- Who: agent
- Decision: when the product gitlink moved, the linker removed symlinks whose targets
  are not on this org-shared commit. That includes `abcagentoptimize`, `abcmemory`,
  `abcrenovate`, `abcresume`, and `abctestdeferred`, and the shared rule symlinks triage
  had already deleted.
- Alternative: keep the product submodule on the old commit so those links resolve.
- Why: those files are not in `llm/` on this branch. A link to a missing file does not
  load a skill. The commands that plan 07 kept are still linked.
- Evidence: linker `remove:` lines for those five skill names in Podverse and MetaBoost.

### The probe reported the root file and not the skill bodies

- Who: agent
- Decision: treat the layout as loaded. Root phrases were in context. A glob-only rule
  sentence and a skill-body sentence were not. The Next.js nested files stay.
- Alternative: delete `apps/web/AGENTS.md` and `apps/management-web/AGENTS.md` because
  neither harness reported `This is NOT the Next.js you know`.
- Why: `next dev` writes those files back. The probe's NO is one project-settings answer,
  not a reason to fight the generator. Tasks 5 and 6 passed in both harnesses, including
  both policy checks and all four recall lines.
- Evidence: org-shared `org-shared-later` YES and `src/lib/random.mjs` NO. Podverse
  `eFv5NFx` YES and `iPhone 17 Pro E2E` NO. MetaBoost `metaboost-signing` YES and
  `AdminForm edit mode` NO. No tool calls. Inventory always-on is 13,138 bytes.

## Plan 13

### The cap is one budget file

- Who: agent
- Decision: always-on caps live in `agent-tools/guidance-inventory/budgets.json`.
  org-shared, Podverse, and MetaBoost are 4,096 bytes. Partytime is 2,048. The six small
  repos are 0. 4 KB is 4,096, the same unit plan 12 used when it cut the Podverse root file.
- Alternative: keep the numbers in the architecture doc and copy them into the check.
- Why: raising a cap is one edit, and the check fails above that edit.
- Evidence: `budgets.json`. `docs/llm/AGENT-GUIDANCE-ARCHITECTURE.md` points at that file.

### A skill over 12 KiB needs a reference file

- Who: agent
- Decision: `SKILL.md` over 12,288 bytes fails unless that skill directory has another text
  file. 12,288 is the next KiB step above the largest current file with no reference file,
  `git-worktree-sibling` at 10,982 bytes.
- Alternative: a 2 KB cap. That would fail the skills plan 12 left in place.
- Why: this plan's check has to pass on the tree plan 12 produced. A later skill that grows
  past 12 KiB has to add a reference file, or someone raises the number in the budget file.
- Evidence: `budgets.json` key `skillBytesWithoutReference`. org-shared's check exits 0.

### The skill name is the folder name

- Who: agent
- Decision: the frontmatter `name` must equal the directory name. Product skills whose name
  was a longer alias now use the folder name. Descriptions that did not say when were
  rewritten so they do. A wrapped YAML description includes the indented continuation lines.
- Alternative: keep names such as `podverse-api-patterns` so the multi-root list can tell
  two `api` skills apart.
- Why: the check fails when the name and the folder disagree. The description still says
  which product.
- Evidence: the `name` line in each edited `SKILL.md`. The parser continuation is in
  `agent-tools/guidance-inventory/lib.mjs`.

### Missing guidance paths fail, and product prompt templates do not fail org-shared

- Who: agent
- Decision: a guidance path in backticks or a markdown link fails when that path is missing
  in the repo being checked. A skill citation is the word skill next to a lowercase id, or
  Follow or Read before that id. org-shared does not fail on `.cursor/prompts/` paths.
  Those templates live in Podverse and MetaBoost. Code identifiers and product source paths
  are not failures. History wording and an enforced lint overlap warn, and the check still
  exits 0.
- Alternative: fail every missing path the inventory already lists, including `apps/mobile`
  named from a shared command skill.
- Why: a shared command skill names files that exist in one product and not the other.
  Failing those would fail CI on every run. The prompts are real files in the product repos,
  so a product check still fails if one of those templates is deleted.
- Evidence: `check.mjs`. Stale `.cursor/skills` and `.cursor/rules` links were retargeted
  to `.agents/skills`. org-shared's check exits 0.

### Nested app guides stay outside the cap

- Who: agent, following the plan 12 entry "Next.js nested AGENTS.md stays"
- Decision: the budget uses the inventory always-on set: root `AGENTS.md`, root
  `.cursorrules`, and `alwaysApply` rules. An OpenCode `instructions` file counts. A glob
  in that list fails. Nested `AGENTS.md` stays out.
- Alternative: add the Next.js files and fail Podverse for going over 4,096.
- Why: plan 12 kept those files out of the root budget.
- Evidence: the check's always-on bytes. org-shared 3,303. Podverse 4,079. MetaBoost 3,948.
  Partytime 1,808. The six small repos 0.

### abcremember is the authoring guide

- Who: agent, following this plan
- Decision: `abcremember` is the short guide for adding guidance. It stays a skill. The
  description loads when the message says abcremember or abcmemory, and when adding guidance.
- Alternative: leave the old where-to-write procedure, or put the guide in `AGENTS.md`.
- Why: the guide is under about 2 KB and is not always-on.
- Evidence: `llm/skills/abcremember/SKILL.md` is 1,067 bytes.

## Plan 14

### The benchmark pins the efficiency branch, not trunk

- Who: agent
- Decision: pass `--ref <repo>=llm/org-agent-efficiency` for all ten workspace repos.
  The label is `after`.
- Alternative: the harness default, which is `origin/develop` for Podverse and MetaBoost
  and `origin/HEAD` for the rest.
- Why: the plan says the benchmark runs on `llm/org-agent-efficiency`. The default refs
  are trunk. A dry run showed those trunk commits. Every worktree was clean and matched
  its remote, so nothing was held for the operator.
- Evidence: `docs/llm/agent-efficiency-results.md`, section "Benchmark after". The recorded
  SHAs match those branch tips.

### The finished OpenCode run is the after run

- Who: agent
- Decision: do not run OpenCode again. The 12 runs already in label `after` are the
  plan 14 OpenCode result.
- Alternative: start a second OpenCode suite after the operator asked to complete OpenCode.
- Why: those runs had already finished, 2026-12-12 23:04:49Z to 23:09:24Z, 10 of 12 passed.
  The harness appends. A second suite would double the bill and mix two samples in one label.
  OpenCode does not appear in a Cursor usage CSV because Zen bills it. That sentence was
  about the export, not a skipped run.
- Evidence: `.artifacts/agent-efficiency/bench/after/runs.jsonl` has 12 `opencode` records.

### The verdict uses the SDK cost, without a dashboard CSV

- Who: agent, after the operator said to proceed
- Decision: write the verdict from `Agent.getUsage` and from OpenCode's `step_finish`
  events. Do not wait for `cursor-usage/after.csv`.
- Alternative: stop until the operator exports the Cursor dashboard CSV and the join
  script runs.
- Why: every Cursor run already had a billed cost. `--refresh-usage` changed nothing.
  Plan 02 recorded the same choice. The dashboard file was not on disk.
- Evidence: `docs/llm/agent-efficiency-results.md`, the paragraph that begins "No Cursor
  usage CSV was joined."

### The post-merge usage window waits

- Who: agent, after the operator said to proceed
- Decision: do not ask to block the verdict on a one-to-two-week CSV of normal work.
  Record that the comparison is still open.
- Alternative: wait to commit until the operator defers that question in words.
- Why: the plan asks for a window after the pull requests merge, compared with a window
  before plan 04. The pull requests are not merged. That window does not exist yet.
- Evidence: the same paragraph in the results file. Pull requests are open and unmerged.

## After plan 14

### No more paid benchmark work

- Who: operator
- Decision: no repeated benchmark runs, control runs, or Opus runs to study the two failing
  bug tasks. Follow-up work is chosen from the existing results and checked with free numbers.
- Alternative: run the bug tasks with guidance off and with a higher cap, three runs each,
  and add Opus runs.
- Why: the budget does not cover detailed performance runs.
- Evidence: the operator's message after plan 14.

### Five follow-up issues, all in org-shared

- Who: agent, at the operator's request
- Decision: file [#44](https://github.com/podverse/org-shared/issues/44) (narrow skill
  descriptions), [#45](https://github.com/podverse/org-shared/issues/45) (cap and trim the
  skill list), [#46](https://github.com/podverse/org-shared/issues/46) (branch protection),
  [#47](https://github.com/podverse/org-shared/issues/47) (normal-work usage comparison), and
  [#48](https://github.com/podverse/org-shared/issues/48) (OpenCode path-scoped gaps). No
  issue for further `AGENTS.md` cuts, the 4 KB caps, near-duplicate product skills, or the
  commented lint rules.
- Alternative: one issue per product repo, or issues that need benchmark runs.
- Why: the skill list and broad skill descriptions are the largest remaining cost we
  control. They are also the most likely cause of the failed bug fixes. `AGENTS.md` is no
  longer the bill. Plan 10 already decided against merging product skills. The lint
  follow-ups already have plans in each product.
- Evidence: `docs/llm/agent-efficiency-results.md` probe and task tables. Skill frontmatter
  bytes on December 12: org-shared 5,790, Podverse 21,524, MetaBoost 19,420.

### One short summary with a running history

- Who: agent, at the operator's request
- Decision: `docs/llm/AGENT-EFFICIENCY.md` is the short summary and the history table.
  `agent-efficiency-results.md` stays as the full December 2026 record and is not updated.
  Each later guidance change adds a row using free numbers. The probes are optional at
  about $0.20, and the full suite runs only after a large change.
- Alternative: keep appending to the long results file.
- Why: a reader needs today's state and the trend, not the method of every plan. A
  table with fixed columns lets a later change compare against both earlier rows.
- Evidence: the "Recording a change" and "History" sections of that file.

## After plan 14

### Higher-end model is Gemini 4 Neon

- Who: operator
- Decision: keep Cursor Grok 4.7 as the default. Use Gemini 4 Neon wherever guidance
  previously sent work to Opus 5.5. COPY-PASTA name is Gemini 4 Neon. Cursor id is
  `gemini-4-neon`. Reasoning stays high, extra high only for billing, concurrency, or
  safety-critical design. Fast stays off. This entry overturns the Opus 5.5 half of
  "Model default is Cursor Grok 4.7 at medium".
- Alternative: keep Opus 5.5, or move the higher-end slot to another model.
- Why: leave Anthropic models without raising list price. Gemini 4 Neon is the higher-end
  replacement.
- Evidence: `node agent-tools/plan-runner/run-plan-set.mjs --models` lists `gemini-4-neon`
  as Gemini Neon, with `reasoning_effort` and no Fast parameter.
  `agent-tools/plan-runner/models.json` pins that id. Issue
  [#62](https://github.com/podverse/org-shared/issues/62).

## Plan 06 Phase 1 deliverable 4

### Agents run narrow container API integration and Playwright E2E

- Who: agent, implementing Plan 06 Phase 1 deliverable 4 at the operator's request.
- Decision: overturns "Agents run the narrow check" and "Verification block lists only
  operator-run checks" for API integration and web/management-web Playwright E2E. Agents run
  narrow API integration and web/management-web E2E themselves inside `org-sandbox` whenever
  the container test stack supports it, using the repo make targets; do not defer those checks
  to the operator by default. Hand off only genuinely operator-only steps: host
  hardware/devices/Maestro, BrowserStack/cloud, secrets/credentials, or an environment gap
  outside the agent's control. Report the exact missing capability instead of claiming
  operator-only. When an agent cannot run a narrow check because the sandbox image or
  consumer container test stack lacks support, treat that as a setup gap to fix/report, not an
  automatic operator handoff.
- Alternative: keep API integration and Playwright E2E operator-run on the host, or have
  agents wait for the operator to run the narrow check.
- Why: the sandbox image now bakes Playwright Chromium and a pinned `playwright` CLI matched to
  the repo lockfile at `/opt/ms-playwright`, so container-side make targets can run headless
  Playwright without host Playwright or a Docker socket. Running the narrow check in the same
  turn finds failures earlier, and a missing container capability is a fixable setup gap rather
  than an operator-only step.
- Evidence: `sandbox/image/Dockerfile`, `sandbox/src/container-plan.mjs`,
  `sandbox/tests/smoke-test.sh`, `sandbox/tests/image-playwright.test.mjs`, issue
  [#319](https://github.com/podverse/org-shared/issues/319), and the updated shared guidance in
  `docs/AGENT-SANDBOX.md`, `llm/skills/org-agent-sandbox/SKILL.md`,
  `llm/skills/abcagentmanager/reference.md`, `llm/skills/e2e-run-with-make-only/SKILL.md`,
  `llm/skills/abctestall/reference.md`, `llm/skills/abcplan/reference.md`,
  `llm/skills/abcissue/reference.md`, `llm/skills/abcoverridesupdate/SKILL.md`,
  `llm/skills/abcrunbyagent/SKILL.md`, `llm/skills/abconeatatime/SKILL.md`, and
  `llm/rules/draft-pr-handoff.mdc`. Product repo `AGENTS.md` and response-ending skills keep
  the old rule until a consumer follow-up updates them.
