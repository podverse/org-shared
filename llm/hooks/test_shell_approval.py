#!/usr/bin/env python3
"""Command table for shell_approval. Everyday commands allow. Risky commands ask."""

from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import shell_approval  # noqa: E402

FEATURE = "fix/player-pause"

# command, branch, cursor permission, opencode permission
CASES = [
    ("git status", FEATURE, "allow", "allow"),
    ("git status --short", FEATURE, "allow", "allow"),
    ("git diff", FEATURE, "allow", "allow"),
    ("git log -1", FEATURE, "allow", "allow"),
    ("npm test", FEATURE, "allow", "allow"),
    ("npm run test", FEATURE, "allow", "allow"),
    ("git push origin fix/x", FEATURE, "allow", "allow"),
    ("git push -u origin feature/add-podcast-chapters", FEATURE, "allow", "allow"),
    ("git push origin llm/org-agent-efficiency", FEATURE, "allow", "allow"),
    ("git push origin chore/renovate-config:renovate/configure", FEATURE, "allow", "allow"),
    ("git push origin fix/develop-parser", FEATURE, "allow", "allow"),
    ("git push origin feature/main-nav", FEATURE, "allow", "allow"),
    ("git push origin fix/off-by-one", FEATURE, "allow", "allow"),
    ("git push -u origin fix/queue-medium-switch-flash", FEATURE, "allow", "allow"),
    ("git -C /tmp/repo push origin fix/x", FEATURE, "allow", "allow"),
    ("gh pr view 12", FEATURE, "allow", "allow"),
    ("gh pr create --title x --body y", FEATURE, "allow", "allow"),
    ("gh issue list", FEATURE, "allow", "allow"),
    ("gh issue view 12", FEATURE, "allow", "allow"),
    ("gh issue create --repo podverse/podverse --title x --body y", FEATURE, "allow", "allow"),
    (
        'gh issue create --repo podverse/podverse --title x --body "sync-staging-to-main.sh"',
        FEATURE,
        "allow",
        "allow",
    ),
    ("gh issue comment 12 --body done", FEATURE, "allow", "allow"),
    ("gh issue edit 12 --title x", FEATURE, "allow", "allow"),
    ("gh issue close 12 --comment done", FEATURE, "allow", "allow"),
    ("gh issue reopen 12", FEATURE, "allow", "allow"),
    ('gh issue close 12 --body "sync-staging-to-main.sh"', FEATURE, "allow", "allow"),
    (
        'gh pr create --title x --body "sync-staging-to-main.sh"',
        FEATURE,
        "allow",
        "allow",
    ),
    ("gh issue delete 12", FEATURE, "ask", "ask"),
    ("gh issue delete 12 --yes", FEATURE, "ask", "ask"),
    ("gh -R podverse/podverse issue delete 12", FEATURE, "ask", "ask"),
    ("gh --repo podverse/podverse issue delete 12", FEATURE, "ask", "ask"),
    ("git tag", FEATURE, "allow", "allow"),
    ("git tag -l", FEATURE, "allow", "allow"),
    ("git tag --points-at HEAD", FEATURE, "allow", "allow"),
    ("git tag -d v1.2.3", FEATURE, "allow", "allow"),
    ("git worktree list", FEATURE, "allow", "allow"),
    ("git worktree add ../x feature/y", FEATURE, "allow", "allow"),
    ("git checkout -b feature/x", FEATURE, "allow", "ask"),
    ("git -C /tmp/repo checkout -b feature/x", FEATURE, "allow", "ask"),
    ("git switch develop", FEATURE, "allow", "ask"),
    ("git -C /tmp/repo switch develop", FEATURE, "allow", "ask"),
    ("git stash push -u", FEATURE, "allow", "ask"),
    ("git reset --hard", FEATURE, "allow", "ask"),
    ("git clean -fd", FEATURE, "allow", "ask"),
    ("git restore file.ts", FEATURE, "allow", "ask"),
    ('echo "git push origin main"', FEATURE, "allow", "allow"),
    ('git commit -m "push main"', FEATURE, "allow", "allow"),
    (
        'git commit -m "Fix queue medium switch flashes in mobile and web (#1080)"',
        FEATURE,
        "allow",
        "allow",
    ),
    (
        'git commit -m "Explain push develop and checkout flow"',
        FEATURE,
        "allow",
        "allow",
    ),
    ("git add scripts/publish/sync-develop-to-staging.sh", FEATURE, "allow", "allow"),
    ("git push origin HEAD", FEATURE, "allow", "allow"),
    ("git push", FEATURE, "allow", "allow"),
    ("git push origin", FEATURE, "allow", "allow"),
    ("npm publish --dry-run", FEATURE, "allow", "allow"),
    ("git push --dry-run origin main", FEATURE, "allow", "allow"),
    ("git push origin develop", FEATURE, "ask", "ask"),
    ("git push origin main", FEATURE, "ask", "ask"),
    ("git push origin staging", FEATURE, "ask", "ask"),
    ("git push origin master", FEATURE, "ask", "ask"),
    ("git push origin 'main'", FEATURE, "ask", "ask"),
    ("git push origin HEAD:main", FEATURE, "ask", "ask"),
    ("git push origin feature/x:develop", FEATURE, "ask", "ask"),
    ("git push origin refs/heads/main", FEATURE, "ask", "ask"),
    ("git push origin +develop", FEATURE, "ask", "ask"),
    ("git -C /tmp/repo push origin +main", FEATURE, "ask", "ask"),
    ("git -C /tmp/repo push origin refs/heads/develop", FEATURE, "ask", "ask"),
    ('git -C /tmp/repo push origin "develop"', FEATURE, "ask", "ask"),
    ("git push --force origin fix/x", FEATURE, "ask", "ask"),
    ("git push --force-with-lease origin fix/x", FEATURE, "ask", "ask"),
    ("git push -f origin fix/x", FEATURE, "ask", "ask"),
    ("git push -uf origin fix/x", FEATURE, "ask", "ask"),
    ("git push origin fix/x --force", FEATURE, "ask", "ask"),
    ("git push origin --delete fix/x", FEATURE, "ask", "ask"),
    ("git push origin :fix/x", FEATURE, "ask", "ask"),
    ("git push --tags", FEATURE, "ask", "ask"),
    ("git push origin --follow-tags fix/x", FEATURE, "ask", "ask"),
    ("git push origin refs/tags/v1.2.3", FEATURE, "ask", "ask"),
    ("git push origin tag v1.2.3", FEATURE, "ask", "ask"),
    ("git push origin v1.2.3", FEATURE, "ask", "ask"),
    ("git push --all", FEATURE, "ask", "ask"),
    ("git push --mirror", FEATURE, "ask", "ask"),
    ("gh pr merge 12", FEATURE, "ask", "ask"),
    ("gh pr merge --squash 12", FEATURE, "ask", "ask"),
    ("gh -R podverse/podverse pr merge 12", FEATURE, "ask", "ask"),
    ("gh release create v1.2.3", FEATURE, "ask", "ask"),
    ("npm publish", FEATURE, "ask", "ask"),
    ("npm publish --access public", FEATURE, "ask", "ask"),
    ("pnpm publish", FEATURE, "ask", "ask"),
    ("./scripts/publish/sync-develop-to-staging.sh", FEATURE, "ask", "ask"),
    ("scripts/publish/sync-develop-to-staging.sh", FEATURE, "ask", "ask"),
    ("/tmp/repo/scripts/publish/sync-staging-to-main.sh", FEATURE, "ask", "ask"),
    ("bash ./scripts/publish/sync-staging-to-main.sh", FEATURE, "ask", "ask"),
    ("/bin/bash ./scripts/publish/sync-staging-to-main.sh", FEATURE, "ask", "ask"),
    ("sh ./scripts/publish/sync-develop-to-staging.sh", FEATURE, "ask", "ask"),
    ("env FOO=bar ./scripts/publish/sync-staging-to-main.sh", FEATURE, "ask", "ask"),
    ("git worktree remove ../foo", FEATURE, "ask", "ask"),
    ("git -C /tmp/repo worktree remove ../foo", FEATURE, "ask", "ask"),
    ("npm test && git push origin main", FEATURE, "ask", "ask"),
    ("git push --no-verify origin develop", FEATURE, "ask", "ask"),
    ("git push --no-verify origin fix/x", FEATURE, "ask", "ask"),
    ("git -C /tmp/repo push origin main", FEATURE, "ask", "ask"),
    # OpenCode matches the whole command text, so a leading env assignment stays allow.
    ("env FOO=bar git push origin main", FEATURE, "ask", "allow"),
    # OpenCode cannot see the checkout. The git hook still refuses these.
    ("git push", "develop", "ask", "allow"),
    ("git push origin", "develop", "ask", "allow"),
    ("git push -u origin", "main", "ask", "allow"),
    ("git push origin HEAD", "staging", "ask", "allow"),
    # Quoted script names in another command's arguments are not invocations.
    ('echo "sync-develop-to-staging.sh"', FEATURE, "allow", "allow"),
    ("cat scripts/publish/sync-staging-to-main.sh", FEATURE, "allow", "allow"),
    # Read-only commands may contain quoted prose that matches an ask keyword.
    ('git log --grep="fix checkout flow"', FEATURE, "allow", "allow"),
    ('git log --grep="fix reset handling"', FEATURE, "allow", "allow"),
    ('git log --grep="fix clean up"', FEATURE, "allow", "allow"),
    ('git log --grep="fix stash recovery"', FEATURE, "allow", "allow"),
    ('git log --grep="fix restore point"', FEATURE, "allow", "allow"),
    ('git log --grep="fix switch branch"', FEATURE, "allow", "allow"),
    ('git log --grep="fix worktree remove bug"', FEATURE, "allow", "allow"),
    ('git log --grep="fix push foo main bar"', FEATURE, "allow", "allow"),
    ('git grep " reset "', FEATURE, "allow", "allow"),
    ("git stash list", FEATURE, "allow", "allow"),
    ('gh pr list --search "fix pr merge issue"', FEATURE, "allow", "allow"),
    (
        'gh pr view 12 --json body --jq \'.body | contains(" pr merge ")\'',
        FEATURE,
        "allow",
        "allow",
    ),
    ('gh issue list --search "fix issue delete bug"', FEATURE, "allow", "allow"),
    ('gh release list --search "fix release create bug"', FEATURE, "allow", "allow"),
    (
        'gh api repos/podverse/podverse/issues -f body="fix pr merge issue"',
        FEATURE,
        "allow",
        "allow",
    ),
    # Flag-like text inside a branch name is not a push flag.
    ("git push origin fix/foo--force-bar", FEATURE, "allow", "allow"),
    ("git push origin fix/foo--delete-bar", FEATURE, "allow", "allow"),
    ("git push origin fix/foo--tags-bar", FEATURE, "allow", "allow"),
    ("git push origin fix/foo--no-verify-bar", FEATURE, "allow", "allow"),
]


class CommandTableTest(unittest.TestCase):
    def test_table(self):
        mismatches = []
        for command, branch, cursor, opencode in CASES:
            got_cursor, _reason = shell_approval.decide(command, branch)
            got_opencode = shell_approval.opencode_effect(command)
            if got_cursor != cursor or got_opencode != opencode:
                mismatches.append(
                    "%r branch=%s cursor %s (want %s) opencode %s (want %s)"
                    % (command, branch, got_cursor, cursor, got_opencode, opencode)
                )
        self.assertEqual(mismatches, [])

    def test_sync_script_ask_patterns_are_anchored(self):
        for pattern in shell_approval.SYNC_SCRIPT_ASK_PATTERNS:
            self.assertFalse(pattern.startswith("*"), pattern)

    def test_hook_allows_status_and_asks_for_main(self):
        script = Path(__file__).resolve().parent / "shell_approval.py"
        allowed = run_hook(script, {"command": "git status"})
        self.assertEqual(allowed["permission"], "allow")
        asked = run_hook(script, {"command": "git push origin main"})
        self.assertEqual(asked["permission"], "ask")
        self.assertIn("main", asked["user_message"])

    def test_hook_uses_checkout_for_a_bare_push(self):
        script = Path(__file__).resolve().parent / "shell_approval.py"
        with tempfile.TemporaryDirectory() as repo:
            subprocess.check_call(["git", "init", "-q", "-b", "develop"], cwd=repo)
            make_commit(repo)
            worktree = make_linked_worktree(repo, "feature/x")
            allowed = run_hook(script, {"command": "git push", "cwd": worktree})
            self.assertEqual(allowed["permission"], "allow")
            primary_asked = run_hook(
                script, {"command": "git push origin feature/x", "cwd": repo}
            )
            self.assertEqual(primary_asked["permission"], "ask")
            self.assertIn("primary checkout", primary_asked["user_message"])

    def test_primary_checkout_is_read_only(self):
        script = Path(__file__).resolve().parent / "shell_approval.py"
        with tempfile.TemporaryDirectory() as base:
            repo = Path(base) / "repo"
            repo.mkdir()
            subprocess.check_call(["git", "init", "-q", "-b", "develop"], cwd=repo)
            make_commit(str(repo))
            worktree = make_linked_worktree(str(repo), "feature/x")
            for command in (
                "git checkout feature/x",
                "git switch feature/x",
                "git add file.ts",
                "git commit -m work",
                "git stash push -u",
                "git reset --hard",
                "git merge origin/develop",
                "git rebase origin/develop",
                "git cherry-pick abc123",
                "git clean -fd",
                "git restore file.ts",
                "git pull --ff-only",
                "git branch -m fix/x",
                "git branch feature/x",
                "git submodule update --init --recursive",
                "git push origin feature/x",
            ):
                asked = run_hook(script, {"command": command, "cwd": str(repo)})
                self.assertEqual(asked["permission"], "ask", command)
                self.assertEqual(
                    asked["user_message"], shell_approval.PRIMARY_CHECKOUT_REASON, command
                )
            for command in (
                "git status",
                "git diff",
                "git log -1",
                "git branch --show-current",
                "git worktree list",
                "git worktree add -b feature/y ../repo_feature_y origin/develop",
                "git fetch origin develop",
                "git submodule status",
            ):
                allowed = run_hook(script, {"command": command, "cwd": str(repo)})
                self.assertEqual(allowed["permission"], "allow", command)
            allowed_commit = run_hook(
                script, {"command": "git commit -m work", "cwd": worktree}
            )
            self.assertEqual(allowed_commit["permission"], "allow")
            allowed_dash_c = run_hook(
                script,
                {"command": "git -C %s commit -m work" % worktree, "cwd": str(repo)},
            )
            self.assertEqual(allowed_dash_c["permission"], "allow")

    def test_bad_payload_allows(self):
        script = Path(__file__).resolve().parent / "shell_approval.py"
        result = subprocess.run(
            [sys.executable, str(script)],
            input="not-json",
            text=True,
            capture_output=True,
            check=False,
        )
        self.assertEqual(result.returncode, 0)
        self.assertEqual(json.loads(result.stdout)["permission"], "allow")

    def test_hook_asks_for_deleting_an_issue(self):
        script = Path(__file__).resolve().parent / "shell_approval.py"
        asked = run_hook(script, {"command": "gh issue delete 12"})
        self.assertEqual(asked["permission"], "ask")
        allowed = run_hook(
            script,
            {"command": "gh issue create --title x --body 'sync-staging-to-main.sh'"},
        )
        self.assertEqual(allowed["permission"], "allow")

    def test_opencode_allows_issue_writes_with_quoted_script_names(self):
        for command in (
            'gh issue create --title x --body "sync-staging-to-main.sh"',
            'gh issue comment 12 --body "sync-staging-to-main.sh"',
            'gh issue edit 12 --body "sync-staging-to-main.sh"',
            'gh issue close 12 --comment "sync-staging-to-main.sh"',
            'gh pr create --title x --body "sync-staging-to-main.sh"',
        ):
            self.assertEqual(shell_approval.opencode_effect(command), "allow", command)
        for command in (
            "gh issue delete 12",
            "gh -R podverse/podverse issue delete 12",
        ):
            self.assertEqual(shell_approval.opencode_effect(command), "ask", command)

    def test_opencode_allows_feature_pushes_before_asks(self):
        rules = shell_approval.opencode_config()["permissions"]
        self.assertEqual(
            rules[: len(shell_approval.PUSH_ALLOW_PATTERNS)],
            [
                {"action": "shell", "resource": pattern, "effect": "allow"}
                for pattern in shell_approval.PUSH_ALLOW_PATTERNS
            ],
        )
        self.assertEqual(rules[len(shell_approval.PUSH_ALLOW_PATTERNS)]["effect"], "ask")
        self.assertNotIn("git push *", shell_approval.ALLOW_PATTERNS)
        self.assertNotIn("git * push *", shell_approval.ALLOW_PATTERNS)

    def test_rendered_config_matches_ask_patterns(self):
        config = shell_approval.opencode_config()
        effects = [rule["effect"] for rule in config["permissions"]]
        self.assertEqual(effects.count("ask"), len(shell_approval.ASK_PATTERNS))
        self.assertEqual(effects[-1], "allow")

    def test_checked_in_opencode_json_matches_renderer(self):
        rendered = shell_approval.render_opencode_config()
        root = Path(__file__).resolve().parents[2]
        required = [root / "opencode.json"]
        optional = [
            root.parent / "podverse_llm_org_agent_efficiency" / "opencode.json",
            root.parent / "metaboost_llm_org_agent_efficiency" / "opencode.json",
        ]
        for path in required:
            self.assertEqual(path.read_text(), rendered, str(path))
        for path in optional:
            if path.is_file():
                self.assertEqual(path.read_text(), rendered, str(path))


class AlphaDeployAllowTest(unittest.TestCase):
    def setUp(self):
        self.script = Path(__file__).resolve().parent / "shell_approval.py"
        self.tmpdir = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmpdir.cleanup)
        self.root = Path(self.tmpdir.name)
        self.podverse = make_origin_repo(self.root / "podverse", "podverse", "develop")
        self.metaboost = make_origin_repo(self.root / "metaboost", "metaboost", "develop")
        self.org_shared = make_origin_repo(self.root / "org-shared", "org-shared", "main")
        self.partytime = make_origin_repo(self.root / "partytime", "partytime", "develop")
        self.gitops = make_origin_repo(self.root / "k.podcastdj.com", "k.podcastdj.com", "main")
        self.metaboost_cc = make_origin_repo(
            self.root / "metaboost.cc", "metaboost.cc", "main"
        )
        self.transcript = self.root / "transcript.jsonl"

    def test_skill_allows_product_develop_push_and_staging_sync(self):
        write_transcript(self.transcript, ["/abcpodversemetaboostalphadeploy"])
        worktree = make_linked_worktree(str(self.podverse), "feature/x")
        allowed_push = run_hook(
            self.script,
            {
                "command": "git push --no-verify origin develop",
                "cwd": worktree,
                "transcript_path": str(self.transcript),
            },
        )
        self.assertEqual(allowed_push["permission"], "allow")
        primary_ask = run_hook(
            self.script,
            {
                "command": "git push --no-verify origin develop",
                "cwd": str(self.podverse),
                "transcript_path": str(self.transcript),
            },
        )
        self.assertEqual(primary_ask["permission"], "ask")
        self.assertEqual(
            primary_ask["user_message"], shell_approval.PRIMARY_CHECKOUT_REASON
        )
        allowed_sync = run_hook(
            self.script,
            {
                "command": "./scripts/publish/sync-develop-to-staging.sh",
                "cwd": str(self.podverse),
                "transcript_path": str(self.transcript),
            },
        )
        self.assertEqual(allowed_sync["permission"], "allow")

    def test_skill_allows_merge_in_deploy_repos(self):
        write_transcript(self.transcript, ["abcpodversemetaboostalphadeploy"])
        for repo in (self.podverse, self.metaboost, self.gitops, self.metaboost_cc):
            allowed = run_hook(
                self.script,
                {
                    "command": "gh pr merge --merge 12",
                    "cwd": str(repo),
                    "transcript_path": str(self.transcript),
                },
            )
            self.assertEqual(allowed["permission"], "allow", str(repo))
        for repo in (self.org_shared, self.partytime):
            asked = run_hook(
                self.script,
                {
                    "command": "gh pr merge --merge 12",
                    "cwd": str(repo),
                    "transcript_path": str(self.transcript),
                },
            )
            self.assertEqual(asked["permission"], "ask", str(repo))

    def test_skill_asks_for_org_shared_and_partytime_helper_merges(self):
        write_transcript(self.transcript, ["abcpodversemetaboostalphadeploy"])
        for repo, name in ((self.org_shared, "org-shared"), (self.partytime, "partytime")):
            command = (
                "python3 ../org-shared/llm/scripts/alpha-deploy-github.py "
                "--repo podverse/%s -- gh pr merge --merge 12" % name
            )
            asked = run_hook(
                self.script,
                {
                    "command": command,
                    "cwd": str(repo),
                    "transcript_path": str(self.transcript),
                },
            )
            self.assertEqual(asked["permission"], "ask", name)
            pushed = run_hook(
                self.script,
                {
                    "command": "python3 ../org-shared/llm/scripts/alpha-deploy-github.py "
                    "--repo podverse/%s -- git push origin develop" % name,
                    "cwd": str(repo),
                    "transcript_path": str(self.transcript),
                },
            )
            self.assertEqual(pushed["permission"], "ask", name)

    def test_skill_allows_alpha_helper_commands(self):
        write_transcript(self.transcript, ["abcpodversemetaboostalphadeploy"])
        allowed = run_hook(
            self.script,
            {
                "command": "python3 ../org-shared/llm/scripts/alpha-deploy-github.py --repo podverse/podverse -- gh pr merge --merge 12",
                "cwd": str(self.podverse),
                "transcript_path": str(self.transcript),
            },
        )
        self.assertEqual(allowed["permission"], "allow")
        admin = run_hook(
            self.script,
            {
                "command": "python3 ../org-shared/llm/scripts/alpha-deploy-github.py --repo podverse/podverse -- gh pr merge --admin 12",
                "cwd": str(self.podverse),
                "transcript_path": str(self.transcript),
            },
        )
        self.assertEqual(admin["permission"], "ask")

    def test_skill_keeps_asking_for_production_and_force(self):
        write_transcript(self.transcript, ["/abcpodversemetaboostalphadeploy"])
        still_ask = [
            "git push origin main",
            "git push origin staging",
            "git push --force origin develop",
            "bash ./scripts/publish/sync-staging-to-main.sh",
            "npm publish",
            "gh pr merge --admin 12",
            "git worktree remove ../foo",
            "git push --no-verify origin fix/x",
        ]
        for command in still_ask:
            asked = run_hook(
                self.script,
                {
                    "command": command,
                    "cwd": str(self.podverse),
                    "transcript_path": str(self.transcript),
                },
            )
            self.assertEqual(asked["permission"], "ask", command)

    def test_later_unrelated_message_ends_the_exception(self):
        write_transcript(
            self.transcript,
            ["/abcpodversemetaboostalphadeploy", "make the hook changes"],
        )
        asked = run_hook(
            self.script,
            {
                "command": "git push origin develop",
                "cwd": str(self.podverse),
                "transcript_path": str(self.transcript),
            },
        )
        self.assertEqual(asked["permission"], "ask")

    def test_next_keeps_the_exception(self):
        write_transcript(self.transcript, ["/abcpodversemetaboostalphadeploy", "next"])
        worktree = make_linked_worktree(str(self.podverse), "feature/y")
        allowed = run_hook(
            self.script,
            {
                "command": "git push origin develop",
                "cwd": worktree,
                "transcript_path": str(self.transcript),
            },
        )
        self.assertEqual(allowed["permission"], "allow")

    def test_question_about_the_skill_still_asks(self):
        write_transcript(
            self.transcript,
            ["Can abcpodversemetaboostalphadeploy skip the hook?"],
        )
        asked = run_hook(
            self.script,
            {
                "command": "git push origin develop",
                "cwd": str(self.podverse),
                "transcript_path": str(self.transcript),
            },
        )
        self.assertEqual(asked["permission"], "ask")

    def test_missing_transcript_still_asks(self):
        asked = run_hook(
            self.script,
            {"command": "git push origin develop", "cwd": str(self.podverse)},
        )
        self.assertEqual(asked["permission"], "ask")

    def test_org_shared_and_partytime_develop_push_still_asks(self):
        write_transcript(self.transcript, ["/abcpodversemetaboostalphadeploy"])
        for repo in (self.org_shared, self.partytime):
            asked = run_hook(
                self.script,
                {
                    "command": "git push origin develop",
                    "cwd": str(repo),
                    "transcript_path": str(self.transcript),
                },
            )
            self.assertEqual(asked["permission"], "ask", str(repo))


class GenericAgentHelperTest(unittest.TestCase):
    HELPER = "python3 llm/scripts/github-app-command.py --repo podverse/podverse -- "

    def setUp(self):
        self.script = Path(__file__).resolve().parent / "shell_approval.py"
        self.tmpdir = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmpdir.cleanup)
        self.root = Path(self.tmpdir.name)
        self.podverse = make_origin_repo(self.root / "podverse", "podverse", "develop")
        self.worktree = make_linked_worktree(str(self.podverse), "feature/x")
        self.transcript = self.root / "transcript.jsonl"

    def hook_permission(self, command, cwd=None, transcript=None):
        payload = {"command": command, "cwd": str(cwd or self.worktree)}
        if transcript is not None:
            payload["transcript_path"] = str(transcript)
        return run_hook(self.script, payload)["permission"]

    def test_generic_helper_ordinary_operations_allow(self):
        allowed = [
            self.HELPER + "git push origin fix/x",
            "python3 llm/scripts/github-app-command.py --repo=podverse/podverse "
            "--openbao-path secret/infra/github/agents/op --api-url https://api.github.com -- "
            "git push origin feature/add-chapters",
            "python3 llm/scripts/github-app-command.py --repo podverse/podverse "
            "gh pr create --title x --body y",
            self.HELPER + "gh pr view 12",
            self.HELPER + "gh issue comment 12 --body done",
            self.HELPER + "gh api repos/podverse/podverse",
            "./llm/scripts/github-app-command.py --repo podverse/podverse -- gh pr list",
        ]
        for command in allowed:
            self.assertEqual(self.hook_permission(command), "allow", command)
            self.assertEqual(shell_approval.opencode_effect(command), "allow", command)

    def test_generic_helper_risky_operations_ask(self):
        asked = [
            self.HELPER + "git push origin main",
            self.HELPER + "git push origin develop",
            self.HELPER + "git push origin HEAD:main",
            self.HELPER + "git push --force origin fix/x",
            self.HELPER + "git push origin fix/x --force-with-lease",
            self.HELPER + "git push origin --delete fix/x",
            self.HELPER + "git push origin :fix/x",
            self.HELPER + "git push origin --tags",
            self.HELPER + "gh pr merge 12",
            self.HELPER + "gh pr merge --squash 12",
            self.HELPER + "gh pr merge --admin 12",
            self.HELPER + "gh issue delete 12",
            self.HELPER + "gh release create v1.2.3",
            self.HELPER + "npm publish",
            self.HELPER + "git worktree remove ../foo",
            self.HELPER + "bash ./scripts/publish/sync-staging-to-main.sh",
        ]
        for command in asked:
            self.assertEqual(self.hook_permission(command), "ask", command)
            self.assertEqual(shell_approval.opencode_effect(command), "ask", command)
        # Cursor allows reset outside the primary checkout, matching the direct command.
        # OpenCode's pattern rules ask for it inside the generic helper too.
        reset = self.HELPER + "git reset --hard"
        self.assertEqual(self.hook_permission(reset), "allow")
        self.assertEqual(shell_approval.opencode_effect(reset), "ask")

    def test_generic_helper_uses_current_branch_and_primary_checkout(self):
        allowed = self.hook_permission(self.HELPER + "git push")
        self.assertEqual(allowed, "allow")
        primary = self.hook_permission(
            self.HELPER + "git commit -m work", cwd=self.podverse
        )
        self.assertEqual(primary, "ask")
        primary_message = run_hook(
            self.script,
            {
                "command": self.HELPER + "git commit -m work",
                "cwd": str(self.podverse),
            },
        )
        self.assertEqual(
            primary_message["user_message"], shell_approval.PRIMARY_CHECKOUT_REASON
        )

    def test_generic_helper_does_not_inherit_alpha_deploy_exception(self):
        write_transcript(self.transcript, ["abcpodversemetaboostalphadeploy"])
        asked = self.hook_permission(
            self.HELPER + "gh pr merge --merge 12",
            cwd=self.podverse,
            transcript=self.transcript,
        )
        self.assertEqual(asked, "ask")


class FixAndMergeAllowTest(unittest.TestCase):
    def setUp(self):
        self.script = Path(__file__).resolve().parent / "shell_approval.py"
        self.tmpdir = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmpdir.cleanup)
        self.root = Path(self.tmpdir.name)
        self.podverse = make_origin_repo(self.root / "podverse", "podverse", "develop")
        self.org_shared = make_origin_repo(self.root / "org-shared", "org-shared", "main")
        self.legacy = make_origin_repo(self.root / "podverse-api", "podverse-api", "master")
        self.transcript = self.root / "transcript.jsonl"

    def test_skill_allows_merge_without_admin(self):
        write_transcript(
            self.transcript,
            ["abcfixandmerge https://github.com/podverse/podverse/pull/12"],
        )
        for repo in (self.podverse, self.org_shared):
            allowed = run_hook(
                self.script,
                {
                    "command": "gh pr merge --merge 12",
                    "cwd": str(repo),
                    "transcript_path": str(self.transcript),
                },
            )
            self.assertEqual(allowed["permission"], "allow", str(repo))
            admin = run_hook(
                self.script,
                {
                    "command": "gh pr merge --merge --admin 12",
                    "cwd": str(repo),
                    "transcript_path": str(self.transcript),
                },
            )
            self.assertEqual(admin["permission"], "ask", str(repo))

    def test_skill_keeps_asking_for_push_and_legacy_merge(self):
        write_transcript(
            self.transcript,
            ["/abcfixandmerge https://github.com/podverse/podverse/pull/12"],
        )
        asked_push = run_hook(
            self.script,
            {
                "command": "git push origin develop",
                "cwd": str(self.podverse),
                "transcript_path": str(self.transcript),
            },
        )
        self.assertEqual(asked_push["permission"], "ask")
        asked_legacy = run_hook(
            self.script,
            {
                "command": "gh pr merge --merge 12",
                "cwd": str(self.legacy),
                "transcript_path": str(self.transcript),
            },
        )
        self.assertEqual(asked_legacy["permission"], "ask")

    def test_question_about_the_skill_still_asks(self):
        write_transcript(
            self.transcript,
            ["Can abcfixandmerge skip the hook?"],
        )
        asked = run_hook(
            self.script,
            {
                "command": "gh pr merge --merge 12",
                "cwd": str(self.podverse),
                "transcript_path": str(self.transcript),
            },
        )
        self.assertEqual(asked["permission"], "ask")


def make_origin_repo(path, repo_name, branch):
    path.mkdir()
    subprocess.check_call(["git", "init", "-q", "-b", branch], cwd=path)
    make_commit(str(path))
    subprocess.check_call(
        ["git", "remote", "add", "origin", "git@github.com:podverse/%s.git" % repo_name],
        cwd=path,
    )
    return path


def make_commit(repo):
    subprocess.check_call(
        [
            "git",
            "-c",
            "user.email=test@example.invalid",
            "-c",
            "user.name=Test",
            "commit",
            "--allow-empty",
            "-q",
            "-m",
            "init",
        ],
        cwd=repo,
    )


def make_linked_worktree(repo, branch):
    worktree = Path(repo).parent / ("%s_%s" % (Path(repo).name, branch.replace("/", "_")))
    subprocess.check_call(
        ["git", "worktree", "add", "-q", "-b", branch, str(worktree)],
        cwd=repo,
    )
    return str(worktree)


def write_transcript(path, queries):
    lines = []
    for query in queries:
        text = "<user_query>\n%s\n</user_query>" % query
        lines.append(
            json.dumps(
                {
                    "role": "user",
                    "message": {"content": [{"type": "text", "text": text}]},
                }
            )
        )
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def run_hook(script, payload):
    env = os.environ.copy()
    env.pop("CURSOR_TRANSCRIPT_PATH", None)
    result = subprocess.run(
        [sys.executable, str(script)],
        input=json.dumps(payload),
        text=True,
        capture_output=True,
        check=False,
        env=env,
    )
    if result.returncode != 0:
        raise AssertionError(result.stderr)
    return json.loads(result.stdout)


if __name__ == "__main__":
    unittest.main()
