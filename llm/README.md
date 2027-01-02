# LLM guidance

Shared Cursor guidance for Podverse and MetaBoost. Those consumers load this directory
through the `org-shared` submodule, at `org-shared/llm/`.

Author a shared rule, skill, or prompt here. Repo-only guidance stays in that repo's
`.cursor/`. The repos, worktrees, and workspaces directory layout is in
[docs/REPOSITORY-LAYOUT.md](../docs/REPOSITORY-LAYOUT.md).

## Where files go

- `rules/` holds flat `*.mdc` files. Do not add `org-shared-load.mdc` here. That
  contract stays in each consumer.
- `skills/<name>/SKILL.md` is one folder per skill. Consumers link that folder from
  `.agents/skills/`, which is the directory Cursor and OpenCode both discover. Do not
  also link it from `.cursor/skills`.
- Every ABC skill (`abc*`) sets `metadata.opencode/autoinvoke: false` and
  `disable-model-invocation: true` in its frontmatter. OpenCode hides it from its available
  list and loads it only by exact `@<skill-id>`, such as `@abcarchive`; Cursor loads it only
  by exact `/<skill-id>`, such as `/abcarchive`. Bare prose must not trigger one. Keep both
  fields when adding an ABC skill.
- `prompts/` holds flat prompt files.
- `hooks/` holds `shell_approval.py` and `pre-push-protected.sh`. Each repo's
  `.cursor/hooks.json` points at the Python script. Do not put `hooks.json` here.
- `scripts/` holds shell scripts the skills use. Worktree removal is
  `scripts/remove-worktree.sh`. The worktree-remove-script rule tells every agent to give
  that script. A pasted `git worktree remove` or `git worktree prune` is not the command.
  `scripts/remove-remote-branch.sh` deletes safe remote branches after it checks that the
  repository's protected branches match `docs/BRANCH-PROTECTION.md`.
  `scripts/check-submodule.sh` fails when a consumer's `org-shared` checkout disagrees with
  the commit that repo records.
- `scripts/github-app-command.py` runs one command with a per-operator workstation-agent
  GitHub App token, or with an explicit `--openbao-path` for a host-only App such as
  `podverse-workflow-push`. `scripts/alpha-deploy/` holds the deterministic Podverse+MetaBoost alpha
  deploy engine and its operator-only host wrapper `run-alpha-deploy.sh`. The wrapper checks
  host prerequisites and runs `preflight`, `prepare-notes`, `stitch-notes`, or `ship`; it
  mints the dedicated `podverse-alpha-deploy` App token in process from
  `secret/infra/github/alpha-deploy`.
  Agents are hard-denied from invoking the wrapper or CLI; see
  [docs/ALPHA-DEPLOY.md](../docs/ALPHA-DEPLOY.md).

## Workstation-agent GitHub App helper

Each operator has a `podverse-agent-<github-handle>` GitHub App for ordinary coding-agent
work: clone/read, feature-branch commits and pushes, and pull request or issue commands. Its
permissions are Contents, Pull requests, and Issues read/write plus Metadata read. It has no
Administration or Ruleset bypass and is not installed with Workflows write. Workflow-file
edits stay a host-only operator handoff using `podverse-workflow-push` (below).

Store the App's `app_id` and `github_app_pem` in OpenBao at
`secret/infra/github/agents/<handle>`. Set the OpenBao path in the local shell (for example
in the operator's shell startup or direnv config):

```bash
export AGENT_GITHUB_APP_PATH=secret/infra/github/agents/<handle>
```

Run commands through the helper:

```bash
python3 llm/scripts/github-app-command.py --repo <owner>/<repo> -- <command> [args...]
```

The helper reads credentials from `--openbao-path` or `AGENT_GITHUB_APP_PATH`, discovers the
App installation for `--repo`, mints a short-lived installation token, and injects it through
`GH_TOKEN` and git's `http.extraHeader` environment (never argv). It also rewrites GitHub SSH
remote URLs (`git@github.com:` and `ssh://git@github.com/`) to HTTPS for the wrapped command so
git never falls back to SSH. It supports `gh`, `git`, and ordinary commands. It does not print
tokens. It needs a logged-in OpenBao session for the daily workstation user
(`workstation-<handle>`) that can read `secret/infra/github/agents/<handle>`
(`bao login -no-print -method=userpass username=workstation-<handle>`). OpenBao admin and
break-glass actions use `operator` (or a per-person admin user with `openbao-operator`).

Host checkouts use HTTPS remotes intentionally and have no stored Git credential. On the host,
wrap every network Git operation — `git clone`, `git fetch`, `git pull`, `git ls-remote`, and
`git push` — as well as `gh` commands. Never switch a remote to SSH or enter a GitHub username.
An existing SSH GitHub origin is rewritten to HTTPS by the helper for the wrapped command.
A `Username for 'https://github.com':` prompt means the command bypassed the helper: press
Ctrl-C and rerun it wrapped. For a repo without an `org-shared` submodule, such as
`pv-nixos-flake`, call the helper from the org-shared checkout:

```bash
python3 ~/repos/pv/org-shared/llm/scripts/github-app-command.py --repo podverse/pv-nixos-flake -- git -C ~/repos/pv/pv-nixos-flake fetch origin
```

Then run local commands such as `git worktree add` from the fetched ref without the helper. The
Fish `orgpull` helper is a convenience for current-branch `git pull --ff-only` only; it does not
cover `fetch`, `clone`, `ls-remote`, or `push`.

## Workflow-file pushes (`podverse-workflow-push`, host-only)

`.github/workflows/*` changes use the dedicated host-only `podverse-workflow-push` GitHub App,
never a per-operator App. Public GitHub App metadata (verified 2027-01-02) records app id
`6475711` and permissions Workflows write, Contents write, and Metadata read (no Pull requests
write). Agents prepare commits and PR text and stop; an operator pushes the branch on the host
with:

```bash
python3 ~/repos/pv/org-shared/llm/scripts/github-app-command.py --openbao-path secret/infra/github/workflow-push --repo podverse/org-shared -- git -C ~/repos/pv/worktrees/org-shared_feature_example push origin feature/example
```

The canonical OpenBao credential path is `secret/infra/github/workflow-push` with keys
`app_id` and `github_app_pem` and rotation/review metadata per `secret-expiry-tracking`. Daily
`workstation-<handle>` logins cannot read that path by default; host use logs in with
`operator` (or an `openbao-operator` admin) until a host-only least-privilege policy is added in
`k.podcastdj.com`. After the push, open the PR with the normal per-operator helper or the
operator's human UI (the App has no Pull requests write) and use normal review/merge. Never
inject `podverse-workflow-push` into a container, set it as `AGENT_GITHUB_APP_PATH` in
`org-sandbox`, add it as a Ruleset bypass actor, or widen `podverse-agent-<handle>`. See
[docs/GITHUB-TOKEN-POLICY.md](../docs/GITHUB-TOKEN-POLICY.md) for the full policy, metadata,
and remaining operator setup.

## First checkout of Podverse or MetaBoost

The consumer repos commit the symlinks. After a clone, and in each new worktree,
run this from that repo's root:

```bash
git submodule update --init --recursive
```

`org-shared/llm/MARKER` should then be readable. Cursor loads the shared files through the
symlinks. A separate clone of org-shared does not wire a consumer.

Run that command again after a `git pull` or branch checkout in the consumer that changes
the recorded commit. The pull updates the record and leaves `org-shared/` on the previous
commit. `git pull --recurse-submodules` updates both. The command checks out the commit the
consumer records. Leave `--remote` off. `--remote` checks out the tip of `main`.

When a shared file is added or removed, run this from the consumer repo root after the
marker is readable, then commit the symlink changes there with the submodule pointer:

```bash
./org-shared/llm/link-into-consumer.sh
```

A body edit is a pull request into org-shared `main`. This repo has no `develop` branch.
Do not commit on `main`. Then update the submodule pointer in each wired consumer, on a
`<type>/<slug>` branch in that consumer.

## Global OpenCode workflow skills

OpenCode sessions in repositories that are not org-shared consumers (`podverse/bots`,
`partytime`, `pv-nixos-flake`, and future repos) still need the explicit-only `abc*` workflow
skills. Link them once per computer from this checkout:

```bash
./llm/link-global-abc-skills.sh
```

The script links every `llm/skills/abc*` directory that contains `SKILL.md` into
`~/.agents/skills`, which OpenCode loads in every directory. A consumer repository's own
`.agents/skills` link takes precedence over the global link with the same ID. Run the script
again after moving the checkout. Do not copy the `abc*` skills into each repo.

Inside `org-sandbox`, the host home is not mounted. The launcher instead mounts only the
org-shared checkout's `llm/skills` directory read-only at `/run/org-shared/llm/skills`, and
`entrypoint.sh` links the same `abc*` directories (only those with `SKILL.md`) into
`/home/agent/.agents/skills` at container start. Repo-local `.agents/skills/<name>` still wins
over the global link with the same ID, explicit-only frontmatter is unchanged, and non-`abc`
skills are not linked globally. Non-consumer repositories such as `podverse/k.podcastdj.com`
get `@abcarchive` and the other ABC skills this way; existing containers need
`org-sandbox down` + `org-sandbox up` (or an image rebuild where entrypoint changed) to pick up
the new mount and links.

## Non-consumer repositories

Repositories that do not commit the `org-shared` submodule do not receive `llm/rules/**` or the
shared `AGENTS.md`. Add a short local `AGENTS.md` section (or rule) for any such repo where agents
write host operator instructions. It must require host GitHub network commands to use
`github-app-command.py` over HTTPS (never plain `git pull`/`fetch`/`push`, SSH, `gh auth login`,
or a username prompt), and require Fish-safe operator blocks with concrete values (no
angle-bracket placeholders, no unnecessary variables) and an explicit `cd` for another checkout.
Without that local rule, agents inside a sandbox can mistake the container's injected Git
credentials for host credentials and emit host commands that prompt for a GitHub username.

Do not put secrets in this repo.

## Check

From the org-shared root. The linker test builds a temporary consumer and removes that
directory on exit. The worktree test builds temporary repos with a submodule. Podverse and
MetaBoost stay unchanged.

```bash
bash llm/test/link-into-consumer.sh
bash llm/test/link-global-abc-skills.sh
bash llm/test/check-submodule.sh
bash llm/test/remove-worktree.sh
bash llm/test/migrate-worktree-layout.sh
bash llm/test/remove-remote-branch.sh
node --test worktree-env/test/*.test.mjs
python3 llm/hooks/test_shell_approval.py
python3 -m unittest discover -s scripts/alpha-deploy/tests -p 'test_*.py'
python3 llm/scripts/test_github_app_command.py
bash llm/hooks/test-pre-push.sh
```
