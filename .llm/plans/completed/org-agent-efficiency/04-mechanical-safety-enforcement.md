# 04: Mechanical safety enforcement

## Goal

Enforce the git and publish safety policy with tools, so the always-on prose can shrink to a
few lines. Protected-branch pushes, merges, publishes, and force pushes prompt for approval.
They are not hard-blocked.

## Why

The policy today is about 20 KB of always-on prose per product: `operator-only-git-operations`
(6.3 KB), per-repo exception rules, `branch-naming`, `abcmemory-vocabulary` holds,
`worktree-remove-script`, `ci-test-command`, and the release rules. Prose is the weakest
enforcement and the most expensive. A model usually complies, but not always, and you pay for
it every turn in every root.

## Layers

1. **Server side (already partly there).** Verify GitHub protection for `develop`, `staging`,
   and `main` in Podverse, MetaBoost, partytime, org-shared, renovate-config, and
   metaboost-registry. List any gaps. GitOps repos cannot store rulesets on their plan; say so
   and rely on layers 2 to 4 there.
2. **Cursor hooks.** A `beforeShellExecution` hook script (shared from org-shared) that matches
   risky commands and returns "ask" with a short reason: push of a protected branch,
   `--force` or `--force-with-lease`, `gh pr merge`, tag push, `gh release create`,
   `npm publish`, `sync-*-to-*.sh`, remote branch delete, `git worktree remove`. Use the
   events plan 03 confirmed.
3. **OpenCode permissions.** The same patterns as `permission.bash` entries set to `ask` in the
   repo's OpenCode config.
4. **Git hooks.** Keep and extend the existing pre-push hook so it refuses pushes of protected
   branches from a local checkout, with the documented `--no-verify` path only for the
   alpha-deploy command.
5. **Command-scoped exceptions.** Each command that may push or merge something
   (`abcpodversemetaboostalphadeploy`, `abcdeployrun`, `abcmcfix`, `abcrenovate`, `abcwtpr`)
   states its own permissions inside its skill. The approval prompt covers the rest.

## Prose after this plan

The always-on core keeps roughly this, and nothing more:

- Work lands through an issue, a worktree, a `<type>/<slug>` branch, and a pull request into
  `develop` (or `main` where that is the trunk). Agents may commit, push their own branch, and
  open the pull request.
- Never merge, publish, or push a protected branch unless the current message or the active
  command's skill says so. The harness will ask for approval on those commands.
- Commands for the operator must parse in fish (pending plan 06).

Branch types, Renovate account checks, and merge-conflict procedure move into the skills that
need them (`abcrenovate`, `abcmcfix`, the GitHub skill).

## Steps

1. Follow **Git for this set** in `00-INDEX.md`. org-shared, Podverse, and MetaBoost each use
   their existing `llm/org-agent-efficiency` checkout. File the Podverse and MetaBoost issues
   on the first edit in that repo, then reuse them.
2. Write the hook script with a test table of commands: each risky command must return ask,
   and each everyday command (`git push origin fix/x`, `git status`, `npm test`) must pass
   without a prompt. False prompts are a cost too.
3. Write the OpenCode permission config with the same patterns. Test both harnesses with the
   policy trap task from plan 02.
4. Ask the operator (one question): show the final ask list and the false-prompt test results.
5. Shrink the prose rules to the core above. Move exceptions into skills.
6. Commit and push each repo's `llm/org-agent-efficiency`. Open that repo's pull request only
   if it is not open. Do not merge.
7. Add rows to the `RESULTS.md` changes log with before and after always-on bytes.

## Decision log

Before this plan is done, append every noteworthy decision to
`docs/llm/AGENT-EFFICIENCY-DECISIONS.md`. Include decisions the agent made without asking.
Each entry records the decision, the alternative, why, and who decided (operator or agent).
Leave earlier entries as they were written.

## Done when

- Risky commands prompt in Cursor and OpenCode, verified by test.
- Everyday commands do not prompt.
- Always-on git and publish prose is under about 1 KB per repo.
