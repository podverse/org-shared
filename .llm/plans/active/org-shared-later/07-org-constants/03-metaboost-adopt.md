# 03 — MetaBoost adopts `@podverse/org-constants`

MetaBoost only. One worktree from `origin/develop`, one pull request into `develop`.
Do not edit the primary MetaBoost checkout.

Start only after `@podverse/org-constants@0.1.0` is on npm and its export is a value
MetaBoost already copies. Do not republish it. If MetaBoost does not copy that value,
stop. This plan does not apply. Do not file a GitHub issue.

## Checkout

From the directory that contains the MetaBoost checkout (`PV_ROOT`):

```bash
git -C metaboost fetch origin develop
git -C metaboost worktree add -b feature/org-constants ../metaboost_feature_org_constants origin/develop
```

`git -C metaboost rev-parse HEAD:org-shared` and `git -C metaboost/org-shared rev-parse HEAD`
must match before the first edit. When the folder is behind the record, stop and tell
the operator to run `git submodule update --init --recursive` from the worktree root.

Work in `../metaboost_feature_org_constants`. Allow direnv there before `npm` or `node`.

## Edits

Add `"@podverse/org-constants": "0.1.0"` to the workspace package that owns the local
copy. The pin is exact, with no caret or tilde (`org-packages-release`). Podverse and
MetaBoost pin the same version. Today locale constants live in `packages/helpers`. If the published value lives
somewhere else, add the dependency on that package instead.

Replace the local definition with a re-export of the package symbol, under the name
call sites already import (`ALL_AVAILABLE_LOCALES`, `DEFAULT_LOCALE`, or whatever name
this repo uses). Do not edit those call sites. Do not change the value. `packages/helpers`
already re-exports locale constants from `src/index.ts`. Keep that path working.

Do not move `ALL_AVAILABLE_LOCALES` unless the published list is exactly `en-US`, `es`
and Podverse has agreed to that same list. Pagination, search debounce, field lengths,
roles, auth messages, and time units stay in this repo.

After the manifest change, regenerate the Linux lockfile with
`./scripts/development/update-lockfile-linux.sh` and commit `package-lock.json`.

No scratchpad entry. The exported value is unchanged.

## Git

Commit on `feature/org-constants`. Push `git push -u origin feature/org-constants`.
Open the pull request into `develop`. Merge with
`gh pr merge --repo podverse/metaboost --merge <number>`. No force push. No squash.
When `validate` is absent, merge with `--admin`. When `validate` is failing, stop.

Do not run tests. After the merge, give the operator this from the **Metaboost Root**
tab:

```bash
git checkout develop
git pull origin develop
npm run build:packages
npm run test -w @metaboost/helpers
```
