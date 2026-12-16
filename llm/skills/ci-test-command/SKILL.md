---
name: ci-test-command
description: Read when editing a CI workflow or telling an agent how /test runs.
---

# /test

A comment runs pull request checks only when its trimmed body is `/test` and
`repos.getCollaboratorPermissionLevel` for the commenter is `admin`, `maintain`,
or `write`. Organization membership is not the gate. A read-only collaborator
is not the gate. Agents run under an operator account, so an operator's agent
passes when that account has write access.

An unauthorized `/test` fails the gate job and does not set the required status.

## Where checks run

- **Podverse and MetaBoost.** Checks run when a writer comments `/test`. They do
  not run on every pull request. Do not comment `/test` after opening a pull
  request. The required status is `validate`. End-to-end suites stay out of this
  workflow. A pull request that changes guidance paths also runs the guidance
  budget check, without `/test`. That workflow is `guidance.yml`.
- **Partytime.** Checks run on every pull request whose head branch is in
  `podverse/partytime`. A fork pull request runs when a writer comments `/test`.
  An agent may comment `/test` to re-run. The required status is `validate`,
  from the Node 26 job: install, lint, build, unit tests, and the publish-plan
  tests. Node 24 runs the same commands and is not required.
- **org-shared.** `Check org packages` runs on every pull request. The required
  status on `main` is `check`. There is no `/test` comment.

## Do not

- Do not treat a comment that merely contains `/test` as the command.
- Do not widen the gate to `author_association` or to read access.
