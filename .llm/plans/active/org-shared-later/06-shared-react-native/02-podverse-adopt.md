# 02 — Podverse adopts `@podverse/org-react-native`

Podverse only. One worktree from `origin/develop`, one pull request into `develop`.
Do not edit the primary Podverse checkout. Do not edit MetaBoost.

Start only after `@podverse/org-react-native@0.1.0` is on npm. Do not republish it.
Re-read the theme files named in the index on `origin/develop` before editing. The
primary checkout can be behind that branch.

## Checkout

From the directory that contains the Podverse checkout (`PV_ROOT`):

```bash
git -C podverse fetch origin develop
git -C podverse worktree add -b feature/org-react-native ../podverse_feature_org_react_native origin/develop
```

`git -C podverse rev-parse HEAD:org-shared` and `git -C podverse/org-shared rev-parse HEAD`
must match before the first edit. When the folder is behind the record, stop and tell
the operator to run `git submodule update --init --recursive` from the worktree root.

Work in `../podverse_feature_org_react_native`. Allow direnv there before `npm` or `node`.

## Edits

Add `"@podverse/org-react-native": "0.1.0"` to `apps/mobile/package.json`, next to
`@podverse/org-tokens`. The pin is exact, with no caret or tilde (`org-packages-release`).
Use the version `npm view @podverse/org-react-native version` prints when it is above
`0.1.0`. Then, from the worktree root:

```bash
npm --prefix apps/mobile install
```

That updates `apps/mobile/package-lock.json` only. Do not run
`./scripts/development/update-lockfile-linux.sh` unless a root workspace manifest
changed. Do not add this package to `scripts/mobile/eas-build-pre-install.sh`. That
list is `file:` packages. This one comes from npm, the same way `@podverse/org-tokens`
does.

Adopt the theme runtime only. Do not import `Button`, `Divider`, or `LoadingSpinner`
from the package. Podverse `components/primitives/Button.tsx`, `LoadingSection`, and the
`ActivityIndicator` call sites stay as they are.

Keep every screen import pointed at `apps/mobile/src/theme/`. Those modules re-export
the package, except the files the index says stay here.

`ThemeProvider.tsx` renders the package provider. `readTheme` and `writeTheme` call
`readUIThemePref` and `writeUIThemePref`. `extendStyles` uses `extendTheme` so `dark`
still matches `createStyles.test.ts`: screen `background.secondary`, pane sheet
`background.primary`.

`createStyles.ts` re-exports the package function and also exports the Podverse
wrapper the test imports, so the dark assertions stay true. Name the wrapper so the
test file does not start expecting the unextended colors.

`resolveColumns.ts` re-exports `resolveColumns` and `resolveIsTablet` from the package
and keeps `resolveGridColumns`, `resolveGridCellWidth`, and `resolveFeedListColumns`
in this file.

`useNavigationTheme.ts` stays. It already builds a React Navigation theme from
`useTheme`. Point that hook at the re-export.

Read `apps/mobile/fdroid/DRIFT.md`. This change adds no native module, Expo module, or
Maven dependency. Leave that file unchanged.

Update the theme bullets so they name this package for the runtime and
`@podverse/org-tokens` for token maps:

- `apps/mobile/AGENTS.md` allowlist
- `.cursor/rules/mobile-react-native.mdc`
- `.cursor/skills/mobile-theme-parity/SKILL.md`

Re-read each file first. Plan 03 already switched token imports to
`@podverse/org-tokens`. Do not write `@podverse/design-tokens` back.

Bump the `org-shared` submodule to the `main` commit that contains the skill section
and `docs/react-native-app.md`. From the worktree root run
`./org-shared/llm/link-into-consumer.sh` and commit the new symlink with the pointer.

`apps/mobile/metro.config.js` already sets `unstable_enablePackageExports`. Do not add
a resolver for this package. `watchFolders` stays on in-repo `packages/`. An npm
package resolves from `apps/mobile/node_modules`.

No scratchpad entry. No GitHub issue. If a dark-theme assertion has to change, stop
and say so. That is no longer this plan.

## Git

Commit on `feature/org-react-native`. Push
`git push -u origin feature/org-react-native`. Open the pull request into `develop`.
Merge with `gh pr merge --repo podverse/podverse --merge <number>`. No force push. No
squash. When `validate` is absent, merge with `--admin`. When `validate` is failing,
stop.

Do not run tests. After the merge, give the operator this from the **Mobile** tab:

```bash
git checkout develop
git pull origin develop
npm --prefix apps/mobile run test -- src/theme
```

Maestro is not part of this change. The screens render the same styles.
