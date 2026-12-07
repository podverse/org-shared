---
name: org-shared-design-layers
description: >-
  Use when a component might move to @podverse/org-react-web, or when theme
  runtime or a primitive might move to @podverse/org-react-native.
version: 1.2.0
---

# org-shared-design-layers

## When to use

A component that both products render, and that might move to `@podverse/org-react-web`.

Theme runtime or a primitive that might move to `@podverse/org-react-native`.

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

## React Native

Move theme runtime into `@podverse/org-react-native` only when it has no product
pref, navigation, or layout constants.

Keep Podverse screen gutters, chrome, and the dark screen exception in the app,
applied with `extendTheme`.

A component belongs here when the next mobile app needs it on its own screens, it
mirrors the `@podverse/org-react-web` component of the same name, it reads only the
package theme, and every string is a prop. Neither app has to render it first.

Add variants and props when an app needs them, not ahead of time.

Podverse switching to a package component is a separate change with its own issue,
because it can change what a Podverse user sees.

Do not add a dependency that would fail Podverse's free-software Android scan.

Pure helpers live on `@podverse/org-react-native/core` and do not import React Native.
Node tests import that entry. The package root also exports the components, so it does
import React Native.

## Publish

Merging the pull request publishes the package. Leave `version` unchanged for a patch.
Raise it for a minor or major, above the version on npm, and update workspace
dependency ranges in that same pull request. Consumers use a caret range. See
`org-packages-release`.

## Related

- **ui-component-promotion** — move a component between web and management-web inside one
  product.
