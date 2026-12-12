#!/usr/bin/env python3
"""Command table for shell_approval. Everyday commands allow. Risky commands ask."""

from __future__ import annotations

import json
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
    ("gh pr view 12", FEATURE, "allow", "allow"),
    ("gh pr create --title x --body y", FEATURE, "allow", "allow"),
    ("git tag", FEATURE, "allow", "allow"),
    ("git tag -l", FEATURE, "allow", "allow"),
    ("git tag --points-at HEAD", FEATURE, "allow", "allow"),
    ("git tag -d v1.2.3", FEATURE, "allow", "allow"),
    ("git worktree list", FEATURE, "allow", "allow"),
    ("git worktree add ../x feature/y", FEATURE, "allow", "allow"),
    ('echo "git push origin main"', FEATURE, "allow", "allow"),
    ('git commit -m "push main"', FEATURE, "allow", "allow"),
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
    ("bash ./scripts/publish/sync-staging-to-main.sh", FEATURE, "ask", "ask"),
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
    # Pattern match is wider than the parser for a quoted script name.
    ('echo "sync-develop-to-staging.sh"', FEATURE, "allow", "ask"),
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
            asked = run_hook(script, {"command": "git push", "cwd": repo})
            self.assertEqual(asked["permission"], "ask")
            allowed = run_hook(script, {"command": "git push origin fix/x", "cwd": repo})
            self.assertEqual(allowed["permission"], "allow")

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


def run_hook(script, payload):
    result = subprocess.run(
        [sys.executable, str(script)],
        input=json.dumps(payload),
        text=True,
        capture_output=True,
        check=False,
    )
    if result.returncode != 0:
        raise AssertionError(result.stderr)
    return json.loads(result.stdout)


if __name__ == "__main__":
    unittest.main()
