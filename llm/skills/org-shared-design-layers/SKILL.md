---
name: org-shared-design-layers
description: >-
  Use when a component that both products render, and that might move to
  @podverse/org-react-web.
version: 1.0.0
---

# org-shared-design-layers

## When to use

A component that both products render, and that might move to `@podverse/org-react-web`.

## Before moving a component

1. Both products already render it, and it has shipped in a release of both.
2. Props match, or a repo wrapper can map the old props onto the org props without
   product logic.
3. The component uses org token custom properties only. No product import, no
   `next/navigation`, no cookies, no data fetch, no user-facing string literal. Text is
   a prop. The app passes the localized string.
4. Repo-only variants stay in `@podverse/ui` or `@metaboost/ui` and wrap the org
   component for the shared variants.
5. Moving a component between `apps/web` and `apps/management-web` inside one product
   still follows `ui-component-promotion`. That skill does not promote into org-shared.

## Publish

Merging the pull request publishes the package. Leave `version` unchanged for a patch.
Raise it for a minor or major, above the version on npm, and update workspace
dependency ranges in that same pull request. Consumers pin the exact version. See
`org-packages-release`.

## Related

- **ui-component-promotion** — move a component between web and management-web inside one
  product.
