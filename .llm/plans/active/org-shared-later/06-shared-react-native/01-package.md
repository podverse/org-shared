# 01 — `@podverse/org-react-native`

org-shared only. Worktree on `feature/org-react-native`, pull request into `main`. Do
not commit on `main`. Do not push `main`.

Start only after the operator opens the gate in
[06-shared-react-native.md](../06-shared-react-native.md). Do not edit Podverse or
MetaBoost. Do not publish the npm tag in this plan. After the pull request is merged, give the
operator the release commands and stop.

## Package

Create `packages/react-native` as `@podverse/org-react-native` version `0.1.0`, license
`AGPL-3.0-only`, `"type": "module"`, Node `>=24`. It is a workspace under the root
`packages/*` glob.

`dependencies`: `"@podverse/org-tokens": "^0.1.0"`.

`peerDependencies`, exact, matching Podverse `apps/mobile` on `origin/develop` the day
this plan was written:

- `react`: `19.3.1`
- `react-native`: `0.88.1`

Re-read `apps/mobile/package.json` before publishing. If those versions moved, use the
versions on `origin/develop` and say so in the commit. Do not add `expo` or
`@react-navigation/native`. A later Expo SDK bump in Podverse changes these peers in
the same change as the app.

`devDependencies` include `react`, `react-native`, and `@types/react` at those versions so
`tsc` can type-check `.tsx` files. Pin them to the peers.

Build with `tsc` to `dist`, the same shape as `packages/tokens`. `exports` is `types`
plus `default` pointing at `dist`. `files` is `["dist"]`. `sideEffects` is false. Do
not bundle React or React Native. `ThemeProvider.tsx` and the components compile to
JavaScript that imports them.

Public exports:

- `ThemeProvider` and its prop types
- `useTheme`
- `useThemedStyles`, `resolveThemedStyles`, `ThemedStylesTheme`
- `createStyles`, `MobileThemeStyles`
- `typography`, `TypographyRole`, `TypographyStyle`
- `spacing`, `radii`, and their key types
- `resolveColumns`, `resolveIsTablet`, `useResponsive`, `ResponsiveLayout`
- `LIGHT_UI_THEMES`, `isLightUiTheme`
- `Button`, `ButtonProps`, `ButtonVariant`
- `Divider`, `DividerProps`
- `LoadingSpinner`, `LoadingSpinnerProps`, `LoadingSpinnerSize`, `LoadingSpinnerVariant`

`createStyles` does not special-case `dark`. See the index for the Podverse override.

## Components

Lay out `src/` the way `packages/react-web/src` does: one folder per component
(`button/`, `divider/`, `loading-spinner/`), each with the component file. Put the
color and size choices in a pure function next to it (`buttonStyle.ts`,
`loadingSpinnerSize.ts`) that takes theme tokens and returns plain values. The
component calls that function and passes the result to `StyleSheet`. The pure function
is what the package tests cover.

Each component reads the active theme with `useTheme`, so it must render inside
`ThemeProvider`. No hex literal, no `screenLayout`, no `i18next`, no navigation import,
no icon library. Do not add Storybook. React Native Storybook would need a host app.

### Button

```ts
type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'link';

type ButtonProps = {
  label: string;
  onPress: (event: GestureResponderEvent) => void;
  variant: ButtonVariant;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  accessibilityLabel?: string;
  testID?: string;
};
```

- A `Pressable` with `accessibilityRole="button"`. The accessible name is
  `accessibilityLabel` when set, otherwise `label`. `accessibilityState` carries `busy`
  and `disabled`.
- `primary`, `secondary`, and `danger` fill with `button.primaryBg`,
  `button.secondaryBg`, and `button.dangerBg`. The label uses the matching
  `button.*Color`. `link` has no fill and no border, and its label is `text.accent`.
- Pill radius (`radii.round`). Padding from `spacing`. The label uses
  `typography.label`.
- `disabled` or `loading` blocks the press and dims the button. Pressing dims it too.
- `loading` keeps the button's size. The label stays in the layout but is hidden, and
  an `ActivityIndicator` in the label color is centered over it. The indicator is hidden
  from accessibility. The button carries `busy`.
- `fullWidth` stretches to the parent width. Otherwise the button is as wide as its
  label.
- No icons, no long press, no sizes. Add them when the next app needs them.

### Divider

```ts
type DividerProps = {
  withSpacing?: boolean;
  testID?: string;
};
```

A full-width `View` with a `StyleSheet.hairlineWidth` top border in `border.opaque`.
`withSpacing` adds `spacing['2xl']` below, the web value. Hidden from accessibility,
the same as a decorative rule.

### LoadingSpinner

```ts
type LoadingSpinnerSize = 'inline' | 'sm' | 'md' | 'lg' | 'xl';
type LoadingSpinnerVariant = 'default' | 'primary';

type LoadingSpinnerProps = {
  size?: LoadingSpinnerSize;
  variant?: LoadingSpinnerVariant;
  accessibilityLabel?: string;
  testID?: string;
};
```

- An `ActivityIndicator`. Default size is `md`. The diameters match web, at 16 points
  per rem: `inline` is `typography.label.lineHeight`, `sm` is `font-size-base`, `md` is
  `font-size-xl`, `lg` is `font-size-2xl`, and `xl` is `large-item-size`, all from the
  `@podverse/org-tokens` scale. Up to 20 points the native `small` indicator is used,
  and above that `large`. Native boxes are 20 and 36 points. The size function returns
  the native size and `scale = diameter / native box`, applied as a transform inside a
  frame of that diameter.
- `default` is `text.primary`. `primary` is `border.primary`, the web value.
- When `accessibilityLabel` is a non-empty string, the indicator has
  `accessibilityRole="progressbar"`, that label, `busy`, and a polite live region.
  Otherwise it is hidden from accessibility. The app passes the localized label.
- No centering wrapper. The caller places the spinner.

## Tests

Vitest in this package. Test files never import React Native at runtime. The
`react-native` devDependency is for type-checking only. Cover code that does not import
React Native:

- `createStyles('dark').screen.backgroundColor` is `getThemeTokens('dark').background.primary`
- `createStyles('dark').paneSheet.backgroundColor` is `background.secondary`
- `resolveColumns` is 1 below `md`, 2 from `md`, and 3 from `lg`
- `resolveIsTablet` is true at `md`
- `extendTheme` from `@podverse/org-tokens` can replace `screen.backgroundColor` on the
  object `createStyles` returns, which is the override Podverse will pass
- the button style function returns each variant's fill and label color from
  `getThemeTokens` for `dark` and `light`, and `link` has a transparent fill
- the spinner size function returns `small` for `inline` and `sm`, `large` for `md`
  through `xl`, and a diameter that grows with each step

Leave `useThemedStyles` and `ThemeProvider` tests in the Podverse app. That Vitest
setup already mocks React Native. The components have no render tests in this package.
The next app covers them with its own E2E.

## Free-software builds

Dependencies are `@podverse/org-tokens` plus the two peers. No native module, no Expo
module, no Maven coordinate, no `@react-native-firebase/*`, no `expo-iap`. Do not edit
`apps/mobile/fdroid/DRIFT.md` from this repo. Plan 02 reads that file and leaves it
unchanged when the new dependency cannot fail the scan.

## Publish

Add `.github/workflows/publish-org-react-native.yml` by copying
`.github/workflows/publish-org-tokens.yml`. Trigger on tag `org-react-native-v*`.
Publish `@podverse/org-react-native` from `packages/react-native`. Leave the tokens
workflow as it is.

Add `scripts/publish/release-react-native.sh` by copying `scripts/publish/release.sh`.
It reads `packages/react-native/package.json`, tags `org-react-native-vX.Y.Z`, and
prints the push commands. Keep `release.sh` limited to `@podverse/org-tokens`.

Do not run either script. Do not push a tag.

## Skill

Add a React Native section to `llm/skills/org-shared-design-layers/SKILL.md`. Create
that file when plan 05 has not landed it yet. The section says:

- Move theme runtime into `@podverse/org-react-native` only when it has no product
  pref, navigation, or layout constants.
- Keep Podverse screen gutters, chrome, and the dark screen exception in the app,
  applied with `extendTheme`.
- A component belongs here when the next mobile app needs it on its own screens, it
  mirrors the `@podverse/org-react-web` component of the same name, it reads only the
  package theme, and every string is a prop. Neither app has to render it first.
- Add variants and props when an app needs them, not ahead of time.
- Podverse switching to a package component is a separate change with its own issue,
  because it can change what a Podverse user sees.
- Do not add a dependency that would fail Podverse's free-software Android scan.

The description names both the web package and this one.

## Starter guide

Add `docs/react-native-app.md`. It tells a new Expo app how to wire the packages. It
links the sibling Podverse guide `apps/mobile/APPS-MOBILE.md` for the sections it
already owns (Toolchain, Dependency stack, Metro, i18n runtime, Testing, Device
matrix). Do not copy those sections.

The guide covers:

- Install `@podverse/org-tokens` and `@podverse/org-react-native` from npm. Do not use
  a `file:` link into org-shared. The app's install is standalone, the way Podverse
  `apps/mobile` is outside the root npm workspaces.
- Peer `react` and `react-native` must match this package. Bump them with the Expo SDK.
- Wrap the tree in `ThemeProvider`. The app owns reading and writing the theme pref.
  Default is `dark`. Do not follow the OS color scheme.
- Use `Button`, `Divider`, and `LoadingSpinner` from the package inside that provider.
  Pass every label already localized. App-only controls stay in the app.
- Load theme ids and token maps from `@podverse/org-tokens`. Pass localized theme
  labels in from the app. This package has no catalogs and no `i18next`.
- Metro must resolve `exports`. Podverse already sets
  `resolver.unstable_enablePackageExports` in `apps/mobile/metro.config.js`. A new app
  needs the same flag. Do not add a custom resolver for this package.
- E2E stays in the app. Podverse uses Maestro under `apps/mobile/e2e/`. Do not put
  flows in org-shared.

## Done when

`packages/react-native` builds and its tests pass locally. `dist` exports the theme
runtime and the three components. The skill section and
`docs/react-native-app.md` are in the same commit. The pull request into `main` is open. The operator has
the release commands below and the tag is not pushed.

Operator, from the **Org Shared Root** tab, after the pull request is merged. The release
script may commit on `main` and this push is that ship step:

```bash
./scripts/publish/release-react-native.sh 0.1.0
git push origin main
git push origin org-react-native-v0.1.0
```

Wait until `npm view @podverse/org-react-native@0.1.0 version` prints `0.1.0` before
starting plan 02.
