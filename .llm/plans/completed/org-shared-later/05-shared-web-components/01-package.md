# 01 — `@podverse/org-react-web`

Shipped. `@podverse/org-react-web@0.1.0` is on npm.

org-shared only. Worktree on `feature/org-react-web`, pull request into `main`. Do not
commit on `main`. Do not push `main`.

The operator opened the gate on 2026-12-06. See
[05-shared-web-components.md](../05-shared-web-components.md). Do not edit Podverse or
MetaBoost. Do not publish the npm tag in this plan. After the pull request is merged, give the
operator the release commands and stop.

## Package

Create `packages/react-web` as `@podverse/org-react-web` version `0.1.0`, license
`AGPL-3.0-only`, `"type": "module"`, Node `>=24`. It is a workspace under the root
`packages/*` glob.

`dependencies`: `"@podverse/org-tokens": "^0.1.0"`. Do not import `tokens.css` from a
component. The app already loads that sheet. Component CSS uses the custom properties
by name (`var(--border-color-opaque)`, `var(--spacing-2xl)`, `var(--border-color-primary)`).
No fallback inside `var()`.

`peerDependencies`: `react` and `react-dom`. Read both monorepos' ranges at
implementation time and pick a range both already accept. Do not add `next`. These
components do not import it.

Public components, matching the common APIs in the index:

- `Divider`
- `LoadingSpinner`
- `Button`

Export them from `src/index.ts`. Styles are CSS modules compiled to plain CSS. The
build is Vite library mode with `react` and `react-dom` external. `package.json`
`exports` point at `dist`, `files` is `["dist"]`, and `sideEffects` lists the emitted
CSS.

## Tests and Storybook

Vitest and Testing Library:

- Divider with `withSpacing` includes the spacing class, and without it does not. The
  element is an `hr` with `role="separator"`.
- LoadingSpinner with `ariaLabel` exposes `role="status"` and that name. Without it the
  spinner is `aria-hidden`.
- Button with `loading` keeps the label in the document, sets `aria-busy`, and is
  disabled. `variant` is required by the type.

Storybook 11 in this package, one story per component, covering `withSpacing`, each
spinner size, and the four button variants with and without `loading`. MetaBoost
already uses Storybook `^11.0.0` in `@metaboost/ui`. Match that major.

Add a root script only if the existing workspace scripts do not already build and test
this package. `npm run build -w @podverse/org-react-web` and the package `test` script
must both work.

## Publish

Add `.github/workflows/publish-org-react-web.yml` by copying
`.github/workflows/publish-org-tokens.yml`. Trigger on tag `org-react-web-v*`. Publish
`@podverse/org-react-web` from `packages/react-web`. Leave the tokens workflow as it is.

Add `scripts/publish/release-react-web.sh` by copying `scripts/publish/release.sh`.
It reads `packages/react-web/package.json`, tags `org-react-web-vX.Y.Z`, and prints the
push commands. Keep `release.sh` limited to `@podverse/org-tokens`.

Do not run either script. Do not push a tag.

## Skill

Create `llm/skills/org-shared-design-layers/SKILL.md`.

The skill tells an agent, before moving a component into `@podverse/org-react-web`:

1. Both products already render it, and it has shipped in a release of both.
2. Props match, or a repo wrapper can map the old props onto the org props without
   product logic.
3. The component uses org token custom properties only. No product import, no
   `next/navigation`, no cookies, no data fetch, no user-facing string literal. Text is
   a prop. The app passes the localized string.
4. Repo-only variants stay in `@podverse/ui` or `@metaboost/ui` and wrap the org
   component for the shared variants.
5. Moving a component between `apps/web` and `apps/management-web` inside one product
   still follows `ui-component-promotion`. That skill does not promote into org-shared.

The description says when to use it: a component that both products render and that
might move to `@podverse/org-react-web`.

Run `./llm/link-into-consumer.sh` is the consumer's job when it bumps the submodule.
This plan only adds the skill in org-shared. Commit the skill with the package.

## Done when

`packages/react-web` builds and its tests pass locally. The skill file is in
`llm/skills/org-shared-design-layers/`. The pull request into `main` is open. The operator has the release
commands below and the tag is not pushed.

Operator, from the **Org Shared Root** tab, after the pull request is merged. The release
script may commit on `main` and this push is that ship step:

```bash
./scripts/publish/release-react-web.sh 0.1.0
git push origin main
git push origin org-react-web-v0.1.0
```

Wait until `npm view @podverse/org-react-web@0.1.0 version` prints `0.1.0` before
starting plan 02 or 03.
