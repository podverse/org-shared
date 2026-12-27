# Branch protection

A protected branch refuses direct pushes from agents unless the operator gives explicit
permission. Across the next-gen Podverse organization repos, a branch is protected when its
name is `main`, `master`, `develop`, or `staging`, or when it is the repository's default
branch (for example `v5-develop`). Existing branch-specific protections stay protected too
(for example `master-beta` in `podverse/podverse-rn`).

GitHub Rulesets are the single source of truth. The active rulesets block deletions,
non-fast-forward pushes, and direct pushes without a pull request with one approving review.
Repos with a pull request check also require that check (`validate` or `check`). Bypass actors
are the `admins` and `reviewers` teams, with repository-admin bypass on
`v4v-io/metaboost-registry` and the app bypass already on `podverse/podverse`. Do not
duplicate a ruleset with classic Settings -> Branches protection.

The local pre-push hooks refuse direct pushes of `main`, `master`, `develop`, and `staging`.
The GitHub ruleset is the server-side backstop for those names and for each repo's default
branch.

## Passive PR-bot eligibility

Before installing the passive Podverse PR-bot GitHub App on a repository, verify that every
protected branch and the default branch has an active GitHub ruleset with `deletion`,
`non_fast_forward`, and `pull_request` requiring at least one approving review (and any
required status check), and confirm the PR-bot App integration is not a bypass actor. The
harness itself only pushes `bot/<role>/<slug>` branches and never calls merge, but the App has
Contents and Pull requests write, so server-side rulesets are the required backstop against
protected-branch pushes or self-merge.

Private repositories need the same protection, not an exception. GitHub Free cannot apply
repository rulesets or classic branch protection to private repositories, so upgrade the
organization plan (or make the repository public when appropriate) and add the same rulesets
before granting PR-bot write access. Do not run PR-bot writes against a repository until its
rulesets pass verification; if protection cannot be added now, remove the PR-bot App access
until it is. This applies to `podverse/k.podcastdj.com` and `podverse/pv-nixos-flake`, which
stay protected by process only until the plan or visibility changes.

## Agent merge exception

Passive PR bots and automation Apps never merge and must never be Ruleset bypass actors. Local
coding agents do not receive a general merge override: do not use `gh pr merge --admin` or push
directly to a protected branch.

The sole explicit operator-invoked exception is `abcpodversemetaboostalphadeploy` for the alpha
deployment flow (and the partytime stable package publish that skill owns). It may merge with
`gh pr merge --merge` only after its required checks pass, never with `--admin`, and must stop
when a required review or check blocks it. `abcdeployrun` still waits for the operator to merge.
Other agent commands must treat branch protection as a stop, not something to override.

The `admins` and `reviewers` teams are human break-glass bypass actors. Local agents using the
operator's GitHub credentials inherit that identity, so this exception is enforced by explicit
invocation, skill rules, and shell approval rather than by distinguishing the alpha workflow
server-side. Do not add automation Apps as bypass actors; if stricter server-side separation is
needed, use a dedicated deploy identity and remove human team bypass from agent-usable
credentials.

## Protected repos

| Repository                                      | Protected branches                 |
| ----------------------------------------------- | ---------------------------------- |
| `podverse/podverse`                             | `develop`, `main`, `staging`       |
| `podverse/podverse-ops`                         | `master`                           |
| `podverse/podverse-web`                         | `develop`, `master`                |
| `podverse/podverse-api`                         | `develop`, `master`, `v5-develop`  |
| `podverse/podverse-rn`                          | `develop`, `master`, `master-beta` |
| `podverse/podverse-qa`                          | `develop`, `master`, `v5-develop`  |
| `podverse/podverse-fdroid`                      | `develop`, `master`                |
| `podverse/podverse-shared`                      | `develop`, `master`                |
| `podverse/webln-v4v`                            | `main`                             |
| `podverse/lovegaoshi-react-native-track-player` | `main`                             |
| `podverse/podverse-orm`                         | `develop`, `master`                |
| `podverse/podverse-parser`                      | `develop`, `master`                |
| `podverse/podverse-external-services`           | `develop`, `master`                |
| `podverse/podverse-workers`                     | `develop`, `master`                |
| `podverse/podverse-mq`                          | `main`                             |
| `podverse/podverse-helpers`                     | `main`                             |
| `podverse/podverse-feed-examples`               | `main`                             |
| `podverse/podverse-notifications`               | `main`                             |
| `podverse/podverse-management-web`              | `main`, `v5-develop`               |
| `podverse/podverse-management-api`              | `main`, `v5-develop`               |
| `podverse/partytime`                            | `develop`, `main`                  |
| `podverse/metaboost`                            | `develop`, `main`, `staging`       |
| `podverse/metaboost-registry`                   | `main`                             |
| `podverse/renovate-config`                      | `main`                             |
| `podverse/org-shared`                           | `main`                             |
| `podverse/bots`                                 | `main`                             |
| `v4v-io/metaboost-registry`                     | `main`                             |

Archived legacy repositories are out of scope.

## Private repos on GitHub Free

These repos are private in a GitHub Free organization. GitHub refuses both repository
rulesets and classic branch protection on them with HTTP 403 (`Upgrade to GitHub Pro or make
this repository public to enable this feature.`). Until the organization plan changes or a
repo becomes public, only the local pre-push hook and agent guidance apply. Add the same
rulesets once the plan supports private-repo protection; keep the passive PR-bot App off or
its PR output fail-closed until then.

| Repository                  | Intended protected branch |
| --------------------------- | ------------------------- |
| `podverse/podverse-ansible` | `master`                  |
| `podverse/k.podcastdj.com`  | `main`                    |
| `podverse/pv-nixos-flake`   | `main`                    |
| `v4v-io/doks-argocd`        | `main`                    |
| `v4v-io/metaboost.cc`       | `main`                    |
| `v4v-io/v4v.io`             | `main`                    |

## Verify a branch

```bash
gh api repos/<owner>/<repo>/rules/branches/<branch>
```

The response lists the active rules that apply to the branch. A protected branch has at
least `deletion`, `non_fast_forward`, and `pull_request`.

To list the repository's protected branches:

```bash
gh api "repos/<owner>/<repo>/branches?per_page=100" --paginate --jq '.[] | select(.protected) | .name'
```

## Remote branch deletion

`abcworktreesclean` may delete a remote branch only when the repository appears in the
**Protected repos** table above and GitHub's protected branch set is non-empty and exactly
matches that row: no missing branch and no extra branch, and each branch carries the
`deletion`, `non_fast_forward`, and `pull_request` rules. A repository absent from that
table, including one in **Private repos on GitHub Free**, has no qualifying protected set
and blocks every remote branch deletion in that repository.
`llm/scripts/remove-remote-branch.sh` enforces this check. It also verifies that the remote
URL matches `--repo`, fetches and resolves the trunk, refuses open pull requests, and
deletes only a tip that is on the trunk or matches a merged pull request into the trunk
branch. It skips the local pre-push hook because that hook refuses any push from a
protected primary checkout; the GitHub ruleset and the script's own checks still apply.
