---
name: agent-github-identity
description: Read when setting up or verifying agent GitHub identity, or when a Git push or gh command needs auth; use the per-operator OpenBao GitHub App helper, not gh auth login.
---

# Local agent GitHub identity isolation

Coding agents must not run with the operator's human GitHub credentials. A helper script alone
is not a boundary: an agent running as the operator can still read the operator's `gh` config,
macOS Keychain, or browser session and inherit `admins`/`reviewers` Ruleset bypass. Run agents
inside `org-sandbox` containers, expose only the per-operator workstation-agent token injected by
the host launcher, and keep human bypass for manual operator work.

`org-sandbox` containers supersede the separate macOS OS-user setup from `#179`. The container
has a distinct Linux `agent` user, a temporary home, and no host filesystem or Keychain access,
so it is the org standard for local agent isolation. The supported harness is the OpenCode CLI
inside the container; host-native OpenCode GUI apps are not part of the standard, and any optional
UI must attach to the containerized CLI server (`opencode serve` / `opencode pair`) without host
credentials. See [docs/AGENT-SANDBOX.md](../../docs/AGENT-SANDBOX.md) and the
[org-agent-sandbox skill](../org-agent-sandbox/SKILL.md).

The workstation-agent App and helper are documented in `llm/README.md`
(`llm/scripts/github-app-command.py`). Each operator has a `podverse-agent-<handle>` GitHub App
with Contents, Pull requests, and Issues read/write plus Metadata read: no Administration,
Workflows write, or Ruleset bypass. Workflow-file edits are a host-only operator handoff:
agents prepare the commits and PR text and stop. The operator pushes them on the host with the
dedicated `podverse-workflow-push` App (app id `6475711`; Workflows write, Contents write,
Metadata read; no Pull requests write) from OpenBao `secret/infra/github/workflow-push`:

```bash
python3 ~/repos/pv/org-shared/llm/scripts/github-app-command.py --openbao-path secret/infra/github/workflow-push --repo podverse/org-shared -- git -C ~/repos/pv/worktrees/org-shared_feature_example push origin feature/example
```

Then open the PR with the normal per-operator helper or human UI and use normal review/merge.
Daily `workstation-<handle>` cannot read that path by default; host use requires `operator`
(admin/break-glass) or the host-only least-privilege policy follow-up in `k.podcastdj.com`.
Never inject `podverse-workflow-push` into a container, set it as `AGENT_GITHUB_APP_PATH` in
`org-sandbox`, add it as a Ruleset bypass actor, widen `podverse-agent-*`, or use `gh auth
login`, SSH, or a classic PAT. See [docs/GITHUB-TOKEN-POLICY.md](../../docs/GITHUB-TOKEN-POLICY.md).

## Operator setup: org-sandbox container

Run coding agents and worktrees inside `org-sandbox`. Do not run coding agents directly in the
daily workstation login session. The host session still logs in to OpenBao with the daily
`workstation-<handle>` user and launches the container; the container never receives the OpenBao
token or the App private key.

1. Build or update the shared sandbox, egress proxy, and ingress proxy images from `org-shared`:

   ```bash
   ./sandbox/image/build.sh
   ./sandbox/egress-proxy/egress-proxy.sh build
   ./sandbox/ingress-proxy/ingress-proxy.sh build
   ```

2. On the host, log in to OpenBao with your daily workstation user (`workstation-<handle>`) that
   can read `secret/infra/github/agents/<handle>` and, when granted, `secret/dev/sandbox/*`. Keep
   the token on the host only. Always pass `-no-print` so the token is never printed:

   ```bash
   bao login -no-print -method=userpass username=workstation-mitchdowney
   ```

   Admin-only actions such as OpenBao administration, `configure.sh`/policy changes, secret
   rotation/metadata, snapshots, break-glass, and admin-only deploy helpers keep the `operator`
   login (or a per-person admin user with the `openbao-operator` policy).

3. Configure the per-operator App path on the host, using the exact `<handle>` listed by
   `bao kv list secret/infra/github/agents`:

   ```bash
   # Fish (persists across all terminals without committing to a shared flake):
   set -Ux AGENT_GITHUB_APP_PATH secret/infra/github/agents/mitchdowney
   ```

   Do not hardcode a personal handle in a shared Nix flake; keep it in your Fish universal
   variables or personal shell/Home Manager config.

   The host launcher reads the App credentials from OpenBao, discovers the installation for
   `--repo`, mints a short-lived (1-hour) `ghs_` installation token, and writes only that
   ephemeral token into the container's RAM-only `/run/secrets/gh-token`. The App private key and
   host OpenBao token never enter the container.

4. Start the container for the linked worktree under `worktrees/` and run agent commands inside it:

   ```bash
   ./sandbox/bin/org-sandbox up --repo podverse --worktree ../worktrees/podverse_feat_example
   ./sandbox/bin/org-sandbox exec --worktree ../worktrees/podverse_feat_example -- \
     python3 org-shared/llm/scripts/github-app-command.py --repo podverse/podverse -- gh pr view 123
   ./sandbox/bin/org-sandbox exec --worktree ../worktrees/podverse_feat_example -- \
     git push origin feat/example
   ```

   Inside the container, `gh` and git wrappers read the injected `ghs_` token from
   `/run/secrets/gh-token`. The host refresh hook replaces the token after 50 minutes. If the host
   OpenBao login is renewed or was unavailable, log in with the daily workstation user
   `bao login -no-print -method=userpass username=workstation-<handle>` and then run
   `./sandbox/bin/org-sandbox refresh-token --worktree <path>` to inject a fresh token without
   restarting the container; the background retry loop also picks up the current host token store
   automatically. Never pass tokens on a command line or print them.

5. Keep the host `gh` login, Keychain, `~/.ssh`, `~/.gitconfig`, OpenBao token, and
   `~/.config/*` out of the container. The launcher never mounts them; `~` and `~/.config/*`
   mounts are rejected. Agents use only the injected per-operator App token for GitHub.

`--openbao-path` overrides `AGENT_GITHUB_APP_PATH` for host-side helper commands. Host-side
one-command tooling (outside a container) is human-only and uses the daily workstation login; it
must never be run by an agent with host shell access:

```bash
python3 llm/scripts/github-app-command.py --repo podverse/org-shared -- gh pr view 267
```

## Host network Git commands

Host checkouts use HTTPS GitHub remotes on purpose and do not store a Git credential or SSH key.
On the host (outside a sandbox), every network Git operation and GitHub CLI command must run
through the App helper: `git clone`, `git fetch`, `git pull`, `git ls-remote`, `git push`, and
`gh ...`. For example, to fetch a branch in a repo without an `org-shared` submodule:

```bash
python3 ~/repos/pv/org-shared/llm/scripts/github-app-command.py --repo podverse/pv-nixos-flake -- git -C ~/repos/pv/pv-nixos-flake fetch origin
```

Then create the worktree locally from the fetched ref under the repos root's `worktrees/`;
`git worktree add` itself does not need the helper. A `Username for 'https://github.com':` prompt means the command bypassed the helper:
press Ctrl-C, do not enter a username and do not switch the remote to SSH, and rerun the command
wrapped with `github-app-command.py` after logging in with the daily workstation user
(`bao login -no-print -method=userpass username=workstation-<handle>`) if needed. The Fish
`orgpull` helper wraps only `git pull --ff-only` for the current branch; it is
not a replacement for wrapping `fetch`, `clone`, `ls-remote`, or `push`. Operator command blocks
must give the wrapped command, not plain `git fetch`.

Agents inside `org-sandbox` must never run `bao login` (for the daily workstation user or admin),
`github-app-command.py`, `github-app-token.py`, `org-sandbox refresh-token`, or the Fish `orgpull`
helper on the host. Those commands use host OpenBao access and can read the App private key.
Inside a container the agent has only the injected 1-hour installation token in
`/run/secrets/gh-token`, used by the `gh` and git wrappers. That token is readable by the sandbox
`agent` user by design; treat it as a short-lived secret and never print it, copy it into repo
files/chat/PRs, or use it outside the sandbox.

### Keep the personal `gh` auth and Keychain out

Never run `gh auth login` inside the container, copy `~/.config/gh`, export a human
`GH_TOKEN`/`GITHUB_TOKEN`, import the operator's SSH keys, PAT, git credential helper, browser
profile, or Keychain items into the container. If personal `gh` auth is found in an agent context,
remove it with `gh auth logout --hostname github.com`, delete copied config/token files, and
revoke any copied token.

Agents use only the per-operator App identity for GitHub. Do not work around the sandbox with the
operator's `gh` CLI, git credentials, or Keychain. Never import bot-host SSH keys (for example
Air) into an agent context; bot-host maintenance is human-only and agents hand commands to the
operator instead.

## Verification inside org-sandbox

Run these checks through `org-sandbox exec --worktree <path> -- ...` so they execute as the
unprivileged container `agent` user, not the host user.

1. Confirm the container has no human login and no ambient host token:

   ```bash
   gh auth status
   gh auth token
   test -z "${GH_TOKEN:-}" && test -z "${GITHUB_TOKEN:-}"
   ```

   Host personal `gh` config and Keychain paths must not exist in the container, and
   `~/.config/gh`, `~/.ssh`, `~/.gitconfig`, and host `~/.config/*` must be unreachable. The
   only GitHub credential available is the host-minted short-lived token in
   `/run/secrets/gh-token` (used by the `gh`/git wrappers). Inspect its identity and expiry
   without printing the token value.

2. Confirm the App identity works for ordinary commands:

   ```bash
   gh pr view <number>
   ```

   The command succeeds with the injected App installation token and does not depend on any
   human `gh` login. An ordinary feature-branch push through the wrapper succeeds:

   ```bash
   git push origin <feature-branch>
   ```

   On the host, the equivalent helper check is:

   ```bash
   python3 llm/scripts/github-app-command.py --repo <owner>/<repo> -- gh pr view <number>
   ```

3. Confirm the boundary refuses privileged actions:

   - A direct protected-branch push (for example `git push origin main` or
     `git push origin develop`) is refused by the local pre-push hook and, if the hook is skipped,
     by the GitHub ruleset. The workstation-agent App is not a bypass actor. Never use
     `--no-verify`, `--force`, or `--admin` to get around this.
   - Merging a pull request is denied by the agent hook/OpenCode permissions, including
     `gh pr merge` and GitHub API merge calls. Do not attempt a merge to test branch
     protection; never pass `--admin`, use human credentials, or merge a pull request. Hand
     off to the operator.
   - Confirm no app private key, OpenBao token, `podverse-alpha-deploy` credential, kubeconfig,
     or host admin credential is present in the container environment or mounts.

## Human bypass stays with the operator

The `admins` and `reviewers` teams remain human Ruleset bypass actors for manual review, merge,
and break-glass work. Use the operator's own browser session or human `gh` CLI for those actions.
Agents must never merge pull requests, use human bypass, `gh pr merge --admin`, or the operator's
GitHub identity, and automation Apps must not be added as bypass actors. If an agent needs a
manual merge, review, or break-glass action, it stops and hands off to the operator.

The final local coding-harness lockdown standard in
[docs/AGENT-SANDBOX.md](../../docs/AGENT-SANDBOX.md) requires every local harness to be forced
through `org-sandbox` this way, with human-only break-glass kept outside agent reach.
