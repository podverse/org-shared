---
name: ui-component-promotion
description: Use when adding a page or a shared control in apps/web or apps/management-web. Check packages/ui first, and use the web visual baseline when both apps share a control.
version: 1.0.0
---

# ui-component-promotion

## When to use

- Adding or changing UI in `apps/web` or `apps/management-web`.
- The same configured `packages/ui` usage, including `next-intl` strings, appears twice in one app.
- Both apps need the same generic control.

Search `packages/ui` before adding a component. App-local code is for shell, routing, and
product-specific behavior. A generic control goes in `packages/ui` once.

When the same configured usage appears twice inside one app, extract a thin client component
under that app's `src/components/**` that wires translations and forwards props. Keep it
app-local until both apps need that wiring. Do not re-export `packages/ui` with a bare
`export { X } from 'packages/ui'`.

Stay in the app when the control imports `next/*`, wires `next-intl`, fetches authenticated
data during render, or is a product-only route or modal. Shared primitives take their copy
from the app. Converge shared styles on the web app's visual baseline unless an accessibility
or product doc says otherwise. Prefer `variant` and `appearance` over a second component.

## Steps

1. **Inventory** — find both implementations; list props, styles, and user-visible strings.
2. **Prop API** — design `packages/ui` surface with **no embedded user-facing copy** (see **`shared-ui-i18n`**).
3. **SCSS** — shared styles live under `packages/ui/src/components/**`. Use the web visual baseline, and prefer `variant` / `appearance` over a fork.
4. **Export** — add the symbol to `packages/ui/src/index.ts`.
5. **App migration** — keep wrappers thin where required (`next/link`, `next-intl`, session guards). The same “thin wrapper” approach applies **inside one app** when identical configured usage repeats (see **`reusable-components`** — app-local configured wrappers).
6. **Tests** — unit tests for meaningful behavior in `packages/ui`; **E2E** when user-visible flows change (**`feature-implementation-testing`**).

## Related

- **`shared-ui-i18n`** — apps localize; `packages/ui` stays copy-free.
- **`reusable-components`** — default preference order and anti-patterns.
- **`feature-implementation-testing`** — integration vs E2E expectations by tier.
