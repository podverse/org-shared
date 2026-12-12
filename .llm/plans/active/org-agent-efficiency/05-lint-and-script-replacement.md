# 05: Lint and script replacement

## Goal

Every piece of guidance that a linter, formatter, type checker, or script can enforce moves
into that tool. The prose is then deleted, not kept as a reminder.

## Why

A lint rule costs zero tokens until the agent breaks it, and then the error message teaches
the agent exactly what to fix. Prose costs tokens on every turn and is followed less reliably.
Keeping both is the worst option: tokens and drift.

## Inputs

The lint overlap report from plan 01 ("enforced" and "lintable, not enforced").

## Known items (verify against the report)

| Guidance | Tool | Status today (Podverse) |
| --- | --- | --- |
| `import type` on a separate line | `@typescript-eslint/consistent-type-imports` | Enforced. Delete prose |
| No `any` | `@typescript-eslint/no-explicit-any` | Enforced. Delete prose |
| Import order | `simple-import-sort` | Enforced. Delete prose |
| Strict equality | `eqeqeq` | Prose only. Add rule |
| Avoid type assertions | `@typescript-eslint/consistent-type-assertions` or a custom rule | Prose only. Evaluate |
| Named exports | `import/no-default-export` with overrides for Next.js files | Prose only. Add rule |
| CSS `var()` without fallbacks | stylelint custom rule or a grep check in lint | Prose only. Add |
| Styles import last | `simple-import-sort` groups | Check |
| ESM import specifiers by tier | ESLint `import/extensions` per tier, or a script | Evaluate |
| Path casing in imports | ESLint or TypeScript `forceConsistentCasingInFileNames` | Check |
| UI copy title case | Script over i18n catalogs (`originals/`) | Evaluate; may stay a short skill |
| No defaults in `config/index.ts` | Custom ESLint rule or grep check | Evaluate |
| No raw `fetch()` | `no-restricted-globals` / `no-restricted-syntax` with an allowlist | Add |
| `logger` instead of `console` | `no-console` | Check |
| Formatters out of the submodule | `.prettierignore` check script | Add check |
| Comments are future-forward | Not lintable. Short skill or delete | Plan 06 |

Same pass in MetaBoost and org-shared packages.

## Rules for this plan

- A new lint rule must not produce a wave of unrelated fixes in the same pull request. If the
  rule finds existing violations, either fix them mechanically with `--fix` in a separate
  commit, or set the rule to warn and file the follow-up. Ask the operator which, per rule
  (one question per rule that has more than about 20 violations).
- Add a script check only when no lint rule fits. Wire it into the existing `lint` script so
  agents and CI run it without new instructions.
- After a rule lands, delete the matching prose in rules, skills, `.cursorrules`, and
  `AGENTS.md`. Shared prose is deleted in org-shared; product prose in the product.

## Steps

1. Follow **Git for this set** in `00-INDEX.md`. Lint config and deleted prose both land on
   `llm/org-agent-efficiency` in that repo. Do not open a `chore/` pull request.
2. Show the operator the final table with violation counts (one question).
3. Add rules and checks. Run `npm run lint` and the type check in each repo (this plan is
   allowed to run lint, because the change is the lint config).
4. Delete the prose. Record bytes removed in the `RESULTS.md` changes log.
5. Commit and push each repo's `llm/org-agent-efficiency`. Open that repo's pull request only
   if it is not open. Do not merge.

## Decision log

Before this plan is done, append every noteworthy decision to
`docs/llm/AGENT-EFFICIENCY-DECISIONS.md`. Include decisions the agent made without asking.
Each entry records the decision, the alternative, why, and who decided (operator or agent).
Leave earlier entries as they were written.

## Done when

- No guidance file describes a rule the linter enforces.
- `npm run lint` is clean or has only agreed warnings.
