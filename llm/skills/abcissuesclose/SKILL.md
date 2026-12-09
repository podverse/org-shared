---
name: abcissuesclose
description: Sweep open GitHub issues in the Podverse next-generation repositories and close one when the work is done or the issue no longer applies. Use when the operator runs /abcissuesclose or says abcissuesclose.
---

# `abcissuesclose`

There is no repo word. The repository set below is fixed. Do not ask which checkout.

## What this command does

Read every open GitHub issue in the Podverse next-generation repositories. Comment and
close an issue when the work is done or the issue is no longer relevant. Leave the rest
open.

## Repositories

Live v5:

- `podverse/podverse`
- `podverse/org-shared`
- `podverse/partytime`
- `podverse/k.podcastdj.com`
- `podverse/renovate-config`
- `podverse/agent-tools`
- `podverse/pv-nixos-flake`
- `podverse/podverse-feed-examples`

Split-era v5, replaced by the monorepo:

- `podverse/podverse-orm`
- `podverse/podverse-parser`
- `podverse/podverse-external-services`
- `podverse/podverse-mq`
- `podverse/podverse-helpers`
- `podverse/podverse-notifications`
- `podverse/podverse-management-api`
- `podverse/podverse-management-web`
- `podverse/podverse-qa`
- `podverse/podverse-workers`

Skip a repository whose issues are disabled. Skip archived repositories.

Do not open v4 / OGen / Legacy repositories. That includes `podverse-api`, `podverse-web`,
`podverse-rn`, `podverse-fdroid`, `podverse-shared`, `podverse-ops`, `podverse-ansible`,
`webln-v4v`, and `lovegaoshi-react-native-track-player`. Do not open MetaBoost
repositories (`metaboost`, `metaboost-registry`, `metaboost.cc`).

## Close when

Close only with evidence from the issue, a pull request, or the current trunk. The trunk
is `develop` when the repository has that branch, and `main` otherwise.

- **Done.** A merged pull request, a commit on the trunk, or the current code does what
  the issue asks.
- **No longer relevant.** The repository was replaced by the monorepo and the request was
  not carried forward, the thread declined the request, the issue duplicates one that is
  already closed or that this run is closing, or the behavior it asks for was dropped.

## Leave open when

- The work is still wanted and is not on the trunk.
- The thread says to keep it open.
- It is a Renovate Dependency Dashboard.
- It is a question or a decision that has not been made.
- You are not sure. Say so in the reply, with the issue URL and the reason.

An issue this command's own change filed stays open until that change is on the trunk.

## Comment

A few sentences. What is done, or why it no longer applies. Name a pull request when one
exists. No file lists.

## GitHub writes

This command authorizes `gh issue comment` and `gh issue close` on the repositories
above only. Close with the comment (`gh issue close --comment`). Use reason `completed`
when the work is done, and `not planned` when it no longer applies. Do not edit the title
or body. Do not reopen an issue. Do not close a pull request.

## Reply

List each issue you closed, with its URL and one line on why. Then list any you left open
that a reader might have expected to close. Do not dump every open issue.
