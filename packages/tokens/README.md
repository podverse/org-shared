# @podverse/org-tokens

Shared design tokens for web and React Native. Version 0.1.0.

## Release

Merging a pull request into `main` publishes this package. Leave `version` unchanged
for a patch. Set `version` above the version on npm for a minor or major. CI creates
the tag `org-tokens-vX.Y.Z`. Do not tag or publish by hand.

`dark`, `light`, `dracula`, `violet`, `ember`, and `dawn` reproduce the Podverse theme
values. `graphite` and `graphite-light` are the gray palette: graphite is the dark gray
theme, graphite-light is the light gray theme. The property names are the Podverse semantic
names.

## Use

From a repo that depends on this package:

```css
@import '@podverse/org-tokens/css/tokens.css';
```

`tokens.css` sets the scale on `:root`, then the dark theme on `:root, [data-ui-theme='dark']`,
then one `[data-ui-theme='…']` block per other theme. `css/theme-<id>.css` is that theme alone.
Sass aliases live in `scss/_tokens.scss` (`$color-text` and the other names from Podverse
`_variables.scss`). Breakpoints stay with the app.

```ts
import { getThemeTokens } from '@podverse/org-tokens';

const tokens = getThemeTokens('dark');
tokens.background.primary;
tokens.spacing.md;
tokens.radii.sm;
```

`getThemeTokens` returns the nested color map plus numeric spacing and radii. A value that is
exactly `var(--name)` is replaced with that token's value. Gradients that mention `var()` stay
CSS strings and are not on this map. `UITheme` is `ThemeId`. `ALL_POSSIBLE_THEMES` is
`ALL_THEME_IDS`. Spacing and radii numbers are the rem scale at a 16px root (`0.625rem` is 10,
`100rem` is 1600). `breakpoints` is `sm` 0, `md` 600, `lg` 900.

`extendTheme(base, overrides)` deep-merges an override onto a copy of the base.

## Build

From the org-shared root, with Node 24:

```bash
npm run build -w @podverse/org-tokens
npm run test -w @podverse/org-tokens
```

`tsc` writes `dist/index.js` and the declarations. The CSS script then writes `dist/css` and
`dist/scss`. Tests read that CSS. The parity test reads the Podverse checkout at
`../../../podverse/packages/ui/src/styles` and skips, with a message, when that directory is
absent.

## Graphite derivations

A MetaBoost color that already has a semantic name is copied. `#fff` is stored as `#ffffff`
and `#666` as `#666666`. A name MetaBoost does not set is derived. Derived colors meet the
contrast of the matching Podverse dark value (graphite) or light value (graphite-light).
A copied MetaBoost pair is left as MetaBoost defined it, including when that pair is below
the Podverse floor. Contrast below is WCAG relative luminance.

### Copied from the gray palette

| MetaBoost property | Semantic name | graphite | graphite-light |
| --- | --- | --- | --- |
| `--color-bg` | `--background-color-primary` | `#1a1a1a` | `#ffffff` |
| `--color-bg-muted` | `--background-color-tertiary` | `#262626` | `#f5f5f5` |
| `--color-text` | `--text-color-primary` | `#f5f5f5` | `#1a1a1a` |
| `--color-text-muted`, `--color-chip-text` | `--text-color-secondary` | `#a3a3a3` | `#666666` |
| `--color-border` | `--border-color-tertiary` | `#404040` | `#e0e0e0` |
| `--color-navbar-bg`, `--color-chip-bg` | `--background-color-quaternary` | `#2d2d2d` | `#e8e8e8` |
| `--color-primary` | `--border-color-primary` | `#60a5fa` | `#2563eb` |
| `--color-primary-hover` | `--text-color-link-hover` | `#3b82f6` | `#1d4ed8` |
| `--color-on-primary` | `--text-color-tertiary` | `#ffffff` | `#ffffff` |
| `--color-error` | `--text-color-danger` | `#ef4444` | `#dc2626` |
| `--color-success` | `--text-color-success` | `#22c55e` | `#16a34a` |

Accent and link are `var(--border-color-primary)`, so they follow the primary blue.

These MetaBoost properties are not semantic tokens. `--color-overlay-backdrop` and
`--color-overlay-backdrop-opaque` are modal scrims. `--background-color-opaque` is a
translucent surface tint, not that scrim. `--textarea-min-rows` is not a color. An app that
needs those three keeps them as its own overrides.

### Derived

`var(--…)` in the value column points at a token in the same theme.

| Semantic name | graphite | graphite-light | Why |
| --- | --- | --- | --- |
| `--background-color-secondary` | `#000000` | `#ffffff` | Graphite uses the darkest neutral. `#f5f5f5` on `#000000` is 19.26:1; the Podverse dark text-on-black floor is 21:1, and the shortfall is the mapped text (`#f5f5f5`, not white). Graphite Light's page is already white, so the second surface matches it. |
| `--background-color-special` | `#1a2330` | `#dbe7f5` | Blue-gray surface. `#f5f5f5` on `#1a2330` is 14.52:1 (Podverse dark floor 14.29). `#1a1a1a` on `#dbe7f5` is 13.89:1 (Podverse light floor 13.11). |
| `--background-color-opaque` | `rgba(255, 255, 255, 0.15)` | `rgba(0, 0, 0, 0.08)` | Same surface tint as Podverse dark and light. |
| `--background-color-glow` | `rgba(15, 23, 42, 0.55)` | `rgba(200, 215, 245, 0.6)` | Over `#1a1a1a` the dark wash is about `#141823`, and `#f5f5f5` on that is 16.26:1 (floor 16.10). The light wash over white, under `#1a1a1a`, is 14.01:1 (floor 12.46). Secondary buttons do not use this wash. |
| `--background-color-contrast` | `#ffffff` | `var(--text-color-primary)` | Inverse surface. Graphite Light's inverse is the text ink `#1a1a1a`. |
| `--background-color-error` | `rgba(239, 68, 68, 0.18)` | `rgba(220, 38, 38, 0.12)` | Error wash. Alpha matches Podverse dark (0.18) and light (0.12). |
| `--background-color-success` | `rgba(34, 197, 94, 0.18)` | `rgba(22, 163, 74, 0.12)` | Success wash, same alphas. |
| `--background-color-warning` | `rgba(255, 184, 77, 0.18)` | `rgba(230, 126, 34, 0.12)` | Amber wash. The gray palette has no warning hue. |
| `--border-color-secondary` | `#ffffff` | `var(--text-color-primary)` | Strong border. White on `#1a1a1a` is 17.40:1. The Podverse dark floor is 19.85:1; white is the maximum on this page. |
| `--border-color-warning` | `var(--text-color-warning)` | `var(--text-color-warning)` | Same amber as warning text. |
| `--border-color-error` | `#dc2626` | `#b91c1c` | `#dc2626` on `#1a1a1a` is 3.60:1 (floor 2.77). `#b91c1c` on white is 6.47:1 (floor 4.99). `#dc2626` on white is 4.83:1, under that floor, so the light border is darker than the error text. |
| `--border-color-opaque` | `rgba(255, 255, 255, 0.15)` | `rgba(0, 0, 0, 0.12)` | Same opaque border as Podverse dark and light. |
| `--box-shadow-focus` | `0 0 0 4px rgba(96, 165, 250, 0.4)` | `0 0 0 4px rgba(37, 99, 235, 0.3)` | Ring in the primary blue. Alpha 0.4 on dark and 0.3 on light, matching Podverse. |
| `--tab-focus-ring-color` | `rgba(96, 165, 250, 0.4)` | `rgba(37, 99, 235, 0.3)` | Same colors as the focus shadow. |
| `--text-color-accent` | `var(--border-color-primary)` | `var(--border-color-primary)` | Accent is the primary blue. |
| `--text-color-link` | `var(--border-color-primary)` | `var(--border-color-primary)` | Link is the primary blue. |
| `--text-color-contrast` | `var(--background-color-primary)` | `#ffffff` | Ink on the contrast surface. `#1a1a1a` on white is 17.40:1 (floor 12.63). White on `#1a1a1a` is 17.40:1 (floor 15.46). |
| `--text-color-highlighted` | `var(--text-color-warning)` | `var(--text-color-warning)` | Highlight uses the warning amber. |
| `--text-color-warning` | `#ffb84d` | `#e67e22` | `#ffb84d` on `#1a1a1a` is 10.12:1 (Podverse dark warning floor 9.57). `#f4a24f` was 8.39:1. `#e67e22` on white is 2.85:1 (Podverse light floor 2.62). |
| `--text-line-height` | `1.35` | `1.35` | Shared by every theme. |
| `--progress-bar-before` | `#ffffff` | `var(--border-color-primary)` | Dark themes fill with white. Light themes fill with the accent. |
| `--progress-bar-after` | `var(--background-color-special)` | `var(--background-color-quaternary)` | Unfilled track. |
| `--progress-bar-highlighted` | `rgba(96, 165, 250, 0.5)` | `rgba(37, 99, 235, 0.4)` | Accent wash. Dark alpha 0.5 and light alpha 0.4 match Podverse. |
| `--progress-chapter-marker` | `#7e9cff` | `#7eb6ff` | `#7e9cff` is 2.60:1 on white and 6.09:1 on `#1a2330` (floors 2.60 and 5.07). `#7eb6ff` is 2.47:1 on `#2563eb` and 1.71:1 on `#e8e8e8` (floors 1.98 and 1.56). |
| `--table-row-selected-bg` | `rgba(96, 165, 250, 0.18)` | `rgba(37, 99, 235, 0.12)` | Selected-row wash. Alphas match Podverse dark and light. |
| `--background-gradient-primary` | `linear-gradient(90deg, rgba(37, 99, 235, 0.55) -3%, var(--background-color-tertiary))` | `linear-gradient(90deg, rgba(191, 219, 254, 0.9) -3%, var(--background-color-tertiary))` | Blue into the muted surface. |
| `--button-primary-bg` | `var(--border-color-primary)` | `var(--border-color-primary)` | Primary button fill. |
| `--button-primary-color` | `var(--text-color-tertiary)` | `var(--text-color-tertiary)` | On-primary. White on `#60a5fa` is 2.54:1. The Podverse dark floor is 7.45:1. The pair is the gray palette's primary button, so it stays. |
| `--button-primary-bg-hover` | `var(--text-color-link-hover)` | `var(--text-color-link-hover)` | Primary hover. |
| `--button-secondary-bg` | `var(--background-color-primary)` | `var(--background-color-primary)` | Secondary button uses the page surface, not the glow wash. |
| `--button-secondary-color` | `var(--text-color-primary)` | `var(--text-color-primary)` | Page text on the page surface. |
| `--button-secondary-bg-hover` | `var(--border-color-tertiary)` | `var(--border-color-tertiary)` | Hover is the border color. `#f5f5f5` on `#404040` is 9.51:1. The Podverse dark secondary-hover floor is 10.41:1. The hover color is the copied border, so it stays. |
| `--button-success-bg` | `#15803d` | `var(--text-color-success)` | White on `#22c55e` is 2.28:1, under the Podverse dark success-button floor of 5.02. White on `#15803d` is 5.02:1. Graphite Light uses `#16a34a`; white on it is 3.30:1 (floor 2.87). The success text token stays the copied green (`#22c55e` on `#1a1a1a` is 7.64:1, under the Podverse dark text floor of 14.46). |
| `--button-success-color` | `var(--text-color-tertiary)` | `var(--text-color-tertiary)` | White. `#f5f5f5` on `#15803d` is 4.60:1, under 5.02. |
| `--button-success-bg-hover` | `#1e9c53` | `#22c55e` | White on `#1e9c53` is 3.54:1, the Podverse dark hover floor. White on `#22c55e` is 2.28:1 (Podverse light hover floor 2.10). |
| `--button-warning-bg` | `var(--text-color-warning)` | `var(--text-color-warning)` | Warning fill is the warning text color. |
| `--button-warning-color` | `var(--background-color-primary)` | `var(--text-color-tertiary)` | `#1a1a1a` on `#ffb84d` is 10.12:1 (Podverse dark floor 2.07; `#f5f5f5` on that amber is 1.90:1). White on `#e67e22` is 2.85:1, the Podverse light floor. |
| `--button-warning-bg-hover` | `#ffc933` | `#f39c12` | Lighter amber. The graphite label stays `#1a1a1a`. White on `#f39c12` is 2.19:1, the Podverse light hover floor. |
| `--button-highlight-bg` | `#ffd600` | `#f1c40f` | No highlight in the gray palette. Same yellows as Podverse dark and light. |
| `--button-highlight-bg-hover` | `#ffe066` | `#f4d03f` | Same hover yellows as Podverse dark and light. |
| `--button-danger-bg` | `var(--text-color-danger)` | `var(--text-color-danger)` | Danger fill is the error color. White on `#ef4444` is 3.76:1, under the Podverse dark floor of 6.13. White on `#dc2626` is 4.83:1, under the Podverse light floor of 5.44. Both stay, because they are the gray palette's danger button. |
| `--button-danger-color` | `var(--text-color-tertiary)` | `var(--text-color-tertiary)` | On-primary white. |
| `--button-danger-bg-hover` | `var(--border-color-error)` | `var(--border-color-error)` | White on `#dc2626` is 4.83:1 (Podverse dark hover floor 4.38). White on `#b91c1c` is 6.47:1 (Podverse light hover floor 3.82). |
| `--button-outline-color` | `var(--border-color-primary)` | `var(--border-color-primary)` | Outline uses the primary blue. |
| `--button-opaque-bg` | `rgba(96, 165, 250, 0.16)` | `rgba(37, 99, 235, 0.1)` | Primary wash. Dark alpha 0.16 and light alpha 0.1 match Podverse. |
| `--button-opaque-warning-bg` | `rgba(255, 184, 77, 0.16)` | `rgba(230, 126, 34, 0.1)` | Warning wash, same alphas. |
| `--button-opaque-warning-color` | `var(--text-color-primary)` | `var(--text-color-tertiary)` | Dark uses page text. Light uses white, matching Podverse light. |
| `--button-opaque-danger-bg` | `rgba(239, 68, 68, 0.16)` | `rgba(220, 38, 38, 0.1)` | Danger wash, same alphas. |
| `--button-opaque-danger-border` | `var(--border-color-error)` | `var(--border-color-error)` | Same border as the error border. |
| `--button-enabled-icon-color` | `var(--text-color-accent)` | `var(--text-color-accent)` | Accent blue. |

## Dracula

Dracula keeps the Podverse palette. These MetaBoost dracula values differ from it:

| MetaBoost property | MetaBoost dracula | Podverse dracula |
| --- | --- | --- |
| `--color-bg-muted` | `#44475a` | `--background-color-tertiary` is `#343746`. `#44475a` is `--background-color-quaternary`. |
| `--color-text-muted`, `--color-chip-text` | `#6272a4` | `--text-color-secondary` is `#bfc9db`. `#6272a4` is `--border-color-tertiary`. |
| `--color-border` | `#44475a` | `--border-color-tertiary` is `#6272a4`. |
| `--color-primary-hover` | `#a78bfa` | `--text-color-link-hover` is `#a4f4ff`. The primary button hover is `#caa8fc`. |

These match: background `#282a36`, text `#f8f8f2`, primary `#bd93f9`, on-primary `#282a36`,
error `#ff5555`, success `#50fa7b`. Navbar and chip backgrounds `#44475a` equal
`--background-color-quaternary`. The overlay scrims and `--textarea-min-rows` are not in the
Podverse palette.
