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
`v4v-io/metaboost-registry`. The dedicated `podverse-alpha-deploy` App is a bypass actor only
on `podverse/podverse` and `podverse/metaboost`, solely as the operator/CI script mechanism
described in **Operator alpha deploy exception**.
Passive PR-bot Apps, per-operator workstation-agent Apps, and the host-only
`podverse-workflow-push` App are never bypass actors. Do not duplicate a ruleset with classic
Settings -> Branches protection.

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

## Operator alpha deploy exception

Passive PR bots and automation Apps never merge and must never be Ruleset bypass actors. Local
coding agents never merge pull requests: do not use `gh pr merge`, `gh pr merge --admin`, or push
directly to a protected branch. Per-operator workstation-agent Apps
(`podverse-agent-<handle>`, used through `llm/scripts/github-app-command.py`) have no bypass,
and neither does the host-only `podverse-workflow-push` App used for workflow-file pushes; their
helper commands follow the normal shell rules: ordinary branch pushes and PR/issue operations are
allowed; pull request merges are denied; protected-branch pushes, `--admin`, force pushes,
deletes, and destructive commands still ask. The generic helper does not inherit the alpha
deploy exception. `podverse-workflow-push` only pushes feature branches that then go through
normal PR, review, and merge.

The sole explicit operator/CI exception is the operator-only host script
`scripts/alpha-deploy/run-alpha-deploy.sh` for the alpha deployment flow, documented in
[ALPHA-DEPLOY.md](ALPHA-DEPLOY.md). The operator runs it on the host; it checks prerequisites and
hands off to the deterministic engine `scripts/alpha-deploy/cli.py ship` (after a read-only
`preflight` and local `prepare-notes` worktree). The engine mints the dedicated
`podverse-alpha-deploy` GitHub App token in process from OpenBao
`secret/infra/github/alpha-deploy` for every write and merge, never the operator's `gh` or git
credentials, and rewrites SSH GitHub remotes to HTTPS for its git pushes. It may push product
`develop`, run the staging sync, and merge the GitOps pin pull request with `--merge` only
after required checks pass, never with `--admin`, and must stop when a required review or check
blocks it. The `podverse-alpha-deploy` App bypass is solely this operator/CI script mechanism;
it is never an agent skill, never an agent permission or deploy approval path, and agents are
hard-denied from invoking the wrapper or engine. Other agent commands must treat branch
protection as a stop, not something to override.

The `podverse-alpha-deploy` App is installed only on `podverse/podverse`,
`podverse/metaboost`, `podverse/k.podcastdj.com`, and `podverse/metaboost.cc`. It is a Ruleset
bypass actor only on `podverse/podverse` and `podverse/metaboost`; do not add it to the
partytime or org-shared rulesets, and do not install it on `podverse/org-shared` or
`podverse/partytime`. The private GitOps repos have no GitHub Ruleset on GitHub Free; they rely
on the App's limited Contents/Pull requests write permission for their branches.

When an alpha deploy needs `org-shared` or `partytime` package work (an unpublished
`@podverse/org-*` package, a partytime stable publish, or a partytime Podverse lock bump), the
script stops and reports it to the operator. The operator runs `org-packages-release` or
`standalone-package-release` (the package-release process) before the alpha deploy resumes. The
alpha deploy script does not merge or push `podverse/org-shared` or `podverse/partytime`, does
not publish either package, and does not change their consumer lockfiles.

The `admins` and `reviewers` teams remain human break-glass bypass actors for manual UI/CLI
merge and recovery. Do not add passive PR-bot or workstation-agent Apps as bypass actors. Keep
human team bypass for manual work; agents use only the dedicated App identities and must not
use the operator's GitHub credentials.

## PR author trust gate

External users can open pull requests into public repositories from forks. GitHub's PR author
login and account ID are authoritative; commit author/email, display names, and profile text are
user-controlled and must not be treated as identity.

Protected repositories should add a required status check (for example `trusted-pr-author`) from
a base-branch workflow that:

- runs with minimal permissions and never checks out or executes untrusted PR code or exposes
  secrets;
- reads the PR author login/account ID, `author_association`, and organization/team membership,
  plus an explicit allowlist of sanctioned automation App IDs or bot logins;
- fails and labels external authors instead of relying on visual badges or commit identity.

Rulesets should require that check together with review from a trusted team or CODEOWNERS.
Keep explicit automation bypasses limited to documented deploy/service Apps; never add passive PR
bots or coding-agent Apps as bypass actors. A private repository without ruleset support must not
be given write-capable automation Apps; upgrade its protection first.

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
| `podverse/metaboost.cc`       | `main`                    |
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
