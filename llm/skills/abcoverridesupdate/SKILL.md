---
name: abcoverridesupdate
description: Read when the operator explicitly invokes abcoverridesupdate.
metadata:
  opencode/autoinvoke: false
disable-model-invocation: true
---

# `abcoverridesupdate`

There is no repo word. The repository set below is fixed. Do not ask which checkout.

## What this command does

Sweep npm `overrides` in the repositories below. Keep an override that is still required.
When an override was added to work around a vulnerability or a module-load failure, and
the tree now resolves safely without it, remove that override and any companion pin that
existed only to feed it. Then commit and open one pull request per repository that
changed.

Do this in the invoking chat. Do not hand the operator the commit, the push, or the pull
request to paste. Run them. Do not merge.

## Repositories

Live next-generation Podverse repositories, MetaBoost, and org-shared:

- `podverse/podverse`
- `podverse/org-shared`
- `podverse/partytime`
- `podverse/k.podcastdj.com`
- `podverse/renovate-config`
- `podverse/agent-tools`
- `podverse/pv-nixos-flake`
- `podverse/metaboost`
- `v4v-io/metaboost-registry`
- `podverse/metaboost.cc`

Skip a repository that is archived or missing from the local workspace. Skip split-era v5
repositories that the monorepo replaced.

Do not open v4 / OGen / Legacy repositories. That includes `podverse-api`, `podverse-web`,
`podverse-rn`, `podverse-fdroid`, `podverse-shared`, `podverse-ops`, `podverse-ansible`,
`webln-v4v`, and `lovegaoshi-react-native-track-player`.

Find each local checkout by `git remote get-url origin`. Use the primary checkout only to
read; do not edit or switch it. Read the trunk, not a dirty feature branch: `develop` when
the repository has that branch, and `main` otherwise.

`podverse/podverse` has two lockfiles. Sweep the root `package.json` and
`apps/mobile/package.json`. One pull request covers both when either changes.

## History

Read `docs/NPM-OVERRIDE-HISTORY.md` in the `org-shared` repository before judging any
override. Consumers see it at `org-shared/docs/NPM-OVERRIDE-HISTORY.md`. It records removed
pins, reverted removals, and manual checks that have not run yet. Do not remove a pin whose
history says its removal failed or whose cover check is still open.

Update that file in the same command for every override you remove, keep after a trial, or
restore. Record the repository, dependency chain, advisory or failure, what was verified,
what manual check is still open, and the condition to revisit. Keep old entries after a pin
is gone.

## What counts

In scope:

- An npm `overrides` entry, including a nested override object, that pins a package to
  work around a vulnerability, a nested install that ignored a parent range, or a
  module-load failure.
- A root `dependencies` or `devDependencies` entry whose only job is to feed a `$`
  override, such as `"postcss": "$postcss"`.

Out of scope. Leave these, and do not list them as candidates:

- A toolchain alias such as `@typescript/native`.
- An Expo, React Native, or Sass pin that exists to keep one SDK or compiler, unless the
  tree shows it was a vulnerability or module-load workaround.
- i18n `overrides/` catalogs, env override files, and yarn `resolutions`.

When you cannot tell why an override exists, leave it and list it under Unsure.

## Evidence

For each in-scope override, read the current pin, the lockfile, and why it was added.
Use the repository docs that record the pin. In Podverse that includes
`docs/development/security/NPM-AUDIT-ALLOWLIST.md`; in MetaBoost
`docs/development/NPM-AUDIT-ALLOWLIST.md`. Use `git log -p` on the manifest when the docs
are silent. Then:

1. Record the baseline: `npm ls <package> --all`, the nested copies the override names,
   and the audit result that repository already uses.
2. On a scratch copy of the manifests, remove that one override and its companion pin
   when the companion has no other consumer.
3. Refresh the lockfile with the repository's Linux-canonical path. Inside the worktree's
   Linux `org-sandbox` container, the workspace install itself is Linux, so refresh with
   the repository's normal install command (for example `npm install --include=optional`)
   and keep no separate Mac host lockfile step. Outside a Linux container, when
   `./scripts/development/update-lockfile-linux.sh` exists, use it; never commit a lockfile
   generated only on macOS. Release scripts that refresh lockfiles (for example
   `scripts/publish/bump-version.sh`) still use that Linux-canonical path. For Podverse
   mobile, refresh `apps/mobile/package-lock.json` with `npm run mobile:install` from the
   Podverse root inside the Linux container.
4. Install, then check the same `npm ls` paths, the audit, and that modules still load.

Run those install, lockfile, audit, and load-check commands inside the target worktree's
Linux `org-sandbox` container (`org-sandbox exec --worktree <worktree> -- ...`). Do not load
a macOS host Nix shell or reinstall host `node_modules` for this sweep.

## Safe to remove

Remove an override only when every point below is true. Do not loosen a point to catch
one more pin.

- Without the override, every copy the pin forced resolves to a version that still
  includes the fix, or the load failure the pin covered is gone.
- Nested copies the override named, including a `next` optional dependency, do not fall
  back to the old version.
- The repository audit does not gain a moderate or higher finding that the override was
  covering. Podverse uses `scripts/lib/check-audit-gate.sh` with the same advisory list
  the publish scripts pass. Other repositories use the audit command that repository
  already runs. `apps/mobile` is outside the Podverse root audit.
- Install succeeds. The repository lint, type-check, and build still succeed. For
  Podverse and MetaBoost that gate is `npm run lint:build:fix`. When mobile overrides
  changed, also run the mobile type-check from the Podverse root.
- A companion `$` pin is removed only when nothing else in that repository imports it as
  a direct dependency.

Evaluate each override on its own, then re-check the remaining safe set together. Nested
overrides can depend on each other. When the set fails together, keep the combination
that still passes and remove as many as that combination allows.

When a check fails, or you cannot tell, keep the override.

## Keep

Keep an override when a parent still resolves a vulnerable or broken version, a nested
optional dependency ignores the natural resolution, install or the load check fails, the
audit regresses, or you are unsure. List each kept in-scope override with one line on
why.

## Change

In a repository that has a safe removal, edit the manifests, refresh the Linux-canonical
lockfile in the worktree's container, and update the docs that record why the pin existed.
Drop a removed pin from that doc and keep its past decision in
`docs/NPM-OVERRIDE-HISTORY.md` in `org-shared`. Leave unrelated dirty files where they are.

When a manual check named in the history has not run, keep the override until it passes.

A Podverse dependency-only removal does not need a new GitHub issue. When supporting
code changes alter behavior, follow that repository's issue rule before the first
product edit.

Run the narrow API integration and headless web/management-web Playwright E2E make targets
inside `org-sandbox` yourself when the load check cannot cover a runtime path the override
affected and the container test stack supports them; do not defer them to the operator by
default. Do not run mobile Maestro on host devices. Name only genuinely operator-only or
unsupported checks in the pull request test plan and report the exact missing capability when
the sandbox or consumer container test stack lacks support as a setup gap.

## Git

This command authorizes, on a new `chore/<slug>` branch in each repository that has a
safe removal:

- `git fetch` of the trunk, then a branch from `origin/<trunk>`
- a linked worktree under `worktrees/` in every repository that changes; the primary checkout stays read-only
- `git add` and `git commit` of this removal only
- `git push -u origin <branch>` with the real branch name, no force
- `gh pr create` with base `develop`, or `main` when the repository has no `develop`

One pull request per repository. Put every safe removal for that repository on that
pull request. Skip a repository with nothing safe to remove.

When `docs/NPM-OVERRIDE-HISTORY.md` changes, open a separate pull request into
`org-shared` `main` on a `docs/<slug>` branch, even when no other org-shared file changes.
In any consumer pull request opened by this command, update its `org-shared` pointer to
that history commit.

Do not commit on the trunk. Do not merge. Do not force-push. Do not comment `/test`.

## Reply

For each repository: the pull request URL, or that there was nothing safe to remove.
List the overrides that pull request drops. Then list in-scope overrides you kept, with
one line on why. Then list any Unsure override, with what you could not confirm. Include
the `org-shared` history pull request URL when one was opened.
