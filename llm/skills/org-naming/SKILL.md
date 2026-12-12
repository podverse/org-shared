---
name: org-naming
description: Use when naming a repo, package, doc, plan set, or terminal tab. Org-wide names start with org-. Podverse or PV means only the Podverse monorepo.
---

# Org-wide names use `org-`

The organization and one of its apps are both called Podverse. A name says which one it means.

- Org-wide repos, packages, docs, plan sets, and terminal tabs are `org-*`.
- Podverse or PV means only the Podverse monorepo and its apps.

Do not name an org-wide repo, package, doc, or tab `podverse-*` or `pv-*`. In prose, call
org-wide work "org" or "org-wide".

npm's scope is `@podverse`. An org-wide package is `@podverse/org-<name>`. The scope is the
registry account. The `org-` prefix marks the package as org-wide.

Older names stay until a plan renames them. When you touch one, do not copy that pattern into
a new file.
