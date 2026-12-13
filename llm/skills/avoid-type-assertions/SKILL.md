---
name: avoid-type-assertions
description: Use when adding a TypeScript page, module, or component. Prefer a type, a type guard, or narrowing over `as`. `as const` and import aliases stay.
---

# Avoid type assertions

An `as` assertion bypasses the type checker. Add a type at the source, use optional chaining, or narrow with `in`, `typeof`, or a discriminated union.

A type guard may contain one assertion. A rare escape hatch is one assertion plus a short comment that says why.

`import { foo as bar }` is a rename, not an assertion. `as const` for a literal type stays.

Do not write `(data as { title?: string }).title` at a call site. Type the payload and use `data?.title`, or a guard that narrows once.
