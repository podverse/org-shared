# Shrink shared lint guidance after MetaBoost

Gate: MetaBoost `develop` has no commented block left for type assertions, named exports, or raw fetch. Podverse `origin/develop` already enabled those rules in https://github.com/podverse/podverse/pull/965.

Shared prose for a commented rule comes out only after both products have enabled it. This set is that deletion.

Keep `config-type-safety`. The env-default lint rule is on in both products. The skill still covers startup validation and the `!` assertion.

Keep the `export { Name as Other }` half of `prefer-named-exports`. The named-export lint rule does not cover that.

Do not add ESLint to org-shared packages.

Update `docs/llm/AGENT-EFFICIENCY.md` so it no longer says the large lint rules are still commented in both products. Leave `AGENT-EFFICIENCY-DECISIONS.md` as the historical log.

This set does not edit Podverse or MetaBoost product code. After this lands on org-shared `main`, each product updates its submodule pointer in its own pull request.
