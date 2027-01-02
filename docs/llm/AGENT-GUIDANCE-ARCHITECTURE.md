# Agent guidance architecture

Layout for Cursor and OpenCode. Plan 12 moves files to match this. The probe matrix is in
`docs/llm/agent-efficiency-results.md`. The review log is
`docs/llm/AGENT-EFFICIENCY-DECISIONS.md`.

Measured December 12, 2026, with planted tokens in a temp git repo. Cursor was the SDK local
agent, Grok 4.7 high, project settings only. OpenCode was `opencode run` with Grok 4.7.
`opencode run` uses `PWD` when that variable is set.

## What the probes showed

| Location                                         | Cursor                                                                         | OpenCode                                                             |
| ------------------------------------------------ | ------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| Root `AGENTS.md`                                 | Loaded with no read                                                            | Loaded with no read                                                  |
| Nested `AGENTS.md`                               | Loaded from the repo root with no read                                         | Loaded when that directory is current, or after a file there is read |
| `.cursorrules`                                   | Loaded with no read                                                            | Not loaded                                                           |
| `alwaysApply` `.mdc`                             | Loaded, including a nested rules file                                          | Not loaded                                                           |
| Glob `.mdc` body                                 | Loaded after a file under the glob is read                                     | Not loaded                                                           |
| `.agents/skills` description                     | Loaded. Body stays out                                                         | Loaded. Body stays out                                               |
| `.cursor/skills`                                 | Description loaded                                                             | Not loaded                                                           |
| `.opencode/skills`                               | Not loaded                                                                     | Description loaded                                                   |
| Symlink to a path that harness loads             | Followed                                                                       | Followed                                                             |
| `opencode.json` `instructions`, including a glob | Not loaded                                                                     | Loaded at startup                                                    |
| Command directory file                           | Not listed                                                                     | Not expanded by `opencode run`                                       |
| Two workspace roots                              | Both roots' `AGENTS.md` and always-on rules load. Cursor cannot share one copy | A parent with no git repo loaded neither repo under it               |

## One source

Shared bytes live once in `org-shared/llm/`. Each consumer commits a relative symlink, the
shape `link-into-consumer.sh` already writes. A worktree resolves that link only after
`git submodule update --init --recursive`, which is already the worktree setup. The link
points at that worktree's own submodule.

The explicit-only `abc*` workflow skills also link once per computer into `~/.agents/skills`
for repositories that are not org-shared consumers and for future repos. A consumer's own
`.agents/skills` link takes precedence over the global link with the same ID. Inside
`org-sandbox`, where host `~/.agents/skills` is not mounted, the launcher mounts only the
org-shared checkout's `llm/skills` directory read-only at `/run/org-shared/llm/skills` and the
entrypoint links the same `abc*` directories with `SKILL.md` into
`/home/agent/.agents/skills`. Repo-local `.agents/skills` still takes precedence, and existing
sandboxes need to be recreated or restarted to get the new mount and links.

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

| Role              | File                                                   | Who loads it                                                                                                                                                                              |
| ----------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Always-on core    | Root `AGENTS.md`                                       | Both, every turn                                                                                                                                                                          |
| On demand         | `.agents/skills/<name>/SKILL.md`                       | Both load the description every turn. The body loads when the skill is read                                                                                                               |
| Cursor path scope | `.cursor/rules/*.mdc` with a glob                      | Cursor, after a matching file is read. OpenCode does not see it                                                                                                                           |
| Explicit command  | One skill in `.agents/skills`, description is one line | OpenCode hides it with `metadata.opencode/autoinvoke: false` and loads only exact `@<skill-id>`; Cursor hides it with `disable-model-invocation: true` and loads only exact `/<skill-id>` |

A skill is not also linked into `.cursor/skills` or `.opencode/skills`.
Every ABC skill sets both `metadata.opencode/autoinvoke: false` (OpenCode) and
`disable-model-invocation: true` (Cursor), so neither harness advertises its description or
loads it from prose or another skill. The operator invokes it by exact ID: `@abcarchive` in
OpenCode, `/abcarchive` in Cursor. Plain "archive" must not load an ABC skill.

## Budgets

Always-on bytes are the root `AGENTS.md`, the root `.cursorrules`, and every `alwaysApply`
rule. A nested `AGENTS.md` is outside the cap. An OpenCode `instructions` entry counts. A
glob there fails the check, because it loads at startup and is not one file.

The caps, including the `SKILL.md` size that requires a reference file, are
`agent-tools/guidance-inventory/budgets.json`. The guidance check fails above a repo's
entry. Raising a cap is an edit to that file.

Skill descriptions load on every turn and are outside the root file. Skill bodies stay out
until the skill is read.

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
publish, or a tag, and denies a pull request merge. The script is `llm/hooks/shell_approval.py`.
Each repo's `.cursor/hooks.json` points at it. Alpha deploys are operator-only on the host;
both the hook and OpenCode `opencode.json` hard-deny agent invocations of
`scripts/alpha-deploy/cli.py` and `scripts/alpha-deploy/run-alpha-deploy.sh` with an
operator-only reason and no approval prompt. There is no agent deploy approval boundary.
There is no transcript-based merge exception: `gh pr merge` and GitHub API merge calls are
denied; a `main` push, force-push, and `sync-staging-to-main.sh` ask. The probe saw
`sessionStart`, `beforeSubmitPrompt`, and `beforeShellExecution` fire. OpenCode: the same
commands are `permissions` rules set to `ask` in that repo's `opencode.json`, except that
non-destructive `gh issue` and `gh pr` writes are explicitly allowed after the ask rules so
quoted body text cannot match a risky-command pattern, and `gh issue delete` asks in both
harnesses. Sync-script asks match direct paths and shell interpreters, not quoted names.
Read-only Git and GitHub query families are allowed after the ask rules, and push flags must
be flag tokens rather than substrings. Ordinary worktree-branch pushes are explicitly allowed
before those ask rules, so they do not prompt; the protected-ref and risky-push asks come
after and win. Patterns cannot see the current branch, so a bare `git push` while already on
a protected branch stays with the git hook. The probe saw a later deny block a shell after an
earlier allow. The git pre-push hook stays, because it runs when no agent is involved. The
shared ref check is `llm/hooks/pre-push-protected.sh`.

## Commands and planning

Explicit commands keep the `abc` prefix. Each one is a skill and loads only when the
operator invokes its exact ID: `@<skill-id>` in OpenCode (for example `@abcplan`), or
`/<skill-id>` in Cursor (for example `/abcplan`). Neither harness auto-loads an ABC skill
from prose or another skill. The ID is a string that does not appear in ordinary prompts.

The repo word stays on `abcreleasenotes`. Alpha deploys are operator-only through the host
script in [docs/ALPHA-DEPLOY.md](/docs/ALPHA-DEPLOY.md), not an agent skill. `abcplan` and
`abctestall` use the checkout that has the work, and ask when more than one fits.
`abcworktreesclean` still requires the GitHub org or username. Plans 08 to 10 applied the keep,
merge, and delete list.

Day to day is Cursor plan mode, then `abcwtpr`. Large work is plan-runner: one fresh local
agent per prompt, in order, with resume on a blocked prompt. `--harness cursor|opencode`
selects the backend. `--worktrees` is the only parallel mode. `--parallel` exits with an
error, because two agents do not share one checkout.

Model policy lives in `.agents/skills/parallel-plan-execution/reference-model-policy.md` and
is read on demand by both harnesses. Cursor defaults to Cursor Grok 4.7; Gemini 4 Neon is
allowed only after the operator approves it before planning. OpenCode uses DeepSeek V4.1 Flash
1214 only, without Fast. Authors still write the model line; Fast stays off.

## Where to start OpenCode

OpenCode is started inside one repo, not in the parent folder. A parent directory that is
not a git repo loads neither repo's `AGENTS.md`. Cursor's multi-root window still loads
each root.

## Cursor-only glob rules

A glob rule stays Cursor-only unless OpenCode would do the wrong thing without it and no
skill already covers that case. None of the rules below became a skill. Where a skill
already has the same job, OpenCode reads that skill. The rest are path-scoped notes.
Podverse mobile rules and `pv-nixos-flake`'s `nixos-host.mdc` are in that set.
`podverse-ansible` has no glob rules. `partytime`, `k.podcastdj.com`, `metaboost.cc`,
`metaboost-registry`, and `renovate-config` have no `.cursor/rules` files. The glob is
each file's frontmatter.

Shared, linked into the product repos:

- `app-internal-import-aliases.mdc`
- `dependency-updates.mdc`
- `import-specifiers-tiered.mdc`

Podverse:

- `about-summary-web-mobile-alignment.mdc`
- `add-by-rss-client-held-credentials.mdc`
- `add-by-rss-data-contracts.mdc`
- `api-key-route-access.mdc`
- `app-routes-shared-constants.mdc`
- `avoid-reexport-wrappers.mdc`
- `billing-one-time-purchases.mdc`
- `billing-processor-adapters.mdc`
- `button-stable-bounds.mdc`
- `comments-future-forward.mdc`
- `copy-pasta-recommend-model.mdc`
- `cross-surface-change-impact.mdc`
- `custom-themes-operator-sample-sync.mdc`
- `deferred-feature-placeholders.mdc`
- `dto-changes-are-device-data-migrations.mdc`
- `e2e-problematic-assertions.mdc`
- `e2e-seed-id-text-limits.mdc`
- `extensions-env.mdc`
- `font-preloads-route-aware.mdc`
- `generic-login-required-copy.mdc`
- `global-default-apply-to-existing.mdc`
- `i18n-catalog-layers.mdc`
- `i18n-management.mdc`
- `input-rate-control.mdc`
- `large-file-reading.mdc`
- `legacy-app-reference.mdc`
- `linear-baseline-0004.mdc`
- `linux-sandbox-node-deps.mdc`
- `llm-safe-plan-vocabulary.mdc`
- `maestro-adb-port-reservation.mdc`
- `management-web-form-eyebrow.mdc`
- `management-web-prefer-shared-ui.mdc`
- `management-web-tables.mdc`
- `mcp-app-boundaries.mdc`
- `membership-expiry-seeds-need-grant.mdc`
- `mobile-account-scoped-data.mdc`
- `mobile-anonymous-vs-account-features.mdc`
- `mobile-auth-refresh-terminates.mdc`
- `mobile-carplay-android-auto.mdc`
- `mobile-chapter-artwork.mdc`
- `mobile-deep-links-and-prod-cutover.mdc`
- `mobile-fdroid-drift.mdc`
- `mobile-image-loading.mdc`
- `mobile-ios-simulator.mdc`
- `mobile-list-virtualization.mdc`
- `mobile-modal-presentation-lifecycle.mdc`
- `mobile-navigate-known-state.mdc`
- `mobile-next-store-identity.mdc`
- `mobile-offline-mode.mdc`
- `mobile-overlays-in-tree.mdc`
- `mobile-pending-content-spinner.mdc`
- `mobile-perf-measured-claims.mdc`
- `mobile-player-fixed-region.mdc`
- `mobile-progress-ux-and-notification-channels.mdc`
- `mobile-queue-row-gesture-contract.mdc`
- `mobile-react-native.mdc`
- `mobile-row-render-cost.mdc`
- `mobile-section-chrome-cache.mdc`
- `mobile-settings-option-density.mdc`
- `mobile-store-builds-on-demand.mdc`
- `mobile-surface-async-errors.mdc`
- `mobile-swipe-down-dismiss.mdc`
- `mobile-sync-orchestration.mdc`
- `mobile-tab-layout.mdc`
- `mobile-tab-stack-isolation.mdc`
- `navbar-sticky-chrome.mdc`
- `no-membership-expiry-notifications.mdc`
- `notifications-inbox-flat-list.mdc`
- `plan-lifecycle.mdc`
- `playback-meaningful-events.mdc`
- `playback-timestamp-format.mdc`
- `podcast-namespace-proposals.mdc`
- `popularity-listener-id-separation.mdc`
- `taste-profile-shared-influence.mdc`
- `typescript-express.mdc`
- `ui-change-e2e-screenshot-report.mdc`
- `ui-response-screenshot.mdc`
- `v4-backend-reference.mdc`
- `vscode-terminals-mobile.mdc`
- `web-detail-route-not-found.mdc`
- `web-ssr-session-and-parallel-fetch.mdc`

MetaBoost:

- `api-no-pii-credentials-in-responses.mdc`
- `avoid-reexport-wrappers.mdc`
- `comments-future-forward.mdc`
- `copy-pasta-recommend-model.mdc`
- `cross-surface-change-impact.mdc`
- `deferred-feature-placeholders.mdc`
- `e2e-seed-id-text-limits.mdc`
- `e2e-suite-title-auth-mode.mdc`
- `i18n-locale-language.mdc`
- `input-rate-control.mdc`
- `llm-safe-plan-vocabulary.mdc`
- `linux-sandbox-node-deps.mdc`
- `path-casing-imports.mdc`
- `single-readme.mdc`
- `ui-response-screenshot.mdc`

`pv-nixos-flake`: `nixos-host.mdc`.
