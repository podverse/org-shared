---
name: prefer-named-exports
description: Use when adding or changing a TypeScript module. Prefer named exports; avoid re-export aliases.
version: 1.1.0
---

# Prefer named exports

## When to use

- Creating or changing `.ts` / `.tsx` modules, workers commands, `packages/*`, and shared libraries.
- Refactoring imports; choosing export style for a new function, component, or command.

## Rules

- **Prefer** `export function name`, `export const name`, and `export type` / `export { x }` so names stay stable at import sites and refactors are easier to trace.

## Imports

- Use `import { foo } from './bar.js'`, not `import foo from './bar.js'`, for named exports.
- Re-exporting: `export { foo } from './bar.js'` in barrels instead of re-exporting a default with an alias, when possible.

## Re-export aliases (`export { X as Y }`)

- **Avoid** renaming on re-export (`export { Input as FormInput } from '…'`) unless there is a **hard** need (e.g. two different symbols merged in one barrel, or a deprecated alias during a staged migration with documented end date).
- Prefer **export `{ Input }` from the workspace UI package (`packages/ui`)** and import **`Input`** at call sites, or import **`Input`** directly from the package and **omit** the shim file entirely.
- Renamed re-exports duplicate vocabulary (“FormInput” vs `Input`) and confuse search, review, and onboarding.

## Related

- ESM: `.js` extension in import paths (see the repo `tsconfig` and the root `AGENTS.md`).
