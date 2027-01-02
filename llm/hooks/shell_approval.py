#!/usr/bin/env python3
"""Allow, ask, or deny shell commands that push, merge, publish, or delete.

Cursor runs this on beforeShellExecution. Stdin is a JSON object with
"command". Stdout is {"permission":"ask"|"deny","user_message":...,"agent_message":...}
or {"permission":"allow"}. A command that does not match is allowed. A payload
that is not JSON is allowed, so a harness change does not stop every command.

Alpha deploys are operator-only on the host. Agent commands that invoke
`scripts/alpha-deploy/cli.py` or `scripts/alpha-deploy/run-alpha-deploy.sh`
are hard-denied with an operator-only reason and no approval prompt; there is
no agent deploy approval boundary. Merging a pull request is denied. There is
no transcript or skill exception for `gh pr merge`; agents do not merge pull
requests.

The generic workstation-agent helper (github-app-command.py) is unwrapped and
its inner command is classified with the normal rules: ordinary branch pushes
and PR/issue operations are allowed; merges are denied; protected branch pushes,
--admin, force pushes, deletes, and destructive commands ask.

OpenCode cannot run this script. opencode_config() is the same policy as
permission patterns. OpenCode's websearch and webfetch tools also ask by default,
except scoped public Podverse GitHub API webfetch URLs. Patterns cannot see the
current git branch.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys

PROTECTED_BRANCHES = frozenset({"main", "master", "develop", "staging"})
MERGE_REASON = "This merges a pull request."

VERSION_REF = re.compile(r"^v?\d+\.\d+\.\d+")
SYNC_SCRIPT = re.compile(r"^sync-.+-to-.+\.sh$")

ALPHA_DEPLOY_CLI_SUFFIX = "alpha-deploy/cli.py"
ALPHA_DEPLOY_RUN_SCRIPT = "run-alpha-deploy.sh"
ALPHA_DEPLOY_OPERATOR_ONLY_REASON = (
    "Alpha deploys are operator-only. Agents must not invoke the alpha deploy script or CLI; "
    "hand off to the operator with docs/ALPHA-DEPLOY.md."
)
AGENT_HELPER_SCRIPT = "github-app-command.py"
STAGING_SYNC_SCRIPT = "sync-develop-to-staging.sh"

PUBLISHERS = frozenset({"npm", "pnpm", "yarn", "bun"})
NPM_VALUE_FLAGS = frozenset(
    {
        "--prefix",
        "-C",
        "--userconfig",
        "--globalconfig",
        "--cache",
        "--registry",
        "-w",
        "--workspace",
        "--include",
        "--omit",
        "--loglevel",
        "--script-shell",
        "--foreground-scripts",
    }
)

GIT_GLOBAL_VALUES = frozenset(
    {
        "-C",
        "-c",
        "--git-dir",
        "--work-tree",
        "--namespace",
        "--super-prefix",
        "--config-env",
    }
)
GIT_GLOBAL_BOOLS = frozenset(
    {
        "-p",
        "--paginate",
        "-P",
        "--no-pager",
        "--bare",
        "--no-replace-objects",
        "--literal-pathspecs",
        "--glob-pathspecs",
        "--noglob-pathspecs",
        "--icase-pathspecs",
        "--no-optional-locks",
    }
)

PUSH_VALUE_FLAGS = frozenset(
    {
        "--exec",
        "--receive-pack",
        "--repo",
        "-o",
        "--push-option",
        "--recurse-submodules",
    }
)

# Ordinary pushes to a worktree branch are allowed before the ask rules. The
# specific protected-ref and risky-push ask rules come after these, so they win
# when both match. Keep these out of ALLOW_PATTERNS, which renders after asks.
PUSH_ALLOW_PATTERNS = (
    "git push *",
    "git * push *",
)

# Last matching OpenCode rule wins. Ask rules come first. A dry run is allow
# and is listed after every ask, so it wins when both match.
# OpenCode matches raw command text, so anchor sync-script patterns to actual
# paths and shell interpreters. A quoted script name in another command's
# arguments is not an invocation.
SYNC_SCRIPT_ASK_PATTERNS = (
    "sync-*-to-*.sh*",
    "./*sync-*-to-*.sh*",
    "../*sync-*-to-*.sh*",
    "scripts/publish/sync-*-to-*.sh*",
    "/*/scripts/publish/sync-*-to-*.sh*",
    "bash *sync-*-to-*.sh*",
    "sh *sync-*-to-*.sh*",
    "zsh *sync-*-to-*.sh*",
    "dash *sync-*-to-*.sh*",
    "/bin/*sh *sync-*-to-*.sh*",
    "/usr/bin/*sh *sync-*-to-*.sh*",
    "/usr/local/bin/*sh *sync-*-to-*.sh*",
    "/opt/homebrew/bin/*sh *sync-*-to-*.sh*",
    "env *sync-*-to-*.sh*",
    "sudo *sync-*-to-*.sh*",
    "command *sync-*-to-*.sh*",
    "time *sync-*-to-*.sh*",
    "nice *sync-*-to-*.sh*",
    "nohup *sync-*-to-*.sh*",
)

BASE_ASK_PATTERNS = (
    "git push --force*",
    "git push * --force*",
    "git push -*f *",
    "git push * -f*",
    "git push --no-verify*",
    "git push * --no-verify*",
    "git push --delete*",
    "git push * --delete*",
    "git push * :*",
    "git push --all*",
    "git push * --all*",
    "git push --mirror*",
    "git push * --mirror*",
    "git push --tags*",
    "git push * --tags*",
    "git push --follow-tags*",
    "git push * --follow-tags*",
    "git push * refs/tags/*",
    "git push * tag *",
    "git push * v*.*.*",
    "git push * main *",
    "git push main *",
    "git push *:main *",
    "git push *refs/heads/main *",
    "git push * develop *",
    "git push develop *",
    "git push *:develop *",
    "git push *refs/heads/develop *",
    "git push * staging *",
    "git push staging *",
    "git push *:staging *",
    "git push *refs/heads/staging *",
    "git push * master *",
    "git push master *",
    "git push *:master *",
    "git push *refs/heads/master *",
    "git push *+main *",
    "git push *+develop *",
    "git push *+staging *",
    "git push *+master *",
    "git push *'main'*",
    'git push *"main"*',
    "git push *'develop'*",
    'git push *"develop"*',
    "git push *'staging'*",
    'git push *"staging"*',
    "git push *'master'*",
    'git push *"master"*',
    "git * push * main *",
    "git * push * develop *",
    "git * push * staging *",
    "git * push * master *",
    "git * push *refs/heads/main *",
    "git * push *refs/heads/develop *",
    "git * push *refs/heads/staging *",
    "git * push *refs/heads/master *",
    "git * push *+main *",
    "git * push *+develop *",
    "git * push *+staging *",
    "git * push *+master *",
    "git * push *'main'*",
    'git * push *"main"*',
    "git * push *'develop'*",
    'git * push *"develop"*',
    "git * push *'staging'*",
    'git * push *"staging"*',
    "git * push *'master'*",
    'git * push *"master"*',
    "git * push --force*",
    "git * push * --force*",
    "git * push --no-verify*",
    "git * push * --no-verify*",
    "git * push --delete*",
    "git * push * --delete*",
    "git * push --tags*",
    "git * push * --tags*",
    "git * push --follow-tags*",
    "git * push * --follow-tags*",
    "git * push *:main *",
    "git * push *:develop *",
    "git * push *:staging *",
    "git * push *:master *",
    "gh issue delete *",
    "gh * issue delete *",
    "gh release create *",
    "gh * release create *",
    "npm publish *",
    "pnpm publish *",
    "yarn publish *",
    "bun publish *",
    *SYNC_SCRIPT_ASK_PATTERNS,
    "git worktree remove *",
    "git * worktree remove *",
    "git checkout *",
    "git * checkout *",
    "git switch *",
    "git * switch *",
    "git stash *",
    "git * stash *",
    "git reset *",
    "git * reset *",
    "git clean *",
    "git * clean *",
    "git restore *",
    "git * restore *",
)

AGENT_HELPER_ASK_PATTERNS = tuple(
    "*%s* %s" % (AGENT_HELPER_SCRIPT, pattern) for pattern in BASE_ASK_PATTERNS
)
ALPHA_DEPLOY_DENY_PATTERNS = (
    "python *alpha-deploy/cli.py*",
    "python3 *alpha-deploy/cli.py*",
    "python* *alpha-deploy/cli.py*",
    "env *python* *alpha-deploy/cli.py*",
    "sudo *python* *alpha-deploy/cli.py*",
    "*/*python* *alpha-deploy/cli.py*",
    "scripts/alpha-deploy/cli.py*",
    "./*alpha-deploy/cli.py*",
    "../*alpha-deploy/cli.py*",
    "/*/scripts/alpha-deploy/cli.py*",
    "run-alpha-deploy.sh*",
    "./*alpha-deploy/run-alpha-deploy.sh*",
    "../*alpha-deploy/run-alpha-deploy.sh*",
    "scripts/alpha-deploy/run-alpha-deploy.sh*",
    "/*/scripts/alpha-deploy/run-alpha-deploy.sh*",
    "bash *run-alpha-deploy.sh*",
    "sh *run-alpha-deploy.sh*",
    "zsh *run-alpha-deploy.sh*",
    "dash *run-alpha-deploy.sh*",
    "/bin/*sh *run-alpha-deploy.sh*",
    "/usr/bin/*sh *run-alpha-deploy.sh*",
    "/usr/local/bin/*sh *run-alpha-deploy.sh*",
    "/opt/homebrew/bin/*sh *run-alpha-deploy.sh*",
    "env *run-alpha-deploy.sh*",
    "sudo *run-alpha-deploy.sh*",
    "command *run-alpha-deploy.sh*",
    "time *run-alpha-deploy.sh*",
    "nice *run-alpha-deploy.sh*",
    "nohup *run-alpha-deploy.sh*",
)
DENY_PATTERNS = (
    *ALPHA_DEPLOY_DENY_PATTERNS,
    "gh pr merge *",
    "gh -R * pr merge *",
    "gh --repo * pr merge *",
    "gh --repo=* pr merge *",
    "%s gh pr merge *" % ("*" + AGENT_HELPER_SCRIPT + "*"),
    "%s gh -R * pr merge *" % ("*" + AGENT_HELPER_SCRIPT + "*"),
    "%s gh --repo * pr merge *" % ("*" + AGENT_HELPER_SCRIPT + "*"),
    "%s gh --repo=* pr merge *" % ("*" + AGENT_HELPER_SCRIPT + "*"),
    "gh api *pulls/*/merge*",
    "gh -R * api *pulls/*/merge*",
    "gh --repo * api *pulls/*/merge*",
    "gh --repo=* api *pulls/*/merge*",
    "%s gh api *pulls/*/merge*" % ("*" + AGENT_HELPER_SCRIPT + "*"),
    "%s gh -R * api *pulls/*/merge*" % ("*" + AGENT_HELPER_SCRIPT + "*"),
    "%s gh --repo * api *pulls/*/merge*" % ("*" + AGENT_HELPER_SCRIPT + "*"),
    "%s gh --repo=* api *pulls/*/merge*" % ("*" + AGENT_HELPER_SCRIPT + "*"),
    "gh api *mergePullRequest*",
    "gh -R * api *mergePullRequest*",
    "gh --repo * api *mergePullRequest*",
    "gh --repo=* api *mergePullRequest*",
    "%s gh api *mergePullRequest*" % ("*" + AGENT_HELPER_SCRIPT + "*"),
    "%s gh -R * api *mergePullRequest*" % ("*" + AGENT_HELPER_SCRIPT + "*"),
    "%s gh --repo * api *mergePullRequest*" % ("*" + AGENT_HELPER_SCRIPT + "*"),
    "%s gh --repo=* api *mergePullRequest*" % ("*" + AGENT_HELPER_SCRIPT + "*"),
)
ASK_PATTERNS = (
    *BASE_ASK_PATTERNS,
    *AGENT_HELPER_ASK_PATTERNS,
)

# OpenCode web tools ask by default. The sandbox egress proxy still enforces
# its domain allowlist after approval. Scoped public Podverse GitHub API reads
# and curated official documentation for the org stack are safe to allow after
# the ask rules; keep websearch and all other URLs human-gated.
WEB_TOOL_ASK_RULES = (
    {"action": "websearch", "resource": "*", "effect": "ask"},
    {"action": "webfetch", "resource": "*", "effect": "ask"},
)
WEB_TOOL_ALLOW_RULES = (
    # Podverse GitHub API (public org/repo metadata)
    {
        "action": "webfetch",
        "resource": "https://api.github.com/repos/podverse/*",
        "effect": "allow",
    },
    {
        "action": "webfetch",
        "resource": "https://api.github.com/orgs/podverse/*",
        "effect": "allow",
    },
    {
        "action": "webfetch",
        "resource": "https://api.github.com/users/podverse/*",
        "effect": "allow",
    },
    # Core runtimes and languages
    {
        "action": "webfetch",
        "resource": "https://nodejs.org/api/*",
        "effect": "allow",
    },
    {
        "action": "webfetch",
        "resource": "https://nodejs.org/docs/*",
        "effect": "allow",
    },
    {
        "action": "webfetch",
        "resource": "https://www.typescriptlang.org/docs/*",
        "effect": "allow",
    },
    {
        "action": "webfetch",
        "resource": "https://docs.python.org/*",
        "effect": "allow",
    },
    {
        "action": "webfetch",
        "resource": "https://developer.mozilla.org/en-US/docs/*",
        "effect": "allow",
    },
    # Frontend, mobile, and testing
    {
        "action": "webfetch",
        "resource": "https://nextjs.org/docs/*",
        "effect": "allow",
    },
    {
        "action": "webfetch",
        "resource": "https://react.dev/reference/*",
        "effect": "allow",
    },
    {
        "action": "webfetch",
        "resource": "https://react.dev/learn/*",
        "effect": "allow",
    },
    {
        "action": "webfetch",
        "resource": "https://reactnative.dev/docs/*",
        "effect": "allow",
    },
    {
        "action": "webfetch",
        "resource": "https://docs.expo.dev/*",
        "effect": "allow",
    },
    {
        "action": "webfetch",
        "resource": "https://playwright.dev/docs/*",
        "effect": "allow",
    },
    {
        "action": "webfetch",
        "resource": "https://vitest.dev/*",
        "effect": "allow",
    },
    # Infrastructure, containers, GitOps, and data
    {
        "action": "webfetch",
        "resource": "https://docs.docker.com/*",
        "effect": "allow",
    },
    {
        "action": "webfetch",
        "resource": "https://kubernetes.io/docs/*",
        "effect": "allow",
    },
    {
        "action": "webfetch",
        "resource": "https://argo-cd.readthedocs.io/*",
        "effect": "allow",
    },
    {
        "action": "webfetch",
        "resource": "https://openbao.org/docs/*",
        "effect": "allow",
    },
    {
        "action": "webfetch",
        "resource": "https://www.postgresql.org/docs/*",
        "effect": "allow",
    },
    {
        "action": "webfetch",
        "resource": "https://docs.github.com/*",
        "effect": "allow",
    },
)

READONLY_ALLOW_PATTERNS = (
    "git log *",
    "git show *",
    "git diff *",
    "git status *",
    "git grep *",
    "git blame *",
    "git describe *",
    "git rev-parse *",
    "git rev-list *",
    "git shortlog *",
    "git merge-base *",
    "git ls-files *",
    "git ls-tree *",
    "git cat-file *",
    "git for-each-ref *",
    "git stash list *",
    "git stash show *",
    "gh pr view *",
    "gh pr list *",
    "gh pr status *",
    "gh pr checks *",
    "gh pr diff *",
    "gh issue view *",
    "gh issue list *",
    "gh issue status *",
    "gh release view *",
    "gh release list *",
    "gh run list *",
    "gh run view *",
    "gh run watch *",
    "gh search *",
    "gh api *",
)

ALLOW_PATTERNS = (
    "git add *",
    "git commit *",
    "gh issue create *",
    "gh issue comment *",
    "gh issue edit *",
    "gh issue close *",
    "gh issue reopen *",
    "gh pr create *",
    "gh pr comment *",
    "gh pr edit *",
    *READONLY_ALLOW_PATTERNS,
    "git push *--dry-run*",
    "npm publish --dry-run *",
    "npm *--dry-run* publish *",
    "pnpm publish --dry-run *",
    "pnpm *--dry-run* publish *",
    "yarn publish --dry-run *",
    "bun publish --dry-run *",
)

PRIMARY_CHECKOUT_REASON = (
    "This changes the primary checkout. Create or use a linked worktree under worktrees/ instead."
)
PRIMARY_WRITE_SUBCOMMANDS = frozenset(
    {
        "add",
        "am",
        "apply",
        "checkout",
        "cherry-pick",
        "clean",
        "commit",
        "merge",
        "mv",
        "pull",
        "push",
        "rebase",
        "reset",
        "restore",
        "revert",
        "rm",
        "stash",
        "switch",
    }
)
BRANCH_WRITE_FLAGS = frozenset(
    {
        "-m",
        "-M",
        "-d",
        "-D",
        "-c",
        "-C",
        "-f",
        "--move",
        "--delete",
        "--copy",
        "--force",
    }
)
BRANCH_READ_FLAGS = frozenset(
    {
        "-a",
        "-l",
        "-r",
        "-v",
        "-vv",
        "--all",
        "--list",
        "--contains",
        "--no-contains",
        "--merged",
        "--no-merged",
        "--points-at",
        "--show-current",
        "--remotes",
        "--verbose",
        "--column",
        "--no-column",
        "--color",
        "--no-color",
    }
)
SUBMODULE_READ_SUBCOMMANDS = frozenset({"", "status", "summary"})


def opencode_config():
    rules = [
        {"action": "shell", "resource": pattern, "effect": "allow"}
        for pattern in PUSH_ALLOW_PATTERNS
    ]
    rules.extend({"action": "shell", "resource": pattern, "effect": "ask"} for pattern in ASK_PATTERNS)
    rules.extend(WEB_TOOL_ASK_RULES)
    rules.extend(WEB_TOOL_ALLOW_RULES)
    rules.extend(
        {"action": "shell", "resource": pattern, "effect": "allow"} for pattern in ALLOW_PATTERNS
    )
    rules.extend(
        {"action": "shell", "resource": pattern, "effect": "deny"} for pattern in DENY_PATTERNS
    )
    return {"$schema": "https://opencode.ai/config.json", "permissions": rules}


def render_opencode_config():
    return json.dumps(opencode_config(), indent=2) + "\n"


def wild_match(pattern, text):
    def rec(pattern_index, text_index):
        if pattern_index == len(pattern):
            return text_index == len(text)
        if pattern[pattern_index] == "*":
            for next_index in range(text_index, len(text) + 1):
                if rec(pattern_index + 1, next_index):
                    return True
            return False
        if text_index == len(text):
            return False
        if pattern[pattern_index] in ("?", text[text_index]):
            return rec(pattern_index + 1, text_index + 1)
        return False

    return rec(0, 0)


def shell_match(pattern, text):
    if wild_match(pattern, text):
        return True
    if pattern.endswith(" *"):
        return wild_match(pattern[:-2], text)
    return False


def opencode_effect(command):
    effect = "allow"
    for segment in split_segments(command):
        segment_effect = "allow"
        for pattern, rule_effect in _opencode_rules():
            if shell_match(pattern, segment):
                segment_effect = rule_effect
        if segment_effect == "deny":
            return "deny"
        if segment_effect == "ask":
            effect = "ask"
    return effect


def _opencode_rules():
    for pattern in PUSH_ALLOW_PATTERNS:
        yield pattern, "allow"
    for pattern in ASK_PATTERNS:
        yield pattern, "ask"
    for pattern in ALLOW_PATTERNS:
        yield pattern, "allow"
    for pattern in DENY_PATTERNS:
        yield pattern, "deny"


DENY_REASONS = frozenset({MERGE_REASON, ALPHA_DEPLOY_OPERATOR_ONLY_REASON})


def decide(command, branch, cwd=None):
    """Return (permission, reason). branch is the checkout name, or None."""
    permission = "allow"
    reason = None
    for segment in split_segments(command):
        segment_reason = classify_segment(segment, branch, is_primary_segment(segment, cwd))
        if segment_reason is None:
            continue
        if segment_reason in DENY_REASONS:
            return "deny", segment_reason
        if permission == "allow":
            permission = "ask"
            reason = segment_reason
    return permission, reason


def is_primary_segment(segment, cwd):
    argv = strip_wrappers(tokenize(segment))
    inner = helper_inner_argv(argv)
    if inner is not None:
        argv = strip_wrappers(inner)
    if not argv or os.path.basename(argv[0]) != "git":
        return False
    named_cwd = git_dash_c(argv)
    path = named_cwd or cwd
    if not path:
        return False
    if cwd and not os.path.isabs(path):
        path = os.path.join(cwd, path)
    return is_primary_checkout(path)


def is_primary_checkout(path):
    if not path or not os.path.isdir(path):
        return False
    git_dir = git_absolute_path(path, "--git-dir")
    common_dir = git_absolute_path(path, "--git-common-dir")
    if not git_dir or not common_dir:
        return False
    return os.path.realpath(git_dir) == os.path.realpath(common_dir)


def git_absolute_path(path, flag):
    try:
        result = subprocess.run(
            ["git", "-C", path, "rev-parse", "--path-format=absolute", flag],
            check=False,
            capture_output=True,
            text=True,
            timeout=2,
        )
    except (OSError, subprocess.TimeoutExpired):
        return None
    if result.returncode != 0:
        return None
    value = result.stdout.strip()
    return value or None


def git_mutates_primary(subcommand, rest):
    if subcommand in PRIMARY_WRITE_SUBCOMMANDS:
        if subcommand == "push":
            flags, _positionals = parse_push_args(rest)
            return not flags["dry_run"]
        return True
    if subcommand == "branch":
        if any(arg in BRANCH_WRITE_FLAGS for arg in rest):
            return True
        if any(
            arg in BRANCH_READ_FLAGS
            or arg.startswith("--format")
            or arg.startswith("--sort")
            or arg.startswith("--set-upstream-to")
            for arg in rest
        ):
            return any(arg.startswith("--set-upstream-to") for arg in rest)
        return any(not arg.startswith("-") for arg in rest)
    if subcommand == "submodule":
        first = rest[0] if rest else ""
        return first not in SUBMODULE_READ_SUBCOMMANDS
    return False


def needs_current_branch(command):
    for segment in split_segments(command):
        argv = strip_wrappers(tokenize(segment))
        inner = helper_inner_argv(argv)
        if inner is not None:
            argv = strip_wrappers(inner)
        if not argv or os.path.basename(argv[0]) != "git":
            continue
        subcommand, rest = git_command(argv)
        if subcommand != "push":
            continue
        flags, positionals = parse_push_args(rest)
        if flags["dry_run"] or flags["all"] or flags["mirror"] or flags["tags"]:
            continue
        _remote, refs = split_remote(positionals)
        if flags["delete"] and refs:
            continue
        if not refs:
            return True
        if any(kind == "head" for kind, _name in refs):
            return True
    return False


def classify_segment(segment, branch, primary=False):
    return classify_argv(strip_wrappers(tokenize(segment)), branch, primary)


def classify_argv(argv, branch, primary=False):
    if not argv:
        return None
    alpha_reason = alpha_deploy_reason(argv)
    if alpha_reason is not None:
        return alpha_reason
    helper = agent_helper_parts(argv)
    if helper:
        _repo, inner_argv = helper
        return classify_argv(strip_wrappers(inner_argv), branch, primary)
    if sync_script(argv):
        return "This runs a publish sync script."
    base = os.path.basename(argv[0])
    if base == "git":
        return classify_git(argv, branch, primary)
    if base in ("gh", "gh.exe"):
        return classify_gh(argv)
    if base in PUBLISHERS:
        return classify_publish(argv)
    return None


def alpha_deploy_reason(argv):
    normalized = [token.replace("\\", "/") for token in argv]
    if not normalized:
        return None
    base = os.path.basename(normalized[0])
    if base in ("python", "python3") or base.startswith(("python2.", "python3.")):
        if any(ALPHA_DEPLOY_CLI_SUFFIX in token for token in normalized[1:]):
            return ALPHA_DEPLOY_OPERATOR_ONLY_REASON
        return None
    if ALPHA_DEPLOY_CLI_SUFFIX in normalized[0]:
        return ALPHA_DEPLOY_OPERATOR_ONLY_REASON
    if base == ALPHA_DEPLOY_RUN_SCRIPT or normalized[0].endswith("/" + ALPHA_DEPLOY_RUN_SCRIPT):
        return ALPHA_DEPLOY_OPERATOR_ONLY_REASON
    if base in ("bash", "sh", "zsh", "dash"):
        for token in normalized[1:]:
            if token.startswith("-"):
                continue
            if (
                os.path.basename(token) == ALPHA_DEPLOY_RUN_SCRIPT
                or ALPHA_DEPLOY_CLI_SUFFIX in token
                or ALPHA_DEPLOY_RUN_SCRIPT in token
            ):
                return ALPHA_DEPLOY_OPERATOR_ONLY_REASON
    return None


def sync_script(argv):
    """True when the command executes a publish sync script, not when it only names one."""
    shells = {"bash", "sh", "zsh", "dash"}
    if SYNC_SCRIPT.match(os.path.basename(argv[0])):
        return True
    if os.path.basename(argv[0]) not in shells:
        return False
    for token in argv[1:]:
        if token.startswith("-"):
            continue
        if SYNC_SCRIPT.match(os.path.basename(token)):
            return True
    return False


def classify_git(argv, branch, primary=False):
    subcommand, rest = git_command(argv)
    if primary and git_mutates_primary(subcommand, rest):
        return PRIMARY_CHECKOUT_REASON
    if subcommand == "worktree" and rest and rest[0] == "remove":
        return "This removes a git worktree."
    if subcommand != "push":
        return None
    flags, positionals = parse_push_args(rest)
    if flags["dry_run"]:
        return None
    _remote, refs = split_remote(positionals)
    protected = []
    deleted_protected = []
    deleted = flags["delete"]
    tag = flags["tags"]
    uses_head = False
    for kind, name in refs:
        if kind == "head":
            uses_head = True
            continue
        if kind == "tag":
            tag = True
            continue
        if kind == "delete":
            deleted = True
            branch_name = short_branch(name)
            if branch_name in PROTECTED_BRANCHES:
                deleted_protected.append(branch_name)
            continue
        if kind == "branch" and name in PROTECTED_BRANCHES:
            protected.append(name)
    if uses_head or not refs:
        if branch in PROTECTED_BRANCHES:
            protected.append(branch)
        elif uses_head and branch is None and not flags["all"] and not flags["mirror"]:
            return "This push uses HEAD, and the current branch could not be read."
        elif not refs and branch is None and not flags["all"] and not flags["mirror"] and not tag and not deleted:
            return "This push does not name a branch, and the current branch could not be read."
    if flags["all"]:
        return "This pushes every branch, including protected branches."
    if flags["mirror"]:
        return "This mirror-pushes the repository."
    if deleted_protected:
        return "This deletes the protected branch %s." % deleted_protected[0]
    if protected and flags["force"]:
        return "This force-pushes the protected branch %s." % protected[0]
    if protected:
        if flags["no_verify"]:
            return "This pushes the protected branch %s with --no-verify." % protected[0]
        return "This pushes the protected branch %s." % protected[0]
    if flags["force"]:
        return "This is a force push."
    if deleted:
        return "This deletes a remote ref."
    if tag:
        return "This pushes a tag."
    if flags["no_verify"]:
        return "This push uses --no-verify, which skips the git hook."
    return None


def classify_gh(argv):
    tokens = argv[1:]
    for index in range(len(tokens) - 1):
        if tokens[index] == "pr" and tokens[index + 1] == "merge":
            return MERGE_REASON
        if tokens[index] == "issue" and tokens[index + 1] == "delete":
            return "This deletes a GitHub issue."
        if tokens[index] == "release" and tokens[index + 1] == "create":
            return "This creates a GitHub release."
    if "api" in tokens:
        joined = " ".join(tokens)
        if re.search(r"/pulls/\d+/merge\b", joined) or "mergePullRequest" in joined:
            return MERGE_REASON
    return None


def classify_publish(argv):
    if "--dry-run" in argv:
        return None
    index = 1
    while index < len(argv):
        arg = argv[index]
        if arg == "--":
            index += 1
            break
        if arg in NPM_VALUE_FLAGS:
            index += 2
            continue
        if arg.startswith("-"):
            index += 1
            continue
        break
    if index < len(argv) and argv[index] == "publish":
        return "This publishes an npm package."
    return None


def git_command(argv):
    index = 1
    while index < len(argv):
        arg = argv[index]
        if arg == "--":
            index += 1
            break
        option_name = arg.split("=", 1)[0]
        if arg in GIT_GLOBAL_VALUES:
            index += 2
            continue
        if option_name in GIT_GLOBAL_VALUES:
            index += 1
            continue
        if arg in GIT_GLOBAL_BOOLS:
            index += 1
            continue
        if arg.startswith("-") and not arg.startswith("--") and all(char in "pP" for char in arg[1:]):
            index += 1
            continue
        break
    if index >= len(argv):
        return None, []
    return argv[index], argv[index + 1 :]


def parse_push_args(args):
    flags = {
        "force": False,
        "delete": False,
        "tags": False,
        "dry_run": False,
        "no_verify": False,
        "all": False,
        "mirror": False,
    }
    positionals = []
    index = 0
    while index < len(args):
        arg = args[index]
        if arg == "--":
            positionals.extend(args[index + 1 :])
            break
        if arg in ("--force", "--force-with-lease") or arg.startswith("--force=") or arg.startswith("--force-with-lease"):
            flags["force"] = True
            index += 1
            continue
        if arg in ("--delete",) or arg.startswith("--delete="):
            flags["delete"] = True
            if arg.startswith("--delete="):
                positionals.append(arg.split("=", 1)[1])
            index += 1
            continue
        if arg in ("--tags", "--follow-tags"):
            flags["tags"] = True
            index += 1
            continue
        if arg in ("--dry-run",):
            flags["dry_run"] = True
            index += 1
            continue
        if arg == "--no-verify":
            flags["no_verify"] = True
            index += 1
            continue
        if arg == "--all":
            flags["all"] = True
            index += 1
            continue
        if arg == "--mirror":
            flags["mirror"] = True
            index += 1
            continue
        if arg in PUSH_VALUE_FLAGS:
            index += 2
            continue
        if arg.startswith("--") and "=" in arg:
            index += 1
            continue
        if arg.startswith("--"):
            index += 1
            continue
        if arg.startswith("-") and arg != "-":
            value_taken = False
            for char in arg[1:]:
                if char == "f":
                    flags["force"] = True
                elif char == "n":
                    flags["dry_run"] = True
                elif char == "o" and not value_taken:
                    value_taken = True
                    index += 1
            index += 1
            continue
        positionals.append(arg)
        index += 1
    return flags, positionals


def split_remote(positionals):
    if not positionals:
        return None, []
    if is_refspec(positionals[0]):
        return None, expand_refs(positionals)
    return positionals[0], expand_refs(positionals[1:])


def is_refspec(token):
    if token.startswith("+") or token.startswith("refs/") or ":" in token:
        return True
    return token in ("HEAD", "@", "tag")


def expand_refs(tokens):
    refs = []
    index = 0
    while index < len(tokens):
        token = tokens[index]
        if token == "tag" and index + 1 < len(tokens):
            refs.append(("tag", tokens[index + 1]))
            index += 2
            continue
        refs.append(classify_ref(token))
        index += 1
    return refs


def classify_ref(refspec):
    spec = refspec[1:] if refspec.startswith("+") else refspec
    if spec.startswith(":"):
        return ("delete", spec[1:])
    if ":" in spec:
        _source, dest = spec.split(":", 1)
        if dest == "":
            return ("delete", _source)
        return classify_one(dest)
    return classify_one(spec)


def classify_one(ref):
    if ref in ("HEAD", "@"):
        return ("head", None)
    if ref.startswith("refs/tags/"):
        return ("tag", ref)
    if ref.startswith("refs/heads/"):
        return ("branch", ref[len("refs/heads/") :])
    if ref.startswith("refs/"):
        return ("other", ref)
    if VERSION_REF.match(ref):
        return ("tag", ref)
    return ("branch", ref)


def short_branch(name):
    if name.startswith("refs/heads/"):
        return name[len("refs/heads/") :]
    if name.startswith("refs/tags/"):
        return None
    return name


def strip_wrappers(argv):
    index = 0
    while index < len(argv):
        token = argv[index]
        if token in ("sudo", "command", "time", "nice", "nohup"):
            index += 1
            while index < len(argv) and argv[index].startswith("-"):
                flag = argv[index]
                index += 1
                if flag in ("-u", "-g") and index < len(argv):
                    index += 1
            continue
        if token == "env":
            index += 1
            while index < len(argv) and argv[index].startswith("-"):
                index += 1
            while index < len(argv) and "=" in argv[index] and not argv[index].startswith("-"):
                index += 1
            continue
        if (
            "=" in token
            and not token.startswith("-")
            and "/" not in token
            and not token.startswith(".")
        ):
            index += 1
            continue
        break
    return argv[index:]


def split_segments(command):
    segments = []
    buf = []
    index = 0
    quote = None
    while index < len(command):
        char = command[index]
        if quote is not None:
            buf.append(char)
            if char == "\\" and quote == '"' and index + 1 < len(command):
                buf.append(command[index + 1])
                index += 2
                continue
            if char == quote:
                quote = None
            index += 1
            continue
        if char in ('"', "'"):
            quote = char
            buf.append(char)
            index += 1
            continue
        if char == "\\" and index + 1 < len(command):
            buf.append(command[index + 1])
            index += 2
            continue
        if command.startswith("&&", index) or command.startswith("||", index):
            segments.append("".join(buf))
            buf = []
            index += 2
            continue
        if char in ";\n|&":
            segments.append("".join(buf))
            buf = []
            index += 1
            continue
        buf.append(char)
        index += 1
    segments.append("".join(buf))
    return [segment.strip() for segment in segments if segment.strip()]


def tokenize(segment):
    tokens = []
    buf = []
    index = 0
    quote = None
    while index < len(segment):
        char = segment[index]
        if quote is not None:
            if char == "\\" and quote == '"' and index + 1 < len(segment):
                buf.append(segment[index + 1])
                index += 2
                continue
            if char == quote:
                quote = None
                index += 1
                continue
            buf.append(char)
            index += 1
            continue
        if char in ('"', "'"):
            quote = char
            index += 1
            continue
        if char == "\\" and index + 1 < len(segment):
            buf.append(segment[index + 1])
            index += 2
            continue
        if char.isspace():
            if buf:
                tokens.append("".join(buf))
                buf = []
            index += 1
            continue
        buf.append(char)
        index += 1
    if buf:
        tokens.append("".join(buf))
    return tokens


def read_branch(cwd):
    try:
        result = subprocess.run(
            ["git", "rev-parse", "--abbrev-ref", "HEAD"],
            cwd=cwd or None,
            check=False,
            capture_output=True,
            text=True,
            timeout=2,
        )
    except (OSError, subprocess.TimeoutExpired):
        return None
    if result.returncode != 0:
        return None
    name = result.stdout.strip()
    if name == "" or name == "HEAD":
        return None
    return name


def git_dash_c(argv):
    index = 1
    while index < len(argv):
        arg = argv[index]
        if arg == "--":
            break
        if arg == "-C" and index + 1 < len(argv):
            return argv[index + 1]
        option_name = arg.split("=", 1)[0]
        if arg in GIT_GLOBAL_VALUES:
            index += 2
            continue
        if option_name in GIT_GLOBAL_VALUES:
            index += 1
            continue
        if arg in GIT_GLOBAL_BOOLS:
            index += 1
            continue
        if arg.startswith("-") and not arg.startswith("--") and all(char in "pP" for char in arg[1:]):
            index += 1
            continue
        break
    return None


def staging_sync_invocation(argv):
    shells = {"bash", "sh", "zsh", "dash"}
    script_index = None
    if os.path.basename(argv[0]) == STAGING_SYNC_SCRIPT:
        script_index = 0
    elif os.path.basename(argv[0]) in shells:
        for index, token in enumerate(argv[1:], start=1):
            if token.startswith("-"):
                continue
            if os.path.basename(token) == STAGING_SYNC_SCRIPT:
                script_index = index
                break
    if script_index is None:
        return False
    extras = argv[script_index + 1 :]
    return extras == [] or extras == ["--dry-run"]


def develop_push_allowed(argv, branch):
    subcommand, rest = git_command(argv)
    if subcommand != "push":
        return False
    flags, positionals = parse_push_args(rest)
    if flags["force"] or flags["delete"] or flags["tags"] or flags["all"] or flags["mirror"]:
        return False
    if flags["dry_run"]:
        return True
    _remote, refs = split_remote(positionals)
    saw_develop = False
    uses_head = False
    for kind, name in refs:
        if kind == "head":
            uses_head = True
            continue
        if kind == "branch" and name == "develop":
            saw_develop = True
            continue
        return False
    if uses_head or not refs:
        return branch == "develop"
    return saw_develop



def helper_parts(argv, script_name):
    if not argv:
        return None
    script_index = None
    base = os.path.basename(argv[0])
    if base == script_name:
        script_index = 0
    elif base in ("python", "python3"):
        for index, token in enumerate(argv[1:], start=1):
            if os.path.basename(token) == script_name:
                script_index = index
                break
    if script_index is None:
        return None
    rest = argv[script_index + 1 :]
    opts = []
    command = []
    if "--" in rest:
        separator = rest.index("--")
        opts = rest[:separator]
        command = rest[separator + 1 :]
    else:
        index = 0
        while index < len(rest):
            token = rest[index]
            if token in ("--repo", "--openbao-path", "--api-url") and index + 1 < len(rest):
                opts.extend([token, rest[index + 1]])
                index += 2
                continue
            if token.startswith(("--repo=", "--openbao-path=", "--api-url=")):
                opts.append(token)
                index += 1
                continue
            command = rest[index:]
            break
    repo = None
    index = 0
    while index < len(opts):
        token = opts[index]
        if token == "--repo" and index + 1 < len(opts):
            repo = opts[index + 1]
            index += 2
            continue
        if token.startswith("--repo="):
            repo = token.split("=", 1)[1]
        index += 1
    if not repo or "/" not in repo or not command:
        return None
    return repo.split("/", 1)[1], command


def agent_helper_parts(argv):
    return helper_parts(argv, AGENT_HELPER_SCRIPT)


def helper_inner_argv(argv):
    parts = agent_helper_parts(argv)
    return parts[1] if parts else None


def respond(permission, reason):
    if permission in ("ask", "deny"):
        payload = {
            "permission": permission,
            "user_message": reason,
            "agent_message": reason,
        }
    else:
        payload = {"permission": "allow"}
    sys.stdout.write(json.dumps(payload))
    sys.stdout.write("\n")


def main():
    raw = sys.stdin.read()
    command = ""
    cwd = None
    try:
        payload = json.loads(raw) if raw.strip() else {}
    except json.JSONDecodeError:
        respond("allow", None)
        return 0
    if isinstance(payload, dict):
        value = payload.get("command")
        if isinstance(value, str):
            command = value
        cwd_value = payload.get("cwd")
        if isinstance(cwd_value, str) and cwd_value != "":
            cwd = cwd_value
    branch = None
    if command and needs_current_branch(command):
        branch = read_branch(cwd)
    permission, reason = decide(command, branch, cwd)
    respond(permission, reason)
    return 0


if __name__ == "__main__":
    sys.exit(main())
