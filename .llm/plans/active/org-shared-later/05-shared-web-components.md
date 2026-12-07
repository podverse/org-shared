# 05 — Shared web components

Detailed plan for `@podverse/org-react-web`. Writing this file is the whole of prompt 05.
Do not implement it in the same turn.

## Gate

Do not start `05-shared-web-components/01` until the operator says one of the three
components below has shipped in a release of both products. On the day this plan was
written that gate is closed: MetaBoost has staging tags and no formal `X.Y.Z` tag, and
`LoadingSpinner` on `origin/develop` was last edited on 2026-12-04. Podverse's latest
formal tag is `5.5.2`.

`01` publishes the package. `02` and `03` wait until `@podverse/org-react-web@0.1.0` is
on the npm registry. Do not republish a version that is already there.

## What this set changes

A presentational React package in org-shared, then a thin wrapper in each product UI
package. Text stays a prop. The package does not fetch, route, read cookies, or import
`@podverse/ui` or `@metaboost/ui`.

Only three components move. Modal and `TableWithFilter` stay in each repo. MetaBoost
`TableWithFilter` imports `next/navigation`, `@metaboost/helpers`, and cookie helpers.
Podverse `TableWithFilter` imports sort-pref cookie types, `Checkbox`, `Pagination`, and
a pagination-labels object. Modal's props differ (`isOpen` and `ModalActions` in
Podverse; `withBackdrop` and `clickThrough` in MetaBoost).

Same-purpose names that this set does not move: `Tabs`, `NavBar`, `Link`,
`CheckboxField`, and the dropdowns (`DropdownMenu` in Podverse, `Dropdown` in
MetaBoost). Re-run the inventory before a later plan adds one of them.

## Order

| File | Repo | Branch |
| --- | --- | --- |
| [01-package.md](05-shared-web-components/01-package.md) | org-shared | `feature/org-react-web` |
| [02-podverse-adopt.md](05-shared-web-components/02-podverse-adopt.md) | podverse | `feature/org-react-web` |
| [03-metaboost-adopt.md](05-shared-web-components/03-metaboost-adopt.md) | metaboost | `feature/org-react-web` |

`01` also adds the `org-shared-design-layers` skill. One prompt at a time. `02` and `03`
are independent after `01` is on npm.

## Clean branches

org-shared uses a worktree on `feature/org-react-web` and a pull request into `main`.
Do not commit on `main`.

Podverse and MetaBoost each get one worktree from `origin/develop` and one pull request
into `develop`. Do not edit the primary checkout of either repo. The implementing agent
commits, pushes, and merges that pull request with a merge commit. No force push. No
`--admin` while a required check is failing. `validate` runs only after a maintainer
comments `/test`. When that check is absent, merge with `--admin` the same way plan 03
did. Do not comment `/test`. Do not squash.

Podverse behavior changes get a GitHub issue before the first product edit. The commit
message includes `#<number>`.

Do not run Podverse or MetaBoost tests. End each adoption with the operator commands in
that file, and name the terminal tab from `org-shared/.vscode/terminals.json`.

## Common APIs

Re-read both source files before editing. The comparison below is from `develop` on
2026-12-06. Paths:

- Podverse `packages/ui/src/components/layout/Divider/Divider.tsx`
- MetaBoost `packages/ui/src/components/layout/Divider/Divider.tsx`
- Podverse `packages/ui/src/components/layout/LoadingSpinner/LoadingSpinner.tsx`
- MetaBoost `packages/ui/src/components/feedback/LoadingSpinner/LoadingSpinner.tsx`
- Podverse `packages/ui/src/components/button/Button/Button.tsx`
- MetaBoost `packages/ui/src/components/form/Button/Button.tsx`

### Divider

| | Podverse | MetaBoost |
| --- | --- | --- |
| Props | `className?`, `withSpacing?` | every `HTMLAttributes` of `hr` |
| Markup | `<hr>` | `<hr role="separator">` |
| Line | `border-color: var(--border-color-opaque)` | `color-mix` of `--color-border` at 55% |
| Space | `withSpacing` sets `margin-bottom: var(--spacing-2xl)` | margin 0 |

Org props: `className?`, `withSpacing?` (default false), and the remaining `hr`
attributes except `role`. The component sets `role="separator"`. The line is `1px` using
`var(--border-color-opaque)`, full width, margin 0 unless `withSpacing`.

MetaBoost call sites are `<Divider />` only (`BucketAdminsView`, the story). Podverse
call sites pass `className` or `withSpacing`. Neither set of call sites has to change.
MetaBoost's 55% mix goes away when the wrapper renders the org divider. Say that in the
MetaBoost scratchpad.

`withSpacing` stays. Podverse settings sections use it so the gap below the rule is
`--spacing-2xl`. Dropping it would change those screens.

### LoadingSpinner

| | Podverse | MetaBoost |
| --- | --- | --- |
| Size | `inline`, `small`, `medium`, `large` | `sm`, `md`, `lg`, `xl` |
| Name | `ariaLabel?`, or `decorative` | `ariaLabel` required |
| Look | `react-icons` `FaSpinner` | Font Awesome CSS class `fa-spinner` |
| Variant | none | `default` or `primary` |

Org props:

- `size?: 'inline' | 'sm' | 'md' | 'lg' | 'xl'` default `'md'`
- `ariaLabel?: string` — set `role="status"` and the accessible name when present; when
  absent, `aria-hidden`
- `variant?: 'default' | 'primary'` default `'default'`
- `className?`

Draw the spinner with CSS. Do not depend on `react-icons` or Font Awesome. Default color
is `currentColor`. `primary` sets the color to `var(--border-color-primary)`.

Each repo wrapper keeps that repo's public props and maps them:

- Podverse `small` → `sm`, `medium` → `md`, `large` → `lg`, `inline` stays. `decorative`
  and an empty `ariaLabel` omit `ariaLabel` on the org component.
- MetaBoost keeps `ariaLabel` required and passes `sm` / `md` / `lg` / `xl` through.

Call sites stay on the repo wrapper. Podverse overlay components keep importing the
wrapper's size type.

### Button

Shared variants are `primary`, `secondary`, `danger`, and `link`. Everything else stays
in the repo.

| | Podverse | MetaBoost |
| --- | --- | --- |
| Default variant | `primary` | `secondary` |
| Loading | `isLoading` keeps the label and the bounds | `loading` sets `disabled` and `aria-busy` |
| Extra | `href` renders `<a>`, icon, block, mini*, warning, success, outline, description, error | separate `ButtonLink` |

Org `Button` renders a `<button>` only. `variant` is required, so neither product
default leaks into the other. `loading` (default false) sets `aria-busy`, disables the
button, and keeps the label mounted so the bounds do not jump.

`@podverse/ui` `Button` keeps its current props, including the default `primary`. For
`primary`, `secondary`, `danger`, and `link` it renders the org button. Every other
variant keeps the markup that is already in that file. `href` still renders an `<a>` in
the Podverse file. `@metaboost/ui` `Button` keeps its default `secondary` and
`ButtonLink` stays in that package. Call sites that omit `variant` do not change.

## Done when

The three files in `05-shared-web-components/` are on org-shared `main`, this index
replaces the stub, and nothing in `packages/react-web` exists yet.
