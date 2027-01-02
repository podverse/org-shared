#!/usr/bin/env python3
"""Tests for preflight orchestration, env overlay edits, and ship helpers."""

from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import cli  # noqa: E402
import env_analysis  # noqa: E402
import github_app  # noqa: E402
import preflight  # noqa: E402
import ship  # noqa: E402
from command import CommandError, Result, Runner  # noqa: E402
from config import PRODUCTS  # noqa: E402

GIT_LOCATION_ENV = (
    "GIT_DIR",
    "GIT_COMMON_DIR",
    "GIT_WORK_TREE",
    "GIT_INDEX_FILE",
    "GIT_OBJECT_DIRECTORY",
    "GIT_ALTERNATE_OBJECT_DIRECTORIES",
    "GIT_PREFIX",
)


def clean_git_env():
    env = os.environ.copy()
    for name in GIT_LOCATION_ENV:
        env.pop(name, None)
    return env


def clean_runner():
    runner = Runner(clean_git_env())
    # default_env() may refresh from direnv and copy inherited worktree pointers back.
    for name in GIT_LOCATION_ENV:
        runner.base_env.pop(name, None)
    return runner


def run_git(cwd, *args, check=True):
    return subprocess.run(
        ["git", *args],
        cwd=cwd,
        check=check,
        env=clean_git_env(),
    )


class FakeRunner:
    def __init__(self):
        self.base_env = {"PATH": "/usr/bin:/bin"}
        self.calls = []

    def run(self, argv, cwd=None, env=None, check=True, input_text=None, timeout=None, shell=False):
        command = [str(part) for part in argv]
        self.calls.append(
            {"argv": command, "env": dict(env) if env is not None else None}
        )
        joined = " ".join(command)
        if command[0] == "bao":
            return Result(0, json.dumps({"data": {"ttl": 3600}}), "")
        if command[0] == "kubectl":
            if "current-context" in command:
                return Result(0, "al\n", "")
            if "clusters[0]" in joined:
                return Result(0, "https://api.example", "")
            if "get namespace" in joined:
                return Result(0, "namespace/ok", "")
            return Result(0, "", "")
        if command[0] == "npm" and "view" in command:
            pkg = command[2]
            versions = {
                "podverse-partytime": "5.2.3",
                "@podverse/org-tokens": "0.1.2",
                "@podverse/org-react-web": "0.1.2",
                "@podverse/org-react-native": "0.1.4",
            }
            return Result(0, versions.get(pkg, "1.0.0") + "\n", "")
        if command[0] == "git":
            return self.git(command, joined)
        return Result(0, "", "")

    def git(self, command, joined):
        repo = command[2] if len(command) > 2 else ""
        if "remote get-url origin" in joined:
            if "k.podcastdj" in repo:
                return Result(0, "git@github.com:podverse/k.podcastdj.com.git\n", "")
            if "metaboost.cc" in repo:
                return Result(0, "git@github.com:podverse/metaboost.cc.git\n", "")
            if "podverse" in repo:
                return Result(0, "git@github.com:podverse/podverse.git\n", "")
            return Result(0, "git@github.com:podverse/metaboost.git\n", "")
        if "status --porcelain" in joined:
            return Result(0, "", "")
        if "rev-parse --verify refs/heads/develop" in joined:
            return Result(0, "abc123\n", "")
        if "rev-parse refs/heads/develop" in joined or "rev-parse origin/develop" in joined:
            return Result(0, "abc123\n", "")
        if "merge-base --is-ancestor" in joined:
            return Result(0, "", "")
        if "fetch origin" in joined:
            return Result(0, "", "")
        if "grep" in joined and "ref=" in joined:
            if "k.podcastdj" in repo or "k.podcastdj" in joined:
                return Result(0, "x: ?ref=5.6.0-staging.40\n", "")
            return Result(0, "x: ?ref=0.1.16-staging.8\n", "")
        if "rev-parse --verify" in joined and "^{commit}" in joined:
            return Result(0, "deadbeef\n", "")
        if "show origin/develop:package.json" in joined:
            if "podverse" in repo and "metaboost" not in repo:
                return Result(0, json.dumps({"version": "5.6.0"}), "")
            return Result(0, json.dumps({"version": "0.1.16"}), "")
        if "show origin/develop:release-notes" in joined:
            return Result(0, "# notes\n", "")
        if "ls-tree -r --name-only origin/develop -- release-notes/scratchpad" in joined:
            return Result(0, "", "")
        if "diff --name-only" in joined:
            if "podverse" in repo and "metaboost" not in repo:
                return Result(0, "apps/api/src/index.ts\n", "")
            return Result(0, "apps/api/src/index.ts\n", "")
        if "diff --name-only" in joined and "-- apps/podverse-alpha" in joined:
            return Result(0, "apps/api/src/index.ts\n", "")
        if "ls-tree -r --name-only origin/develop -- infra/k8s/base/ops/source/database/linear-migrations" in joined:
            return Result(0, "", "")
        if "rev-parse HEAD:org-shared" in joined:
            return Result(0, "aaa\n", "")
        if "show origin/develop:package-lock.json" in joined:
            if "podverse" in repo and "metaboost" not in repo:
                return Result(
                    0,
                    json.dumps({"packages": {"node_modules/podverse-partytime": {"version": "5.2.2"}}}),
                    "",
                )
            return Result(
                0,
                json.dumps({"packages": {"node_modules/@podverse/org-react-web": {"version": "0.1.2"}}}),
                "",
            )
        if "show origin/develop:apps/mobile/package.json" in joined:
            return Result(0, json.dumps({"dependencies": {"podverse-partytime": "^5.2.0"}}), "")
        if "tag --list --sort=-version:refname" in joined:
            return Result(0, "v5.2.3\nv5.2.2\n", "")
        if "tag --list metaboost-signing" in joined:
            return Result(0, "metaboost-signing-v0.2.2\n", "")
        if "log --oneline" in joined and "origin/main" in joined:
            return Result(0, "", "")
        if "ls-tree -r --name-only origin/main -- apps" in joined:
            return Result(0, "", "")
        if "grep -l ENC" in joined:
            return Result(0, "", "")
        return Result(0, "", "")


class FakeApp:
    TOKENS = {
        "podverse/podverse": "ghs_" + "p" * 30,
        "podverse/metaboost": "ghs_" + "m" * 30,
        "podverse/k.podcastdj.com": "ghs_" + "k" * 30,
        "podverse/metaboost.cc": "ghs_" + "b" * 30,
    }

    def token(self, repo):
        return self.TOKENS.get(repo, "ghs_" + "a" * 30)

    def env(self, repo):
        return github_app.command_env(self.token(repo), base_env={"PATH": "/usr/bin:/bin"})


class PreflightTest(unittest.TestCase):
    def test_preflight_reports_package_blocker_and_clear_other(self):
        runner = FakeRunner()
        with mock.patch.object(preflight, "REPOS_ROOT", Path("/tmp/nonexistent-repos")):
            # repo.is_dir checks would fail; patch Product repo_path/gitops_path lookups
            pass
        # Use patched helper functions to test orchestration without a real checkout.
        product_patch = lambda product: True
        with mock.patch.object(Path, "is_dir", return_value=True), mock.patch.object(
            preflight, "_worktree_state", return_value=[]
        ), mock.patch.object(
            preflight, "_check_pin", side_effect=lambda r, p: (
                "5.6.0-staging.40" if p.name == "podverse" else "0.1.16-staging.8",
                [],
            )
        ), mock.patch.object(
            preflight, "_diff_paths", return_value=["apps/api/src/index.ts"]
        ), mock.patch.object(
            preflight, "_release_info", return_value={"notes_needed": False}
        ), mock.patch.object(
            preflight,
            "analyze_env",
            return_value={"status": "none", "clauses": [], "blockers": [], "mechanical_edits": []},
        ), mock.patch.object(
            preflight,
            "_metaboost_signing_warnings",
            return_value=[],
        ), mock.patch.object(
            preflight,
            "_org_shared_blockers",
            return_value=([], []),
        ), mock.patch.object(
            preflight,
            "_migration_state",
            return_value={"status": "none", "app": [], "management": [], "blockers": []},
        ), mock.patch.object(
            preflight,
            "Product",
            PRODUCTS["podverse"].__class__,
        ):
            # Patch external partytime check by making Podverse repo path point at a fake
            # structure? Easier: patch _partytime_blockers per product.
            import preflight as pf

            original = pf._partytime_blockers

            def fake_partytime(runner, product, env=None):
                if product.name == "podverse":
                    return (["Podverse needs a podverse-partytime lock bump"], [])
                return ([], [])

            with mock.patch.object(pf, "_partytime_blockers", side_effect=fake_partytime):
                report = pf.run_preflight(
                    [PRODUCTS["podverse"], PRODUCTS["metaboost"]],
                    runner=runner,
                    app_client=FakeApp(),
                    check_external=True,
                )
        self.assertEqual(report["products"]["podverse"]["status"], "blocked")
        self.assertIn(
            "partytime lock bump",
            " ".join(report["products"]["podverse"]["blockers"]),
        )
        self.assertEqual(report["products"]["metaboost"]["status"], "clear")
        remote_git = [
            call
            for call in runner.calls
            if call["argv"][0] == "git"
            and ("fetch" in call["argv"] or "submodule" in call["argv"])
        ]
        self.assertTrue(remote_git)
        for call in remote_git:
            self.assertIsNotNone(call["env"], call["argv"])
            self.assertTrue(call["env"].get("GH_TOKEN", "").startswith("ghs_"))
            self.assertEqual(call["env"].get("GIT_TERMINAL_PROMPT"), "0")

    def test_format_preflight_mentions_blockers(self):
        report = {
            "products": {
                "podverse": {
                    "display": "Podverse",
                    "status": "blocked",
                    "blockers": ["needs lock bump"],
                    "pin": {"tag": "5.6.0-staging.40"},
                    "changes": {"server_count": 1, "mobile_count": 0},
                    "env": {"status": "none"},
                    "migrations": {"status": "none", "app": [], "management": []},
                }
            }
        }
        text = preflight.format_preflight(report)
        self.assertIn("Podverse: blocked", text)
        self.assertIn("BLOCKER: needs lock bump", text)


class PartytimeGateTest(unittest.TestCase):
    def _blockers(
        self,
        *,
        diff_paths=(),
        lock_version="5.2.3",
        latest="5.2.3",
        on_main=("v5.2.3",),
        tags=("v5.2.3", "v5.2.2"),
    ):
        class Runner:
            base_env = {"PATH": "/usr/bin:/bin"}

            def run(self, argv, **kwargs):
                command = [str(part) for part in argv]
                joined = " ".join(command)
                if command[0] == "npm":
                    return Result(0, latest + "\n", "")
                if "status --porcelain" in joined:
                    return Result(0, "", "")
                if "fetch origin" in joined:
                    return Result(0, "", "")
                if "rev-list --left-right" in joined:
                    return Result(0, "0\t0\n", "")
                if "tag --list --sort=-version:refname" in joined:
                    return Result(0, "\n".join(tags) + "\n", "")
                if "merge-base --is-ancestor" in joined:
                    tag = command[command.index("--is-ancestor") + 1]
                    return Result(0 if tag in on_main else 1, "", "")
                if " show origin/develop:" in joined:
                    path = command[-1].split("origin/develop:", 1)[1]
                    if path in ("package.json", "apps/mobile/package.json"):
                        return Result(
                            0,
                            json.dumps({"dependencies": {"podverse-partytime": "^5.2.0"}}),
                            "",
                        )
                    return Result(
                        0,
                        json.dumps(
                            {
                                "packages": {
                                    "node_modules/podverse-partytime": {
                                        "version": lock_version
                                    }
                                }
                            }
                        ),
                        "",
                    )
                if "diff --name-only" in joined:
                    return Result(
                        0,
                        "\n".join(diff_paths) + ("\n" if diff_paths else ""),
                        "",
                    )
                return Result(0, "", "")

        with mock.patch.object(Path, "is_dir", return_value=True):
            return preflight._partytime_blockers(Runner(), PRODUCTS["podverse"])

    def test_docs_only_develop_changes_do_not_block(self):
        blockers, warnings = self._blockers(diff_paths=("AGENTS.md", "flake.nix"))
        self.assertEqual(blockers, [])
        self.assertEqual(warnings, [])

    def test_release_path_change_on_develop_blocks(self):
        blockers, warnings = self._blockers(diff_paths=("src/feed.ts", "AGENTS.md"))
        self.assertEqual(len(blockers), 1)
        self.assertIn("unreleased stable changes since v5.2.3", blockers[0])
        self.assertIn("src/feed.ts", blockers[0])
        self.assertNotIn("AGENTS.md", blockers[0])

    def test_stable_tag_must_be_on_origin_main(self):
        blockers, warnings = self._blockers(
            diff_paths=("src/feed.ts",),
            tags=("v5.2.4", "v5.2.3"),
            on_main=("v5.2.3",),
        )
        self.assertEqual(len(blockers), 1)
        self.assertIn("since v5.2.3", blockers[0])
        self.assertNotIn("v5.2.4", blockers[0])

    def test_stale_lock_message_says_package_already_published(self):
        blockers, warnings = self._blockers(lock_version="5.2.2", latest="5.2.3")
        self.assertEqual(len(blockers), 1)
        self.assertIn("lock bump (5.2.2 -> 5.2.3", blockers[0])
        self.assertIn("Published npm latest is 5.2.3", blockers[0])


class EnvOverlayEditTest(unittest.TestCase):
    def test_apply_overlay_edits_replaces_existing_key(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            path = root / "api.env"
            path.write_text("A=1\nB=2\n")
            touched = env_analysis.apply_overlay_edits(
                root,
                [{"path": "api.env", "key": "B", "value": "3", "reason": "x"}],
            )
            self.assertEqual(touched, ["api.env"])
            self.assertEqual(path.read_text(), "A=1\nB=3\n")


class ShipHelpersTest(unittest.TestCase):
    def test_pr_number_from_url(self):
        self.assertEqual(
            ship.Deployer._pr_number_from_url(
                "https://github.com/podverse/podverse/pull/123"
            ),
            "123",
        )
        with self.assertRaises(ship.ShipStop):
            ship.Deployer._pr_number_from_url("https://example.com/no-pr")

    def test_replace_pin_updates_all_files(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            run_git(root, "init", "-q")
            run_git(root, "config", "user.email", "t@example.com")
            run_git(root, "config", "user.name", "T")
            app = root / "apps" / "podverse-alpha"
            app.mkdir(parents=True)
            (app / "a.yaml").write_text("ref=old-tag\nother=OLD\n")
            (app / "b.env").write_text("API_RELEASE=old-tag\n")
            run_git(root, "add", ".")
            run_git(root, "commit", "-qm", "init")

            deployer = ship.Deployer(clean_runner(), None, None)
            touched = deployer._replace_pin(
                root, PRODUCTS["podverse"], "old-tag", "new-tag"
            )
            self.assertEqual(sorted(touched), ["apps/podverse-alpha/a.yaml", "apps/podverse-alpha/b.env"])
            self.assertEqual((app / "a.yaml").read_text(), "ref=new-tag\nother=OLD\n")
            self.assertEqual((app / "b.env").read_text(), "API_RELEASE=new-tag\n")

    def test_version_at(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "package.json").write_text(json.dumps({"version": "5.6.0"}))
            deployer = ship.Deployer(None, None, None)
            self.assertEqual(deployer._version_at(PRODUCTS["podverse"], root), "5.6.0")

    def test_prepare_notes_formats_next_step_with_product_and_path(self):
        product = PRODUCTS["metaboost"]
        app = FakeApp()
        deployer = ship.Deployer(FakeRunner(), app, None)
        with tempfile.TemporaryDirectory() as tmp:
            worktrees_root = Path(tmp) / "worktrees"
            with mock.patch.object(
                preflight, "_release_info", return_value={"notes_needed": True}
            ), mock.patch.object(
                ship, "WORKTREES_ROOT", worktrees_root
            ), mock.patch.object(deployer, "add_worktree") as add_worktree:
                result = deployer.prepare_notes(product)
        path = result["worktree"]
        add_worktree.assert_called_once_with(
            product.repo_path,
            Path(path),
            "origin/develop",
            env=app.env(product.repo),
        )
        self.assertTrue(Path(path).is_relative_to(worktrees_root))
        self.assertIn("Write release notes for metaboost", result["next"])
        self.assertIn("--notes-worktree metaboost=%s" % path, result["next"])
        self.assertIn("docs/ALPHA-DEPLOY.md", result["next"])
        self.assertNotIn("%s", result["next"])

    def test_cli_prepare_notes_cleans_up_worktree_on_failure(self):
        deployer = mock.Mock()
        deployer.prepare_notes.side_effect = RuntimeError("boom")
        with mock.patch.object(cli, "Runner", return_value=mock.Mock()), mock.patch.object(
            cli, "AppClient", return_value=mock.Mock()
        ), mock.patch.object(cli, "RunLog", return_value=mock.Mock()), mock.patch.object(
            cli, "Deployer", return_value=deployer
        ):
            with self.assertRaisesRegex(RuntimeError, "boom"):
                cli.main(["prepare-notes", "--product", "metaboost"])
        deployer.prepare_notes.assert_called_once_with(PRODUCTS["metaboost"])
        deployer.cleanup.assert_called_once_with()

    def test_cli_prepare_notes_keeps_worktree_on_success(self):
        deployer = mock.Mock()
        deployer.prepare_notes.return_value = {"product": "metaboost", "worktree": "/tmp/w"}
        log = mock.Mock()
        log.path = Path("/tmp/prepare-notes.md")
        with mock.patch.object(cli, "Runner", return_value=mock.Mock()), mock.patch.object(
            cli, "AppClient", return_value=mock.Mock()
        ), mock.patch.object(cli, "RunLog", return_value=log), mock.patch.object(
            cli, "Deployer", return_value=deployer
        ), mock.patch("builtins.print"):
            self.assertEqual(cli.main(["prepare-notes", "--product", "metaboost"]), 0)
        deployer.prepare_notes.assert_called_once_with(PRODUCTS["metaboost"])
        deployer.cleanup.assert_not_called()

    def test_pod_waiting_blocker_detects_image_pull_failure(self):
        class PodRunner(FakeRunner):
            def run(self, argv, cwd=None, env=None, check=True, input_text=None, timeout=None, shell=False):
                if "get pods" in " ".join(str(part) for part in argv):
                    return Result(
                        0,
                        json.dumps(
                            {
                                "items": [
                                    {
                                        "metadata": {"name": "api-new"},
                                        "status": {
                                            "containerStatuses": [
                                                {
                                                    "name": "api",
                                                    "image": "ghcr.io/example/api:tag",
                                                    "state": {
                                                        "waiting": {
                                                            "reason": "ImagePullBackOff",
                                                            "message": "403 Forbidden",
                                                        }
                                                    },
                                                }
                                            ]
                                        },
                                    }
                                ]
                            }
                        ),
                        "",
                    )
                return super().run(
                    argv, cwd=cwd, env=env, check=check, input_text=input_text, timeout=timeout, shell=shell
                )

        deployer = ship.Deployer(PodRunner(), None, None)
        blocker = deployer._pod_waiting_blocker(PRODUCTS["metaboost"])
        self.assertIn("api-new", blocker)
        self.assertIn("ImagePullBackOff", blocker)
        self.assertIn("imagePullSecret", blocker)

    def test_wait_argocd_fails_fast_on_pod_waiting_failure(self):
        class PodRunner(FakeRunner):
            def run(self, argv, cwd=None, env=None, check=True, input_text=None, timeout=None, shell=False):
                joined = " ".join(str(part) for part in argv)
                if "get pods" in joined:
                    return Result(
                        0,
                        json.dumps(
                            {
                                "items": [
                                    {
                                        "metadata": {"name": "api-new"},
                                        "status": {
                                            "containerStatuses": [
                                                {
                                                    "name": "api",
                                                    "image": "ghcr.io/example/api:tag",
                                                    "state": {
                                                        "waiting": {
                                                            "reason": "ImagePullBackOff",
                                                            "message": "403 Forbidden",
                                                        }
                                                    },
                                                }
                                            ]
                                        },
                                    }
                                ]
                            }
                        ),
                        "",
                    )
                return super().run(
                    argv, cwd=cwd, env=env, check=check, input_text=input_text, timeout=timeout, shell=shell
                )

        deployer = ship.Deployer(PodRunner(), None, mock.Mock(), poll_interval=0.01)
        with self.assertRaises(ship.ShipStop) as raised:
            deployer._wait_argocd(
                PRODUCTS["metaboost"], ["metaboost-alpha-api"], ".status.health.status", "Healthy"
            )
        self.assertIn("ImagePullBackOff", str(raised.exception))
        self.assertIn("403 Forbidden", str(raised.exception))

    def test_pin_gitops_uses_unique_branch(self):
        log = mock.Mock()
        deployer = ship.Deployer(Runner(), None, log, dry_run=True)
        product = PRODUCTS["metaboost"]
        deployer._pin_gitops(product, "0.1.16-staging.8", "0.1.16-staging.9", {})
        payload = log.append.call_args.args[1]
        self.assertNotEqual(payload["branch"], product.pin_branch)
        self.assertTrue(payload["branch"].startswith(product.pin_branch + "-"))
        self.assertIn("0.1.16-staging.9", payload["branch"])

    def test_cleanup_removes_temp_branches(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            run_git(root, "init", "-q")
            run_git(root, "config", "user.email", "t@example.com")
            run_git(root, "config", "user.name", "T")
            (root / "a.txt").write_text("a\n")
            run_git(root, "add", ".")
            run_git(root, "commit", "-qm", "init")
            run_git(root, "branch", "chore/pin-test")

            deployer = ship.Deployer(clean_runner(), None, None)
            deployer.temp_branches.append((root, "chore/pin-test"))
            deployer.cleanup()
            exists = run_git(
                root, "show-ref", "--verify", "--quiet", "refs/heads/chore/pin-test", check=False
            )
            self.assertNotEqual(exists.returncode, 0)
            self.assertEqual(deployer.temp_branches, [])



class SandboxRunner:
    """Runs host git for real while faking the org-sandbox lifecycle."""

    def __init__(
        self,
        worktree: Path,
        sessions=None,
        exec_results=None,
        exec_handlers=None,
        up_result=None,
        deps_result=None,
        down_result=None,
    ):
        self.worktree = Path(worktree)
        self.sessions = sessions or []
        self.exec_results = exec_results or {}
        self.exec_handlers = exec_handlers or {}
        self.up_result = up_result
        self.deps_result = deps_result
        self.down_result = down_result
        self.commands = []
        self.base_env = {"PATH": "/usr/bin:/bin"}

    def run(self, argv, cwd=None, env=None, check=True, input_text=None, timeout=None, shell=False):
        command = [str(part) for part in argv]
        self.commands.append(command)
        if command[0] == "git":
            completed = subprocess.run(
                command,
                cwd=cwd,
                env=clean_git_env(),
                text=True,
                capture_output=True,
                check=False,
            )
            result = Result(completed.returncode, completed.stdout, completed.stderr)
            if check and result.returncode != 0:
                raise CommandError(command, result.returncode, result.stdout, result.stderr)
            return result
        if Path(command[0]).name == "org-sandbox":
            op = command[1]
            if op == "status":
                return Result(0, json.dumps({"sessions": self.sessions}), "")
            if op == "up":
                return self._result(self.up_result, command, check)
            if op == "deps":
                return self._result(self.deps_result, command, check)
            if op == "down":
                return self._result(self.down_result, command, check)
            if op == "exec":
                inner = tuple(command[command.index("--") + 1 :])
                if inner in self.exec_handlers:
                    result = self.exec_handlers[inner]()
                else:
                    result = self.exec_results.get(inner, Result(0, "", ""))
                return self._result(result, command, check)
        raise AssertionError("unexpected command: %r" % (command,))

    def _result(self, configured, command, check):
        result = configured or Result(0, "", "")
        if check and result.returncode != 0:
            raise CommandError(command, result.returncode, result.stdout, result.stderr)
        return result

    def org_sandbox_ops(self):
        return [
            command[1]
            for command in self.commands
            if Path(command[0]).name == "org-sandbox"
        ]

    def exec_commands(self):
        return [
            tuple(command[command.index("--") + 1 :])
            for command in self.commands
            if Path(command[0]).name == "org-sandbox" and command[1] == "exec"
        ]

    def assert_no_host_workspace_commands(self, testcase):
        for command in self.commands:
            if command[0] in ("npm", "node"):
                testcase.fail("host workspace command leaked: %r" % (command,))
            if command[0] == "bash" and "scripts/lib/check-audit-gate.sh" in " ".join(command):
                testcase.fail("host audit gate leaked: %r" % (command,))


class AlphaDeploySandboxLintTest(unittest.TestCase):
    def _repo(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        run_git(root, "init", "-q")
        run_git(root, "config", "user.email", "t@example.com")
        run_git(root, "config", "user.name", "T")
        (root / "package.json").write_text(json.dumps({"name": "sample", "version": "1.0.0"}))
        (root / "package-lock.json").write_text(json.dumps({"lockfileVersion": 3}))
        (root / "src").mkdir()
        (root / "src" / "index.js").write_text("const value = 1\n")
        run_git(root, "add", ".")
        run_git(root, "commit", "-qm", "init")
        return root

    def test_readonly_validation_runs_build_packages_then_lint_then_audit_in_sandbox(self):
        root = self._repo()
        log = mock.Mock()
        runner = SandboxRunner(root)
        deployer = ship.Deployer(runner, None, log)
        deployer.push_develop = mock.Mock()
        product = PRODUCTS["metaboost"]

        deployer._lint_and_audit(product, root)

        self.assertEqual(
            runner.org_sandbox_ops(),
            ["status", "up", "deps", "exec", "exec", "exec", "down"],
        )
        self.assertEqual(
            runner.exec_commands(),
            [
                ("npm", "run", "build:packages"),
                ("npm", "run", "lint"),
                ("bash", "scripts/lib/check-audit-gate.sh", "", "preflight alpha deploy"),
            ],
        )
        runner.assert_no_host_workspace_commands(self)
        self.assertTrue(all(Path(c[0]).name == "org-sandbox" for c in runner.commands))
        up = next(c for c in runner.commands if c[1:2] == ["up"])
        self.assertEqual(up[0], str(ship.ORG_SHARED_ROOT / "sandbox/bin/org-sandbox"))
        self.assertIn("--repo", up)
        self.assertIn(product.name, up)
        self.assertIn(str(root), up)
        self.assertIn("workspace validation", " ".join(up))
        down = next(c for c in runner.commands if c[1:2] == ["down"])
        self.assertEqual(down[-2:], ["--worktree", str(root)])
        deployer.push_develop.assert_not_called()
        self.assertEqual(
            subprocess.run(
                ["git", "-C", str(root), "show", "HEAD:src/index.js"],
                env=clean_git_env(),
                text=True,
                capture_output=True,
                check=True,
            ).stdout,
            "const value = 1\n",
        )
        self.assertEqual(
            subprocess.run(
                ["git", "-C", str(root), "status", "--porcelain"],
                env=clean_git_env(),
                text=True,
                capture_output=True,
                check=True,
            ).stdout,
            "",
        )

    def test_build_failure_is_logged_ship_stop_and_starts_teardown(self):
        root = self._repo()
        log = mock.Mock()
        runner = SandboxRunner(
            root,
            exec_results={
                ("npm", "run", "build:packages"): Result(
                    1, "build stdout", "build stderr"
                )
            },
        )
        deployer = ship.Deployer(runner, None, log)
        deployer.push_develop = mock.Mock()

        with self.assertRaises(ship.ShipStop) as raised:
            deployer._lint_and_audit(PRODUCTS["metaboost"], root)

        self.assertIsInstance(raised.exception, ship.ShipStop)
        self.assertIn("npm run build:packages failed in org-sandbox", str(raised.exception))
        self.assertIn("build stderr", str(raised.exception))
        failure_labels = [call.args[0] for call in log.append.call_args_list]
        self.assertIn("Package build failed", failure_labels)
        payload = next(
            call.args[1]
            for call in log.append.call_args_list
            if call.args[0] == "Package build failed"
        )
        self.assertEqual(payload["argv"], ["npm", "run", "build:packages"])
        self.assertEqual(payload["returncode"], 1)
        self.assertEqual(payload["stdout_tail"], "build stdout")
        self.assertEqual(payload["stderr_tail"], "build stderr")
        self.assertEqual(runner.exec_commands(), [("npm", "run", "build:packages")])
        self.assertEqual(runner.org_sandbox_ops()[-1], "down")
        self.assertIn(str(root), runner.commands[-1])
        deployer.push_develop.assert_not_called()
        runner.assert_no_host_workspace_commands(self)

    def test_lint_failure_is_logged_ship_stop_and_starts_teardown(self):
        root = self._repo()
        log = mock.Mock()
        runner = SandboxRunner(
            root,
            exec_results={
                ("npm", "run", "lint"): Result(
                    1, "lint stdout", "lint stderr"
                )
            },
        )
        deployer = ship.Deployer(runner, None, log)
        deployer.push_develop = mock.Mock()

        with self.assertRaises(ship.ShipStop) as raised:
            deployer._lint_and_audit(PRODUCTS["metaboost"], root)

        self.assertIsInstance(raised.exception, ship.ShipStop)
        self.assertIn("npm run lint failed in org-sandbox", str(raised.exception))
        self.assertIn("lint stderr", str(raised.exception))
        failure_labels = [call.args[0] for call in log.append.call_args_list]
        self.assertIn("Lint failed", failure_labels)
        payload = next(
            call.args[1]
            for call in log.append.call_args_list
            if call.args[0] == "Lint failed"
        )
        self.assertEqual(payload["argv"], ["npm", "run", "lint"])
        self.assertEqual(payload["returncode"], 1)
        self.assertEqual(payload["stdout_tail"], "lint stdout")
        self.assertEqual(payload["stderr_tail"], "lint stderr")
        self.assertEqual(
            runner.exec_commands(),
            [
                ("npm", "run", "build:packages"),
                ("npm", "run", "lint"),
            ],
        )
        self.assertEqual(runner.org_sandbox_ops()[-1], "down")
        self.assertIn(str(root), runner.commands[-1])
        deployer.push_develop.assert_not_called()
        runner.assert_no_host_workspace_commands(self)

    def test_lint_command_error_is_converted_to_ship_stop_and_teardown(self):
        root = self._repo()
        log = mock.Mock()

        def raise_command_error():
            raise CommandError(["npm", "run", "lint"], 1, "out", "raised stderr")

        runner = SandboxRunner(
            root,
            exec_handlers={("npm", "run", "lint"): raise_command_error},
        )
        deployer = ship.Deployer(runner, None, log)

        with self.assertRaises(ship.ShipStop) as raised:
            deployer._lint_and_audit(PRODUCTS["metaboost"], root)

        self.assertIn("raised stderr", str(raised.exception))
        self.assertEqual(runner.org_sandbox_ops()[-1], "down")

    def test_sandbox_teardown_runs_when_deps_fails(self):
        root = self._repo()
        log = mock.Mock()
        runner = SandboxRunner(
            root,
            deps_result=Result(1, "", "deps install failed"),
        )
        deployer = ship.Deployer(runner, None, log)

        with self.assertRaises(ship.ShipStop) as raised:
            deployer._lint_and_audit(PRODUCTS["metaboost"], root)

        self.assertIn("deps install failed", str(raised.exception))
        self.assertEqual(runner.org_sandbox_ops()[-1], "down")
        self.assertNotIn("exec", runner.org_sandbox_ops())

    def test_audit_gate_failure_is_read_only_ship_stop_and_teardown(self):
        root = self._repo()
        log = mock.Mock()
        gate_key = (
            "bash",
            "scripts/lib/check-audit-gate.sh",
            "",
            "preflight alpha deploy",
        )
        runner = SandboxRunner(
            root,
            exec_results={gate_key: Result(1, "advisory output", "npm audit failed")},
        )
        deployer = ship.Deployer(runner, None, log)
        deployer.push_develop = mock.Mock()

        with self.assertRaises(ship.ShipStop) as raised:
            deployer._lint_and_audit(PRODUCTS["metaboost"], root)

        message = str(raised.exception)
        self.assertIn("Audit gate failed in org-sandbox; not syncing.", message)
        self.assertIn("separate review PR/operator step", message)
        self.assertIn("Advisory details are in the log.", message)
        self.assertIn("npm audit failed", message)
        self.assertEqual(
            runner.exec_commands(),
            [
                ("npm", "run", "build:packages"),
                ("npm", "run", "lint"),
                gate_key,
            ],
        )
        self.assertEqual(runner.org_sandbox_ops()[-1], "down")
        self.assertNotIn(
            ("npm", "audit", "fix", "--package-lock-only"),
            runner.exec_commands(),
        )
        self.assertTrue(
            all("alpha-deploy-audit-fix" not in " ".join(c) for c in runner.commands)
        )
        self.assertTrue(all(Path(c[0]).name == "org-sandbox" for c in runner.commands))
        failure_labels = [call.args[0] for call in log.append.call_args_list]
        self.assertIn("Audit gate failed", failure_labels)
        payload = next(
            call.args[1]
            for call in log.append.call_args_list
            if call.args[0] == "Audit gate failed"
        )
        self.assertEqual(payload["returncode"], 1)
        self.assertEqual(payload["stdout_tail"], "advisory output")
        self.assertEqual(payload["stderr_tail"], "npm audit failed")
        deployer.push_develop.assert_not_called()
        runner.assert_no_host_workspace_commands(self)
        self.assertEqual(
            (root / "package-lock.json").read_text(),
            json.dumps({"lockfileVersion": 3}),
        )

    def test_existing_unrelated_sandbox_is_left_alone(self):
        root = self._repo()
        log = mock.Mock()
        runner = SandboxRunner(
            root,
            sessions=[
                {
                    "id": "other-session",
                    "containerName": "org-sandbox-other",
                    "worktreePath": "/tmp/some-other-worktree",
                }
            ],
        )
        deployer = ship.Deployer(runner, None, log)

        deployer._lint_and_audit(PRODUCTS["metaboost"], root)

        down = next(c for c in runner.commands if c[1:2] == ["down"])
        self.assertEqual(down[-2:], ["--worktree", str(root)])
        self.assertNotIn("/tmp/some-other-worktree", " ".join(down))

    def test_existing_sandbox_for_ship_worktree_is_refused_without_down(self):
        root = self._repo()
        log = mock.Mock()
        runner = SandboxRunner(
            root,
            sessions=[
                {
                    "id": "ship-session",
                    "containerName": "org-sandbox-ship",
                    "worktreePath": str(root),
                }
            ],
        )
        deployer = ship.Deployer(runner, None, log)

        with self.assertRaises(ship.ShipStop) as raised:
            deployer._lint_and_audit(PRODUCTS["metaboost"], root)

        self.assertIn("does not clobber it", str(raised.exception))
        self.assertEqual(runner.org_sandbox_ops(), ["status"])

    def test_dry_run_does_not_touch_sandbox_or_workspace(self):
        root = self._repo()
        log = mock.Mock()
        runner = SandboxRunner(root)
        deployer = ship.Deployer(runner, None, log, dry_run=True)

        deployer._lint_and_audit(PRODUCTS["metaboost"], root)

        self.assertEqual(runner.commands, [])
        labels = [call.args[0] for call in log.append.call_args_list]
        self.assertIn(
            "Would run read-only workspace validation (build packages, lint, audit gate) in ephemeral org-sandbox (dry run)",
            labels,
        )
        self.assertFalse((root / "node_modules").exists())


if __name__ == "__main__":
    unittest.main()
