# OpenBao workstation roles

This plan separates the host human **admin** OpenBao identity from the **daily** identity used by
the host GitHub App helper and org-sandbox dev-secret loading. Agents inside `org-sandbox` do
not get OpenBao credentials in either case.

## Decisions

- `operator` remains the administrative/break-glass userpass user with `openbao-operator`. Use it
  only to administer OpenBao, rotate secrets, manage policies/roles, take snapshots, or run
  admin-only helpers such as `podverse-alpha-deploy`.
- Create one **per-person** daily userpass user `workstation-<github-handle>` (for example
  `workstation-mitchdowney`). Do not share a daily account and do not use `operator` for routine
  helper calls.
- Daily user policies:
  - `workstation-agent-github-<handle>`: read only
    `secret/data/infra/github/agents/<handle>`, plus `auth/token/lookup-self` read,
    `auth/token/renew-self` update, and `auth/token/revoke-self` update. No list, metadata,
    write, or wildcard path access.
  - `dev-sandbox`: read only `secret/data/dev/sandbox/*`. Attach it only to people who need
    `--with-dev-secrets`.
- Keep the existing GitHub App credential path `secret/infra/github/agents/<handle>` unchanged.
  Each handle gets its own policy; no `secret/data/infra/github/agents/*` wildcard.
- Canonical OpenBao policy templates and provisioning scripts live in
  `podverse/k.podcastdj.com/scripts/openbao/`. Move the existing `dev-sandbox.hcl` canonical
  copy there and have org-shared point to it.
- Existing CI JWT roles, Hermes Air policies, `podverse-alpha-deploy`, and agent token
  injection boundaries stay as they are.
- Audit the existing `dev-sandbox` userpass user created during the sandbox rollout. Keep it
  only if something still uses it; retire it after the daily workstation user and launcher flow
  are verified.
- Existing machine/process guidance is that host OpenBao login is operator-only. Update that
  wording to distinguish the daily workstation user (allowed for the host human running the
  helper/launcher) from the admin `operator` (administration/break-glass only). Agents still
  never receive either login.

## Access matrix

| Identity | Kind | Policies | Use |
| --- | --- | --- | --- |
| `operator` | userpass human admin | `openbao-operator` | OpenBao administration, secret rotation, policy/role changes, snapshots, break-glass |
| `workstation-<handle>` | userpass human daily | `workstation-agent-github-<handle>`, optional `dev-sandbox` | `github-app-command.py`, host `org-sandbox` token minting, `--with-dev-secrets` |
| `podverse-agent-<handle>` | GitHub App | n/a (OpenBao stores key) | Short-lived GitHub installation tokens minted on the host |
| sandbox `agent` | container user | none | Receives only the host-minted 1-hour GitHub token; no OpenBao access |
| CI / Hermes Air | JWT/token roles | existing exact-path policies | Unchanged |

## Plans

| Plan | Repo | Branch | Depends on |
| --- | --- | --- | --- |
| [01](01-k-podcastdj-openbao-workstation-roles.md) | `podverse/k.podcastdj.com` | `feature/openbao-workstation-roles` | none |
| [02](02-org-shared-guidance-and-sandbox.md) | `podverse/org-shared` | `feature/openbao-workstation-roles` | Plan 01 merged and operator has created/verified `workstation-<handle>` |
| [03](03-alignment-and-rollout.md) | existing draft PRs/issues + consumer pointers | per item | Plan 02 merged |

Plans 01 and 02 may be implemented in parallel as draft PRs, but plan 02 must stay draft/blocked
until plan 01 is merged and the operator has created and verified the daily user. Merge order is
01, then 02, then 03.

## Clean branches and operation

Follow `AGENTS.md` and `branch-naming`. Every repo edit happens in a sibling worktree created from
`origin/main` on the named branch. Do not edit a primary checkout. The implementing agent commits,
pushes the feature branch, and opens a pull request into `main`; do not merge it. Use the
`github-app-command.py` helper for every host GitHub network command; remotes stay HTTPS.

A spawned worktree for another repo (for example `k.podcastdj.com`) does not mount `org-shared`.
Prompts for those repos must read the plan from draft PR #268 head branch
`llm/openbao-workstation-roles` (for example with `gh api ... --jq .content | base64 -d`) or include
the plan text in the prompt. Do not tell the agent to read a local `org-shared` plan path that is
not present in its worktree.

Do not create live OpenBao users, print secrets, pass passwords on command lines, or run OpenBao
admin commands from an agent sandbox. Provisioning is an operator action on the host after the
implementation PRs merge.

## Done when

- `k.podcastdj.com` has the canonical `dev-sandbox` policy, the per-handle workstation policy and
  user provisioning script, updated `configure.sh`/`verify.sh`, and updated OpenBao docs.
- `org-shared` no longer requires `operator` login for daily helper or sandbox use; docs, rules,
  skills, and helper error text point to the workstation user; tests pass.
- `#175`, `#180`, and `#204` have alignment notes; consumer submodule pointers are updated.
- Operator has created `workstation-<handle>`, verified allowed GitHub/dev-secret reads, verified
  denied admin/other-secret reads, and is using the daily login for routine work.
