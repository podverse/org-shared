# 02 — Podverse adopts `@podverse/org-react-web`

Shipped on `develop` in pull request 638.

Podverse only. One worktree from `origin/develop`, one pull request into `develop`.
Do not edit the primary Podverse checkout.

Start only after `@podverse/org-react-web@0.1.0` is on npm. Do not republish it.
Re-read the three component files named in the index before editing. If a prop the
index describes has changed, stop and update the index instead of guessing.

## Checkout

From the directory that contains the Podverse checkout (`PV_ROOT`):

```bash
git -C podverse fetch origin develop
git -C podverse worktree add -b feature/org-react-web ../podverse_feature_org_react_web origin/develop
```

`git -C podverse rev-parse HEAD:org-shared` and `git -C podverse/org-shared rev-parse HEAD`
must match before the first edit. When the folder is behind the record, stop and tell
the operator to run `git submodule update --init --recursive` from the worktree root.

Work in `../podverse_feature_org_react_web`. Allow direnv there before `npm` or `node`.

## Issue

Search open issues first. When none covers this, create one with `gh issue create` on
`podverse/podverse` before the first product edit. Title it for the three controls a
person sees: the divider, the loading spinner, and the shared button variants. The
default button variant stays primary. Podverse-only variants stay in `@podverse/ui`.
The commit subject ends with `#<number>`.

## Edits

Add `"@podverse/org-react-web": "^0.1.0"` to `packages/ui`.

Keep the public components in place and make each a wrapper:

- `packages/ui/src/components/layout/Divider/Divider.tsx` renders org `Divider`. Keep
  `className` and `withSpacing`.
- `packages/ui/src/components/layout/LoadingSpinner/LoadingSpinner.tsx` renders org
  `LoadingSpinner`. Map `small` → `sm`, `medium` → `md`, `large` → `lg`. `inline`
  stays. `decorative` or an empty `ariaLabel` omits `ariaLabel`.
- `packages/ui/src/components/button/Button/Button.tsx` renders org `Button` for
  `primary`, `secondary`, `danger`, and `link`, passing `loading` from `isLoading`.
  The default variant stays `primary`. `href` still renders an `<a>` in this file.
  warning, success, outline, linkInline, mini, and the other variants keep their
  current markup.

Do not change call sites. Do not move Modal, `TableWithFilter`, or any other component.

Bump the `org-shared` submodule to the `main` commit that contains
`llm/skills/org-shared-design-layers/SKILL.md`. From the worktree root run
`./org-shared/llm/link-into-consumer.sh` and commit the new symlink with the pointer.
A body edit inside `org-shared/` is a mistake. The skill change belongs in the
org-shared pull request from plan 01, after that pull request is merged.

Update `packages/ui` unit tests that assert spinner markup or button loading so they
follow the wrapper. Add a test that `withSpacing` still reaches the org divider and
that a `primary` button renders the org button.

After adding the dependency, regenerate the Linux lockfile with
`./scripts/development/update-lockfile-linux.sh` and commit `package-lock.json`. There
is no `make sync_lockfile` target. `apps/mobile` does not import these components.
Leave `apps/mobile/package-lock.json` alone unless `npm ls` shows the new package
pulled in there.

Append `release-notes/scratchpad/feature-org-react-web.md`. The spinner glyph and the
divider rule now come from `@podverse/org-react-web`. Button defaults and Podverse-only
variants look the same. Surfaces: web, management-web. Operator steps: none.

## Git

Commit on `feature/org-react-web`. Push `git push -u origin feature/org-react-web`.
Open the pull request into `develop`. Merge with `gh pr merge --repo podverse/podverse
--merge <number>`. No force push. No squash. When `validate` is absent, merge with
`--admin`. When `validate` is failing, stop.

Do not run tests. After the merge, give the operator this from the **Root** tab:

```bash
git checkout develop
git pull origin develop
npm run build:packages
npm run test -w @podverse/ui
make e2e_test_web_report_spec SPEC=e2e/settings-notifications.spec.ts
```

The notifications settings page renders `Divider` with `withSpacing`. Open
`.artifacts/e2e-reports/latest/index.html`.

Recommend a short issue comment and `gh issue close` only after the merge is on
`develop`. Do not run those commands.
