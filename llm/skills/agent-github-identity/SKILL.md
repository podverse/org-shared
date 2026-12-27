---
name: agent-github-identity
description: >-
  Read when setting up or verifying a separate local macOS agent user or sandbox so coding
  agents use the per-operator GitHub App helper instead of the human GitHub identity.
---

# Local agent GitHub identity isolation

Coding agents must not run with the operator's human GitHub credentials. A helper script alone
is not a boundary: an agent running as the operator can still read the operator's `gh` config,
macOS Keychain, or browser session and inherit `admins`/`reviewers` Ruleset bypass. Run agents
under a separate macOS user or sandbox, expose only the per-operator workstation-agent App
helper and its OpenBao credential there, and keep human bypass for manual operator work.

The workstation-agent App and helper are documented in `llm/README.md`
(`llm/scripts/github-app-command.py`). The App has Contents, Pull requests, and Issues
read/write plus Metadata read: no Administration, Workflows write, or Ruleset bypass.
Workflow-file edits remain an operator handoff.

## Operator setup: separate macOS user

Use a dedicated standard macOS user (for example `agent`) for coding agents and worktrees, or a
separate container/VM. Do not run coding agents in the operator's login session.

1. Create the standard non-admin macOS user with its own home directory, shell, and Keychain
   (System Settings -> Users & Groups). Install the Nix/dev toolchain and repo checkouts under
   that account, not in the operator's home.
2. Deny the agent account access to the operator's home, `~/.config/gh`, `~/.ssh`, login
   Keychain, and browser profile. Do not add it to the operator's groups or grant Full Disk
   Access. Verify from the agent account that those paths are not readable.
3. Install OpenBao `bao` in the agent account, configure `OPENBAO_ADDR` (or `BAO_ADDR`) for the
   tailnet in the agent shell, and log in there with its own short-lived session. Prefer an
   agent-specific OpenBao login/policy that can read only the per-operator App path
   `secret/data/infra/github/agents/<handle>`. Do not copy the operator's token or
   `~/.vault-token` file. Always pass `-no-print` so the token is never printed:

   ```bash
   bao login -no-print -method=userpass username=<agent-openbao-user>
   ```

4. Configure the per-operator App path in the agent shell startup or direnv config, using the
   same `<handle>` that owns the App:

   ```bash
   export AGENT_GITHUB_APP_PATH=secret/infra/github/agents/<handle>
   ```

   The helper reads the App credentials from OpenBao, discovers the installation for `--repo`,
   mints a short-lived `ghs_` installation token, and injects it only through `GH_TOKEN` and
   git's `http.extraHeader` environment. Never pass tokens on a command line or print them.

5. Run every GitHub command and write through the helper from the org-shared checkout:

   ```bash
   python3 llm/scripts/github-app-command.py --repo <owner>/<repo> -- <command> [args...]
   ```

   `--openbao-path` overrides `AGENT_GITHUB_APP_PATH`. Ordinary commands (`gh`, `git`, and
   others) are supported.

### Keep the personal `gh` auth and Keychain out

In the agent account, never run `gh auth login`, copy `~/.config/gh`, export a human
`GH_TOKEN`/`GITHUB_TOKEN`, import the operator's SSH keys, PAT, git credential helper, browser
profile, or Keychain items. The agent account must not have the human GitHub identity
available. If any personal `gh` auth is present there, remove it with
`gh auth logout --hostname github.com`, delete copied config/token files, and revoke any copied
token.

Agents use only the per-operator App helper for GitHub. Do not work around the helper with the
operator's `gh` CLI, git credentials, or Keychain.

## Verification as the agent user

Run these checks while logged in as the agent macOS user, not the operator.

1. Confirm `gh` has no human login and no ambient token:

   ```bash
   gh auth status
   gh auth token
   test -z "${GH_TOKEN:-}" && test -z "${GITHUB_TOKEN:-}"
   ```

   `gh auth status` must show no logged-in account for `github.com`. `gh auth token` must fail
   with a non-zero exit and print no token. Also confirm `gh` cannot read the operator's Keychain
   or `~/.config/gh` files.

2. Confirm the helper works for a read-only command:

   ```bash
   python3 llm/scripts/github-app-command.py --repo <owner>/<repo> -- gh pr view <number>
   ```

   The command succeeds with the App installation token; it must not depend on a human `gh`
   login. An ordinary feature-branch push through the helper succeeds:

   ```bash
   python3 llm/scripts/github-app-command.py --repo <owner>/<repo> -- \
     git push origin <feature-branch>
   ```

3. Confirm the boundary refuses privileged actions:

   - A direct protected-branch push through the helper (for example
     `git push origin main`) is refused by the local pre-push hook and, if the hook is skipped,
     by the GitHub ruleset. The workstation-agent App is not a bypass actor. Never use
     `--no-verify`, `--force`, or `--admin` to get around this.
   - An unapproved merge (for example `gh pr merge <number>` through the helper) is asked by
     the shell approval hook and refused by GitHub while a required review or check is missing.
     Never pass `--admin` or use human credentials.

## Human bypass stays with the operator

The `admins` and `reviewers` teams remain human Ruleset bypass actors for manual review, merge,
and break-glass work. Use the operator's own browser session or human `gh` CLI for those
actions. Agents must never use human bypass, `gh pr merge --admin`, or the operator's GitHub
identity, and automation Apps must not be added as bypass actors. If an agent needs a manual
merge, review, or break-glass action, it stops and hands off to the operator.

## Weaker fallback: sandboxed terminal with dedicated `HOME`

Where a separate OS user is not practical, remove personal `gh` auth from the agent workspace
and run agents in a sandboxed terminal with a dedicated `HOME` that has no `~/.config/gh` or
human token. Keep only the agent OpenBao login and helper there. Record that this is weaker
isolation: another process in the operator's OS account may still reach human files, Keychain,
or browser state if exposed. Prefer the separate macOS user or a container/VM.
