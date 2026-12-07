# @podverse/org-react-web

Presentational React components shared by the web apps. Version 0.1.0.

## Release

Merging a pull request into `main` publishes this package. Leave `version` unchanged
for a patch. Set `version` above the version on npm for a minor or major. CI creates
the tag `org-react-web-vX.Y.Z`. Do not tag or publish by hand.

The package depends on `@podverse/org-tokens` and does not import `tokens.css`. The app
loads that sheet. Component CSS uses the custom properties by name.

## Use

Peer dependencies are `react` and `react-dom` at `^19.3.1`, the range both Podverse and
MetaBoost already accept.

```ts
import { Button, Divider, LoadingSpinner } from '@podverse/org-react-web';
```

The package entry imports `style.css`. `sideEffects` lists that sheet and `dist/index.js`,
so a bundler keeps the styles. `./style.css` is the same sheet when an app loads it on
its own.

`Divider` is an `hr` with `role="separator"`. `withSpacing` adds a bottom margin of
`var(--spacing-2xl)`. The line is 1px `var(--border-color-opaque)`.

`LoadingSpinner` sizes are `inline`, `sm`, `md`, `lg`, and `xl` (default `md`). Pass
`ariaLabel` to expose `role="status"` and that name. Omit it and the spinner is
`aria-hidden`. `variant="primary"` uses `var(--border-color-primary)`. The default color
is `currentColor`. The spinner is CSS. It does not load an icon font.

`Button` renders a `<button>`. `variant` is required: `primary`, `secondary`, `danger`,
or `link`. `loading` sets `aria-busy`, disables the button, and keeps the label mounted.

Text is a prop. These components do not fetch, route, read cookies, or import `next`.

## Build

From the org-shared root, with Node 24:

```bash
npm run build -w @podverse/org-react-web
npm run test -w @podverse/org-react-web
```

Storybook 11 for this package. It loads `@podverse/org-tokens/css/tokens.css`, and the
script builds that package first:

```bash
npm run storybook -w @podverse/org-react-web
```

Vite library mode writes `dist`. `react` and `react-dom` stay external.
