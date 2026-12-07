# 02 — Podverse adopts `@podverse/org-constants`

Podverse only. One worktree from `origin/develop`, one pull request into `develop`.
Do not edit the primary Podverse checkout.

Start only after `@podverse/org-constants@0.1.0` is on npm and its export is a value
Podverse already copies. Do not republish it. If Podverse does not copy that value,
stop. This plan does not apply.

## Checkout

From the directory that contains the Podverse checkout (`PV_ROOT`):

```bash
git -C podverse fetch origin develop
git -C podverse worktree add -b feature/org-constants ../podverse_feature_org_constants origin/develop
```

`git -C podverse rev-parse HEAD:org-shared` and `git -C podverse/org-shared rev-parse HEAD`
must match before the first edit. When the folder is behind the record, stop and tell
the operator to run `git submodule update --init --recursive` from the worktree root.

Work in `../podverse_feature_org_constants`. Allow direnv there before `npm` or `node`.

## Edits

Add `"@podverse/org-constants": "0.1.0"` to the workspace package that owns the local
copy. The pin is exact, with no caret or tilde (`org-packages-release`). Podverse and
MetaBoost pin the same version. Today the constants folder is `packages/helpers`. If the value lives somewhere
else when you start, add the dependency there instead.

Replace the local definition with a re-export of the package symbol, under the name
call sites already import. Do not edit those call sites. Do not change the value.

If `apps/mobile` imports that symbol, or imports a helpers subpath that pulls it in,
add the same dependency to `apps/mobile/package.json` and run
`npm --prefix apps/mobile install`. Metro resolves from `apps/mobile/node_modules`, not
the root install. Leave the mobile lockfile alone when mobile does not import it.

After a root workspace manifest change, regenerate the Linux lockfile with
`./scripts/development/update-lockfile-linux.sh` and commit `package-lock.json`. There
is no `make sync_lockfile` target.

Do not move `SUPPORTED_LOCALES`, `databaseConstants`, `serverEnv`, or the embed-demo
files unless the published package actually exports that value and both copies match.
Theme ids stay on `@podverse/org-tokens`.

No scratchpad entry. No GitHub issue. The exported value is unchanged.

## Git

Commit on `feature/org-constants`. Push `git push -u origin feature/org-constants`.
Open the pull request into `develop`. Merge with
`gh pr merge --repo podverse/podverse --merge <number>`. No force push. No squash.
When `validate` is absent, merge with `--admin`. When `validate` is failing, stop.

Do not run tests. After the merge, give the operator this from the **Root** tab:

```bash
git checkout develop
git pull origin develop
npm run build:packages
npm run test -w @podverse/helpers
```

Add `npm --prefix apps/mobile run test` on the **Mobile** tab only when `apps/mobile`
gained the dependency.
