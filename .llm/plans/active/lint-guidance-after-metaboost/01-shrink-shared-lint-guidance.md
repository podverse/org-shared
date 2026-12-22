**Cursor model:** Cursor Grok 4.7 · **Reasoning:** medium

# Shrink shared lint guidance after MetaBoost

Confirm the gate in `00-SUMMARY.md` before editing. If MetaBoost still has a commented block for type assertions, named exports, or raw fetch, stop and report that.

Then:

1. Delete `.agents/skills/avoid-type-assertions/SKILL.md` and `llm/skills/avoid-type-assertions/SKILL.md` if both exist. Type-assertion lint now enforces the rule in both products. `as const` stays allowed by that ESLint option.
2. In both copies of `prefer-named-exports`, remove the default-export half. Keep the `export { Name as Other }` section and the import notes that still apply.
3. Search org-shared for remaining instructions that tell an agent to avoid `as` or `export default` because lint is off. Remove those sentences. Leave historical decision-log entries.
4. Update `docs/llm/AGENT-EFFICIENCY.md` open-work text that still points at commented lint rules in both products.
5. Run `node agent-tools/guidance-inventory/check.mjs` from the org-shared root.

Do not edit Podverse or MetaBoost in this pull request.

## Verify

**Org Shared Root**

```bash
node agent-tools/guidance-inventory/check.mjs
```
