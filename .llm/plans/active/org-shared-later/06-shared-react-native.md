# 06 — Shared React Native

Detailed plan for `@podverse/org-react-native`. Writing this file is the whole of prompt 06.
Do not implement it in the same turn.

## Gate

The operator opened this gate on 2026-12-07 to prepare the package for a future MetaBoost
mobile app. Only Podverse has a mobile app today. MetaBoost has no `apps/mobile`. This set
does not create that app and does not edit MetaBoost. Issue:
[podverse/org-shared#7](https://github.com/podverse/org-shared/issues/7).

`01` publishes the package. `02` waits until `@podverse/org-react-native@0.1.0` is on the
npm registry. Do not republish a version that is already there.

## What this set changes

The theme runtime moves into org-shared. Podverse keeps a thin wrapper. Screens keep
importing `apps/mobile/src/theme/*`. Those files re-export the package.

The package also ships three small primitives for the next mobile app: `Button`,
`Divider`, and `LoadingSpinner`. Their names and variants follow
`@podverse/org-react-web`. Podverse does not switch to them in this set.

The package has no native module, no Expo module, and no Maven dependency. It does not
import Firebase, `expo-iap`, `@react-navigation/native`, or `@podverse/ui`.

## What stays in Podverse

These files are product layout. Do not move them:

- `apps/mobile/src/theme/screenLayout.ts` (artwork sizes, page gutters, form button height)
- `bottomChromeStrip.ts`, `bottomChromeOverlay.ts`, `bottomChromeOverlayInset.tsx`
- `useNavigationTheme.ts`, `useThemedNativeStackScreenOptions.ts`
- `useFeedListColumns.ts`
- `resolveGridColumns`, `resolveGridCellWidth`, and `resolveFeedListColumns` in
  `resolveColumns.ts`
- `apps/mobile/src/prefs/uiTheme.ts` (the `uit` pref)

The dark full-bleed screen and the dark pane sheet stay here too. `createStyles` in the
package uses `background.primary` for `screen` and `background.secondary` for `paneSheet`
on every theme, including `dark`. Podverse passes an `extendStyles` callback that applies
today's dark exception through `extendTheme` from `@podverse/org-tokens`:

- `dark` screen background is `tokens.background.secondary`
- `dark` pane sheet background is `tokens.background.primary`
- every other theme keeps the package values

`apps/mobile/src/theme/createStyles.test.ts` keeps those two dark assertions against the
wrapper. A package test asserts the unextended `dark` screen is `background.primary`.

## Primitives

The package starts a component layer with three primitives a MetaBoost mobile app will
need on its first screens. They mirror the web package so both platforms use the same
names and variants:

- `Button` with variants `primary`, `secondary`, `danger`, and `link`
- `Divider` with `withSpacing`
- `LoadingSpinner` with sizes `inline`, `sm`, `md`, `lg`, and `xl`, and variants
  `default` and `primary`

`01-package.md` has the props. Each one reads colors and the spacing and radius scale
from the package theme (`useTheme`), which reads `@podverse/org-tokens`. None imports
`screenLayout`, navigation, i18n, or a product pref. Every string is a prop. The app
passes the localized text.

Podverse keeps its own `Button`, `ListRow`, `LoadingSection`, and `ActivityIndicator`
call sites. Its `Button` has player and form sizes, icon-only mode, and `screenLayout`
heights that the next app does not need yet. Switching Podverse to the package
components would change what a Podverse user sees. That is a later change with its own
issue, after MetaBoost mobile exists and both apps have used the components.

Do not add text, rows, icons, cards, or any other primitive in this set. Add one later
when the next app needs it, with the rule in `org-shared-design-layers`.

## Order

| File | Repo | Branch |
| --- | --- | --- |
| [01-package.md](06-shared-react-native/01-package.md) | org-shared | `feature/org-react-native` |
| [02-podverse-adopt.md](06-shared-react-native/02-podverse-adopt.md) | podverse | `feature/org-react-native` |

## Clean branches

org-shared uses a worktree on `feature/org-react-native` and a pull request into `main`.
Do not commit on `main`.

Podverse gets one worktree from `origin/develop` and one pull request into `develop`.
Do not edit the primary Podverse checkout. The implementing agent commits, pushes, and
merges that pull request with a merge commit. No force push. No `--admin` while a
required check is failing. `validate` runs only after a maintainer comments `/test`.
When that check is absent, merge with `--admin`. Do not comment `/test`. Do not squash.

This adoption does not change what a person sees. Do not file a GitHub issue. Do not
add a release scratchpad entry. If the dark screen or pane sheet colors cannot stay
the same, stop. That is a behavior change, and it needs an issue before any product edit.

Do not run Podverse tests. End plan 02 with the operator commands in that file. The
terminal tab is **Mobile**.

## Theme runtime

Re-read these files on `origin/develop` before editing. The comparison below is from
2026-12-06.

`ThemeProvider` today reads and writes `../prefs/uiTheme` and builds styles with
`createStyles`. The package provider takes those as props:

- `readTheme: () => Promise<UITheme | null>`
- `writeTheme: (theme: UITheme) => Promise<void>`
- `extendStyles?: (theme: UITheme, styles: MobileThemeStyles) => MobileThemeStyles`

Unset `uit` stays `dark`. The OS color scheme does not pick a theme. Status bar style
is `dark` when `isLightUiTheme` is true, otherwise `light`. Light themes are `light`,
`dawn`, and `graphite-light`.

Also move, unchanged except for import paths:

- `useTheme`, `useThemedStyles`, `resolveThemedStyles`
- `typography`
- `spacing` and `radii` (still `getThemeTokens('dark')`, because the scale does not
  vary by theme)
- `resolveColumns`, `resolveIsTablet`, `useResponsive`

`useResponsive` keeps reading `breakpoints` from `@podverse/org-tokens`.

## Done when

`01` is done when `@podverse/org-react-native@0.1.0` is on npm with the theme runtime
and the three primitives. `02` is done when Podverse renders its theme through the
package and every screen looks the same.
