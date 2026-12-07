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

Build with `tsc` to `dist`, the same shape as `packages/tokens`. `exports` is `types`
plus `default` pointing at `dist`. `files` is `["dist"]`. `sideEffects` is false. Do
not bundle React or React Native. `ThemeProvider.tsx` compiles to JavaScript that
imports them.

Public exports:

- `ThemeProvider` and its prop types
- `useTheme`
- `useThemedStyles`, `resolveThemedStyles`, `ThemedStylesTheme`
- `createStyles`, `MobileThemeStyles`
- `typography`, `TypographyRole`, `TypographyStyle`
- `spacing`, `radii`, and their key types
- `resolveColumns`, `resolveIsTablet`, `useResponsive`, `ResponsiveLayout`
- `LIGHT_UI_THEMES`, `isLightUiTheme`

`createStyles` does not special-case `dark`. See the index for the Podverse override.

## Tests

Vitest in this package, with no `react-native` devDependency. Cover code that does not
import React Native at runtime:

- `createStyles('dark').screen.backgroundColor` is `getThemeTokens('dark').background.primary`
- `createStyles('dark').paneSheet.backgroundColor` is `background.secondary`
- `resolveColumns` is 1 below `md`, 2 from `md`, and 3 from `lg`
- `resolveIsTablet` is true at `md`
- `extendTheme` from `@podverse/org-tokens` can replace `screen.backgroundColor` on the
  object `createStyles` returns, which is the override Podverse will pass

Leave `useThemedStyles` and `ThemeProvider` tests in the Podverse app. That Vitest
setup already mocks React Native.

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
- Do not add a component to this package until a second app has the same props.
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
- Load theme ids and token maps from `@podverse/org-tokens`. Pass localized theme
  labels in from the app. This package has no catalogs and no `i18next`.
- Metro must resolve `exports`. Podverse already sets
  `resolver.unstable_enablePackageExports` in `apps/mobile/metro.config.js`. A new app
  needs the same flag. Do not add a custom resolver for this package.
- E2E stays in the app. Podverse uses Maestro under `apps/mobile/e2e/`. Do not put
  flows in org-shared.

## Done when

`packages/react-native` builds and its tests pass locally. The skill section and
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
