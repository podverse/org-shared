# 03 — MetaBoost adopts `@podverse/org-react-web`

Shipped on `develop` in pull request 131.

MetaBoost only. One worktree from `origin/develop`, one pull request into `develop`.
Do not edit the primary MetaBoost checkout.

Start only after `@podverse/org-react-web@0.1.0` is on npm. Do not republish it.
Re-read the three component files named in the index before editing. If a prop the
index describes has changed, stop and update the index instead of guessing.

## Checkout

From the directory that contains the MetaBoost checkout (`PV_ROOT`):

```bash
git -C metaboost fetch origin develop
git -C metaboost worktree add -b feature/org-react-web ../metaboost_feature_org_react_web origin/develop
```

`git -C metaboost rev-parse HEAD:org-shared` and `git -C metaboost/org-shared rev-parse HEAD`
must match before the first edit. When the folder is behind the record, stop and tell
the operator to run `git submodule update --init --recursive` from the worktree root.

Work in `../metaboost_feature_org_react_web`. Allow direnv there before `npm` or `node`.

Do not file a GitHub issue.

## Edits

Add `"@podverse/org-react-web": "^0.1.0"` to `packages/ui`.

Keep the public components in place and make each a wrapper:

- `packages/ui/src/components/layout/Divider/Divider.tsx` renders org `Divider`. Keep
  the `hr` attribute spread. The org component sets `role="separator"`. Call sites are
  `<Divider />` in `BucketAdminsView` and the story. Leave them.
- `packages/ui/src/components/feedback/LoadingSpinner/LoadingSpinner.tsx` renders org
  `LoadingSpinner`. Keep `ariaLabel` required. Pass `sm`, `md`, `lg`, and `xl` through.
  Keep `variant`.
- `packages/ui/src/components/form/Button/Button.tsx` renders org `Button` for
  `primary`, `secondary`, `danger`, and `link`. The default variant stays `secondary`.
  Map `loading` through. `ButtonLink` stays in this package and does not import the
  org button.

The divider line becomes `var(--border-color-opaque)`. The 55% `color-mix` of
`--color-border` goes away. The spinner is the CSS spinner from the org package, not
the Font Awesome class. Button defaults look the same.

Do not change call sites. Do not move Modal, `TableWithFilter`, `Pagination`, or
`ConfirmDeleteModal`.

Bump the `org-shared` submodule to the `main` commit that contains
`llm/skills/org-shared-design-layers/SKILL.md`. From the worktree root run
`./org-shared/llm/link-into-consumer.sh` and commit the new symlink with the pointer.

Update `packages/ui` unit tests and the Storybook stories that assert the old spinner
class or the old divider border so they follow the wrapper. Stories stay in this
package. They render the wrapper, which renders the org component.

After adding the dependency, regenerate the Linux lockfile with
`./scripts/development/update-lockfile-linux.sh` and commit `package-lock.json`.

Append `release-notes/scratchpad/feature-org-react-web.md`. Surfaces: web,
management-web. The divider uses the shared border token, and the loading spinner uses
the shared CSS spinner. Button defaults and `ButtonLink` look the same. Operator
steps: none.

## Git

Commit on `feature/org-react-web`. Push `git push -u origin feature/org-react-web`.
Open the pull request into `develop`. Merge with `gh pr merge --repo podverse/metaboost
--merge <number>`. No force push. No squash. When `validate` is absent, merge with
`--admin`. When `validate` is failing, stop.

Do not run tests. After the merge, give the operator this from the **Metaboost Root**
tab:

```bash
git checkout develop
git pull origin develop
npm run build:packages
npm run test -w @metaboost/ui
make e2e_test_web_report_spec SPEC=e2e/bucket-settings-bucket-owner.spec.ts
```

The bucket settings admins tab renders `Divider`. Open
`.artifacts/e2e-reports/latest/web/index.html`.

Storybook, when the operator wants to see the three wrappers, runs from the
**Metaboost Tools** tab:

```bash
npm run storybook -w @metaboost/ui
```
