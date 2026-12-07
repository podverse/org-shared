# React Native app

How a new Expo app wires `@podverse/org-tokens` and `@podverse/org-react-native`.

Podverse already covers Toolchain, Dependency stack, Metro, i18n runtime, Testing, and
the Device matrix in
[apps/mobile/APPS-MOBILE.md](https://github.com/podverse/podverse/blob/develop/apps/mobile/APPS-MOBILE.md).
This guide does not copy those sections.

## Install

The app's install is standalone, the way Podverse `apps/mobile` sits outside the root
npm workspaces. Install both packages from npm with a caret range. Do not use a
`file:` link into org-shared.

```bash
npm install @podverse/org-tokens@^0.1.0 @podverse/org-react-native@^0.1.0
```

A minor or major moves on the grouped `@podverse/org-*` Renovate pull request.

The app's `react` and `react-native` must fall inside this package's peer ranges
(`react` `^19.3.1`, `react-native` `^0.88.1`). A caret on `0.88.1` allows only
`0.88.x`. When an Expo SDK bump moves React Native to a new minor, raise the peer
range in org-shared first. Merging that pull request publishes the patch. Then the
app bump installs it.

## Theme

Wrap the tree in `ThemeProvider` from `@podverse/org-react-native`. The app owns
reading and writing the theme pref. Pass `readTheme` and `writeTheme`. An unset pref
stays `dark`. Do not follow the OS color scheme.

```tsx
import { ThemeProvider } from '@podverse/org-react-native';

<ThemeProvider readTheme={readTheme} writeTheme={writeTheme}>
  {children}
</ThemeProvider>
```

Load theme ids and token maps from `@podverse/org-tokens`. Pass localized theme
labels in from the app. This package has no catalogs and no `i18next`.

`createStyles` uses `background.primary` for the screen and `background.secondary`
for the pane sheet on every theme, including `dark`. An app that needs a different
dark screen passes `extendStyles` and applies it with `extendTheme` from
`@podverse/org-tokens`.

## Components

Use `Button`, `Divider`, and `LoadingSpinner` from the package inside that provider.
Pass every label already localized. App-only controls stay in the app.

`Button` variants are `primary`, `secondary`, `danger`, and `link`. `Divider` takes
`withSpacing`. `LoadingSpinner` sizes are `inline`, `sm`, `md`, `lg`, and `xl`.
Variants are `default` and `primary`.

## Metro

Metro must resolve `exports`. Podverse sets `resolver.unstable_enablePackageExports`
in `apps/mobile/metro.config.js`. A new app needs the same flag. Do not add a custom
resolver for this package.

## Tests

Import pure helpers from `@podverse/org-react-native/core` in Node tests. That entry
is `createStyles`, column counts, typography, spacing, radii, and the light-theme
check. It does not import React Native. The package root does, because `Button`,
`Divider`, and `LoadingSpinner` do. Node cannot parse React Native's source.

E2E stays in the app. Podverse uses Maestro under `apps/mobile/e2e/`. Do not put flows
in org-shared.
