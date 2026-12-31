# Alpha deploy: operator-only host/CI script

Move Podverse and MetaBoost alpha deploys out of agent skills and approvals to an
operator-run host/CI path in `podverse/org-shared`. Agents may still author code and release
notes in prepared worktrees, but only the operator runs the deploy script on the host. The
existing deterministic engine in `scripts/alpha-deploy/` stays the source of deploy behavior.

The set has three plans:

| Plan | File | Scope |
| ---- | ---- | ----- |
| 01 | `01-remove-agent-deploy.md` | Delete deploy skills and all agent deploy guidance, permissions, approvals, and tests; add the operator host wrapper and runbook. |
| 02 | `02-openbao-alpha-deploy.md` | Environment-scoped least-privilege OpenBao design for alpha/beta/prod deploy automation; alpha setup is the only companion implementation in this batch, in `podverse/k.podcastdj.com`. |
| 03 | `03-verification-and-followups.md` | Verification, remaining operator-only setup, and consumer follow-ups after submodule sync. |

Alpha-only boundary for this batch: never production/main promotion, mobile builds, package
publishes, DB wipes, or secret changes. The `podverse-alpha-deploy` GitHub App and its Ruleset
bypass remain solely the operator/CI script mechanism, never an agent skill or deploy approval
path. Coding containers never receive deploy credentials, kubeconfig, or admin OpenBao tokens.
