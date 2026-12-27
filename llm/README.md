# LLM guidance

Shared Cursor guidance for Podverse and MetaBoost. Those consumers load this directory
through the `org-shared` submodule, at `org-shared/llm/`.

Author a shared rule, skill, or prompt here. Repo-only guidance stays in that repo's
`.cursor/`.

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
  the commit that repo records. `scripts/github-app-command.py` runs `gh`, `git`, and other
  commands with a per-operator workstation-agent GitHub App token read from OpenBao. Set
  the local shell variable `AGENT_GITHUB_APP_PATH` to the operator's path,
  `secret/infra/github/agents/<handle>`, which holds `app_id` and `github_app_pem`. The
  helper defaults to that environment variable, accepts `--openbao-path`, discovers the
  installation for `--repo`, mints a short-lived installation token, and injects it only
  through `GH_TOKEN`/`GITHUB_TOKEN` and git `http.extraHeader` environment settings. For
  example: `python3 llm/scripts/github-app-command.py --repo owner/repo -- gh pr create`.
  The App has Contents, Pull requests, and Issues read/write plus Metadata read; do not
  grant Workflows write, Administration, or Ruleset bypass. Workflow edits are prepared as
  a patch for the operator to apply with human credentials. The separate
  `scripts/alpha-deploy-github.py` stays on `secret/infra/github/alpha-deploy`.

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

The script links every `llm/skills/abc*` directory into `~/.agents/skills`, which OpenCode
loads in every directory. A consumer repository's own `.agents/skills` link takes precedence
over the global link with the same ID. Run the script again after moving the checkout. Do not
copy the `abc*` skills into each repo.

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
bash llm/test/remove-remote-branch.sh
python3 llm/hooks/test_shell_approval.py
python3 llm/scripts/test_alpha_deploy_github.py
python3 llm/scripts/test_github_app_command.py
bash llm/hooks/test-pre-push.sh
```
