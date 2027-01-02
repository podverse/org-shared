#!/usr/bin/env python3
"""Regression tests for GitHub App auth on every alpha-deploy remote git operation."""

from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import command  # noqa: E402
import github_app  # noqa: E402
import preflight  # noqa: E402
import ship  # noqa: E402
from command import CommandError, Result  # noqa: E402
from config import PRODUCTS  # noqa: E402

TOKENS = {
    "podverse/podverse": "ghs_" + "p" * 30,
    "podverse/metaboost": "ghs_" + "m" * 30,
    "podverse/k.podcastdj.com": "ghs_" + "k" * 30,
    "podverse/metaboost.cc": "ghs_" + "b" * 30,
}
BASE_ENV = {"PATH": "/usr/bin:/bin"}


def app_env(repo: str):
    return github_app.command_env(TOKENS[repo], base_env=dict(BASE_ENV))


class RecordingApp:
    def __init__(self):
        self.token_calls = []
        self.env_calls = []

    def token(self, repo):
        self.token_calls.append(repo)
        return TOKENS.get(repo, "ghs_" + "a" * 30)

    def env(self, repo):
        self.env_calls.append(repo)
        return app_env(repo) if repo in TOKENS else github_app.command_env(
            self.token(repo), base_env=dict(BASE_ENV)
        )


class RecordingRunner:
    def __init__(self, handler=None):
        self.base_env = {
            "PATH": "/usr/bin:/bin",
            "GIT_TERMINAL_PROMPT": "0",
            "GH_PROMPT_DISABLED": "1",
        }
        self.handler = handler
        self.calls = []

    def run(
        self,
        argv,
        cwd=None,
        env=None,
        check=True,
        input_text=None,
        timeout=None,
        shell=False,
    ):
        parts = [str(part) for part in argv]
        self.calls.append(
            {
                "argv": parts,
                "cwd": str(cwd) if cwd else None,
                "env": dict(env) if env is not None else None,
            }
        )
        result = self.handler(parts, cwd) if self.handler else Result(0, "", "")
        if check and result.returncode != 0:
            raise CommandError(parts, result.returncode, result.stdout, result.stderr)
        return result

    def git_calls(self):
        return [call for call in self.calls if call["argv"][0] == "git"]


def is_remote_git(argv):
    if not argv or argv[0] != "git":
        return False
    args = argv[3:] if len(argv) > 2 and argv[1] == "-C" else argv[1:]
    if not args:
        return False
    if args[0] in ("fetch", "push", "pull", "clone", "ls-remote"):
        return True
    return args[0] == "submodule" and "update" in args


def git_repo(call):
    argv = call["argv"]
    return argv[2] if len(argv) > 2 and argv[1] == "-C" else None


class PromptDisabledEnvTest(unittest.TestCase):
    def test_runner_base_env_disables_git_and_gh_prompts(self):
        with mock.patch.object(command, "_direnv_environment", return_value=None):
            runner = command.Runner(
                base_env={
                    "PATH": "/usr/bin:/bin",
                    "GIT_TERMINAL_PROMPT": "1",
                    "GH_PROMPT_DISABLED": "0",
                }
            )
        self.assertEqual(runner.base_env["GIT_TERMINAL_PROMPT"], "0")
        self.assertEqual(runner.base_env["GH_PROMPT_DISABLED"], "1")
        self.assertEqual(runner.env({"EXTRA": "1"})["GIT_TERMINAL_PROMPT"], "0")
        self.assertEqual(runner.env({"EXTRA": "1"})["GH_PROMPT_DISABLED"], "1")
        self.assertEqual(runner.env(replace=True)["GIT_TERMINAL_PROMPT"], "0")
        self.assertEqual(runner.env(replace=True)["GH_PROMPT_DISABLED"], "1")


class AppAuthNetworkTest(unittest.TestCase):
    def assert_remote_git_authenticated(self, calls, expected_env):
        remote = [call for call in calls if is_remote_git(call["argv"])]
        self.assertTrue(remote, "expected at least one remote git command")
        for call in remote:
            self.assertIsNotNone(call["env"], call["argv"])
            self.assertEqual(call["env"].get("GIT_TERMINAL_PROMPT"), "0", call["argv"])
            self.assertEqual(call["env"].get("GH_PROMPT_DISABLED"), "1", call["argv"])
            token = call["env"].get("GH_TOKEN", "")
            self.assertTrue(token.startswith("ghs_"), call["argv"])
            self.assertIn(
                "Authorization: Basic ",
                call["env"].get("GIT_CONFIG_VALUE_0", ""),
                call["argv"],
            )
            self.assertEqual(call["env"], expected_env, call["argv"])
        return remote

    def test_add_worktree_requires_env_and_authenticates_fetch_and_submodules(self):
        product = PRODUCTS["podverse"]
        app = RecordingApp()
        runner = RecordingRunner()
        deployer = ship.Deployer(runner, app, mock.Mock())
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            env = app.env(product.repo)
            deployer.add_worktree(
                product.repo_path,
                root / "wt",
                "origin/develop",
                env=env,
            )
            self.assertEqual(app.env_calls, [product.repo])
            self.assert_remote_git_authenticated(
                runner.calls, app_env(product.repo)
            )
            fetch = next(
                call
                for call in runner.calls
                if call["argv"][3:] == ["fetch", "origin", "--tags"]
            )
            self.assertEqual(fetch["env"], app_env(product.repo))
            submodule = next(
                call for call in runner.calls if "submodule" in call["argv"]
            )
            self.assertEqual(submodule["env"], app_env(product.repo))
            worktree_add = next(
                call for call in runner.calls if "worktree" in call["argv"]
            )
            self.assertIsNone(worktree_add["env"])

            calls_before = len(runner.calls)
            with self.assertRaises(ship.ShipStop):
                deployer.add_worktree(
                    product.repo_path, root / "wt-no-env", "origin/develop"
                )
            self.assertEqual(len(runner.calls), calls_before)

    def test_add_worktree_missing_token_fails_fast_with_prompts_disabled(self):
        product = PRODUCTS["podverse"]
        app = RecordingApp()

        def handler(argv, cwd):
            if "fetch" in argv:
                return Result(
                    128,
                    "",
                    "fatal: could not read Username for 'https://github.com': "
                    "terminal prompts disabled",
                )
            return Result(0, "", "")

        runner = RecordingRunner(handler)
        log = mock.Mock()
        deployer = ship.Deployer(runner, app, log)
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(ship.ShipStop) as raised:
                deployer.add_worktree(
                    product.repo_path,
                    Path(tmp) / "wt",
                    "origin/develop",
                    env=app.env(product.repo),
                )
        self.assertIn("terminal prompts disabled", str(raised.exception))
        fetch = next(call for call in runner.calls if "fetch" in call["argv"])
        self.assertEqual(fetch["env"]["GIT_TERMINAL_PROMPT"], "0")

    def test_prepare_notes_product_worktree_fetch_uses_product_app_env(self):
        product = PRODUCTS["podverse"]
        app = RecordingApp()
        runner = RecordingRunner()
        deployer = ship.Deployer(runner, app, mock.Mock())
        with tempfile.TemporaryDirectory() as tmp:
            with mock.patch.object(
                ship, "WORKTREES_ROOT", Path(tmp) / "worktrees"
            ), mock.patch.object(
                preflight, "_release_info", return_value={"version": "5.6.0"}
            ):
                result = deployer.prepare_notes(product)
        self.assertIn("worktree", result)
        self.assertEqual(app.env_calls, [product.repo])
        self.assert_remote_git_authenticated(runner.calls, app_env(product.repo))
        fetch = next(
            call
            for call in runner.calls
            if call["argv"][3:] == ["fetch", "origin", "--tags"]
        )
        self.assertEqual(git_repo(fetch), str(product.repo_path))

    def test_gitops_pin_fetch_submodule_push_and_main_fetch_use_gitops_app_env(self):
        product = PRODUCTS["metaboost"]
        app = RecordingApp()

        def handler(argv, cwd):
            joined = " ".join(argv)
            if "show-ref" in argv:
                return Result(1, "", "")
            if argv[0] == "gh":
                if "create" in argv:
                    return Result(
                        0,
                        "https://github.com/podverse/metaboost.cc/pull/99\n",
                        "",
                    )
                return Result(0, "", "")
            if "rev-parse" in argv and "HEAD" in argv:
                return Result(0, "abc123\n", "")
            if "rev-parse" in argv and "origin/main" in argv:
                return Result(0, "def456\n", "")
            if "grep" in argv:
                return Result(1, "", "")
            if "ls-tree" in argv or "show " in joined:
                return Result(0, "", "")
            return Result(0, "", "")

        runner = RecordingRunner(handler)
        deployer = ship.Deployer(runner, app, mock.Mock())
        deployer._replace_pin = mock.Mock(return_value=["apps/metaboost-alpha/x"])
        deployer._wait_and_merge = mock.Mock(return_value="mergesha")
        with tempfile.TemporaryDirectory() as tmp:
            with mock.patch.object(ship, "WORKTREES_ROOT", Path(tmp) / "worktrees"):
                main_sha, pr_url = deployer._pin_gitops(
                    product,
                    "0.1.15-staging.1",
                    "0.1.16-staging.9",
                    {},
                )
        self.assertEqual(main_sha, "def456")
        self.assertEqual(
            pr_url, "https://github.com/podverse/metaboost.cc/pull/99"
        )
        self.assert_remote_git_authenticated(
            runner.calls, app_env(product.gitops_repo)
        )
        setup_fetch = next(
            call
            for call in runner.calls
            if call["argv"][:4]
            == ["git", "-C", str(product.gitops_path), "fetch"]
            and call["argv"][4:] == ["origin", "--tags"]
        )
        self.assertEqual(setup_fetch["env"], app_env(product.gitops_repo))
        main_fetch = next(
            call
            for call in runner.calls
            if call["argv"][:4]
            == ["git", "-C", str(product.gitops_path), "fetch"]
            and call["argv"][4:] == ["origin", "main"]
        )
        self.assertEqual(main_fetch["env"], app_env(product.gitops_repo))
        self.assertTrue(
            all(repo == product.gitops_repo for repo in app.env_calls)
        )

    def test_sync_staging_and_resolve_tag_fetches_use_product_app_env(self):
        product = PRODUCTS["podverse"]
        app = RecordingApp()
        tag_queries = {"count": 0}

        def handler(argv, cwd):
            joined = " ".join(argv)
            if "fetch" in argv:
                return Result(0, "", "")
            if "rev-parse" in argv and "origin/develop" in argv:
                return Result(0, "abc123\n", "")
            if "rev-parse" in argv and "HEAD" in argv:
                return Result(0, "abc123\n", "")
            if "tag" in argv and "--points-at" in argv:
                tag_queries["count"] += 1
                if tag_queries["count"] <= 2:
                    return Result(0, "", "")
                return Result(0, "5.6.0-staging.12\n", "")
            if "rev-parse" in argv and "--verify" in argv:
                return Result(0, "deadbeef\n", "")
            if "ls-tree" in argv or "show " in joined:
                return Result(0, "", "")
            return Result(0, "", "")

        runner = RecordingRunner(handler)
        log = mock.Mock()
        deployer = ship.Deployer(runner, app, log)
        deployer._workflow_run_for_sha = mock.Mock(
            side_effect=[
                None,
                {"status": "completed", "conclusion": "success"},
            ]
        )
        with tempfile.TemporaryDirectory() as tmp:
            worktree = Path(tmp)
            (worktree / "package.json").write_text(
                '{"version": "5.6.0"}\n', encoding="utf-8"
            )
            script = worktree / "scripts/publish/sync-develop-to-staging.sh"
            script.parent.mkdir(parents=True)
            script.write_text("#!/bin/sh\nexit 0\n", encoding="utf-8")
            sha, tag = deployer._sync_staging(product, worktree)
        self.assertEqual((sha, tag), ("abc123", "5.6.0-staging.12"))
        remote = self.assert_remote_git_authenticated(
            runner.calls, app_env(product.repo)
        )
        fetch_calls = [call for call in remote if "fetch" in call["argv"]]
        self.assertGreaterEqual(len(fetch_calls), 4)
        self.assertTrue(
            all(git_repo(call) == str(worktree) for call in fetch_calls)
        )

    def test_push_develop_uses_product_app_env(self):
        product = PRODUCTS["metaboost"]
        app = RecordingApp()
        runner = RecordingRunner()
        deployer = ship.Deployer(runner, app, mock.Mock())
        deployer.push_develop(product, Path("/tmp/product-worktree"))
        self.assert_remote_git_authenticated(runner.calls, app_env(product.repo))
        push = next(call for call in runner.calls if "push" in call["argv"])
        self.assertEqual(push["env"], app_env(product.repo))

    def test_ship_product_worktree_fetch_and_submodule_use_product_app_env(self):
        product = PRODUCTS["podverse"]
        app = RecordingApp()

        def handler(argv, cwd):
            if "rev-parse" in argv and "origin/develop" in argv:
                return Result(0, "abc123\n", "")
            if "rev-parse" in argv and "HEAD" in argv:
                return Result(0, "abc123\n", "")
            return Result(0, "", "")

        runner = RecordingRunner(handler)
        deployer = ship.Deployer(runner, app, mock.Mock())
        deployer._lint_and_audit = mock.Mock()
        deployer._sync_staging = mock.Mock(
            return_value=("abc123", "5.6.0-staging.12")
        )
        deployer._pin_gitops = mock.Mock(
            return_value=("pinsha", "https://github.com/example/pr/1")
        )
        deployer._cluster_phase = mock.Mock(
            return_value={"smoke": {}, "cronjobs": {}}
        )
        entry = {
            "status": "clear",
            "pin": {"tag": "5.6.0-staging.11"},
            "release": {"notes_needed": False},
            "migrations": {},
        }
        with tempfile.TemporaryDirectory() as tmp:
            with mock.patch.object(
                ship, "WORKTREES_ROOT", Path(tmp) / "worktrees"
            ), mock.patch.object(
                ship,
                "analyze_env",
                return_value={
                    "status": "clear",
                    "clauses": [],
                    "blockers": [],
                    "mechanical_edits": [],
                },
            ):
                result = deployer.ship_product(product, entry)
        self.assertEqual(result["status"], "deployed")
        self.assert_remote_git_authenticated(runner.calls, app_env(product.repo))
        submodules = [
            call for call in runner.calls if "submodule" in call["argv"]
        ]
        self.assertTrue(submodules)
        self.assertTrue(
            all(call["env"] == app_env(product.repo) for call in submodules)
        )
        self.assertTrue(
            all(repo == product.repo for repo in app.env_calls)
        )

    def test_ship_product_notes_worktree_fetch_and_submodule_use_product_app_env(self):
        product = PRODUCTS["metaboost"]
        app = RecordingApp()

        def handler(argv, cwd):
            if "rev-parse" in argv and "origin/develop" in argv:
                return Result(0, "abc123\n", "")
            if "rev-parse" in argv and "HEAD" in argv:
                return Result(0, "notescommit\n", "")
            if "merge-base" in argv:
                return Result(0, "", "")
            return Result(0, "", "")

        runner = RecordingRunner(handler)
        deployer = ship.Deployer(runner, app, mock.Mock())
        deployer._validate_notes_worktree = mock.Mock()
        deployer._lint_and_audit = mock.Mock()
        deployer._sync_staging = mock.Mock(
            return_value=("abc123", "0.1.16-staging.9")
        )
        deployer._pin_gitops = mock.Mock(
            return_value=("pinsha", "https://github.com/example/pr/2")
        )
        deployer._cluster_phase = mock.Mock(
            return_value={"smoke": {}, "cronjobs": {}}
        )
        entry = {
            "status": "clear",
            "pin": {"tag": "0.1.15-staging.1"},
            "release": {"notes_needed": False},
            "migrations": {},
        }
        with tempfile.TemporaryDirectory() as tmp:
            worktree = Path(tmp) / "notes"
            worktree.mkdir()
            with mock.patch.object(
                ship,
                "analyze_env",
                return_value={
                    "status": "clear",
                    "clauses": [],
                    "blockers": [],
                    "mechanical_edits": [],
                },
            ):
                deployer.ship_product(product, entry, notes_worktree=worktree)
        self.assert_remote_git_authenticated(runner.calls, app_env(product.repo))
        fetches = [
            call
            for call in runner.calls
            if call["argv"][0] == "git" and "fetch" in call["argv"]
        ]
        self.assertEqual(len(fetches), 2)
        self.assertTrue(
            all(
                call["argv"][3:] == ["fetch", "origin"]
                or call["argv"][3:] == ["fetch", "origin", "--tags"]
                for call in fetches
            )
        )
        submodules = [
            call for call in runner.calls if "submodule" in call["argv"]
        ]
        self.assertEqual(len(submodules), 1)
        self.assertEqual(submodules[0]["env"], app_env(product.repo))

    def test_preflight_network_git_uses_product_app_env(self):
        product = PRODUCTS["podverse"]
        app = RecordingApp()
        env = app.env(product.repo)

        status_calls = {"count": 0}

        def worktree_handler(argv, cwd):
            if argv[2] == str(product.repo_path) and "status" in argv:
                status_calls["count"] += 1
                if status_calls["count"] == 1:
                    return Result(0, " M org-shared\n", "")
                return Result(0, "", "")
            if argv[2] == str(product.repo_path / "org-shared") and "status" in argv:
                return Result(0, "", "")
            if "rev-parse" in argv and "HEAD:org-shared" in argv:
                return Result(0, "recorded\n", "")
            if "rev-parse" in argv and argv[2] == str(product.repo_path / "org-shared"):
                return Result(0, "subhead\n", "")
            if "merge-base" in argv:
                return Result(0, "", "")
            return Result(0, "", "")

        runner = RecordingRunner(worktree_handler)
        blockers = preflight._worktree_state(runner, product, env=env)
        self.assertEqual(blockers, [])
        update = next(call for call in runner.calls if "submodule" in call["argv"])
        self.assertEqual(update["env"], env)
        self.assertEqual(update["env"]["GIT_TERMINAL_PROMPT"], "0")

        def partytime_handler(argv, cwd):
            if argv[0] == "npm":
                return Result(0, "5.2.3\n", "")
            if "rev-list" in argv:
                return Result(0, "0\t0\n", "")
            return Result(0, "", "")

        party_runner = RecordingRunner(partytime_handler)
        with tempfile.TemporaryDirectory() as tmp:
            repos = Path(tmp)
            (repos / "partytime").mkdir()
            with mock.patch.object(preflight, "REPOS_ROOT", repos):
                pt_blockers, pt_warnings = preflight._partytime_blockers(
                    party_runner, product, env=env
                )
        self.assertEqual(pt_blockers, [])
        self.assertEqual(pt_warnings, [])
        fetch = next(
            call for call in party_runner.calls if "fetch" in call["argv"]
        )
        self.assertEqual(fetch["env"], env)
        self.assertEqual(fetch["env"]["GIT_TERMINAL_PROMPT"], "0")


if __name__ == "__main__":
    unittest.main()
