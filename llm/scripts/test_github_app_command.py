#!/usr/bin/env python3
"""Tests for the workstation-agent GitHub App command helper."""

from __future__ import annotations

import base64
import contextlib
import importlib.util
import io
import json
import os
import unittest
from pathlib import Path
from unittest import mock

SCRIPT_PATH = Path(__file__).with_name("github-app-command.py")
SPEC = importlib.util.spec_from_file_location("github_app_command", SCRIPT_PATH)
helper = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(helper)

TOKEN = "ghs_" + "a" * 30
OLD_TOKEN = "ghp_" + "b" * 30
KEY = "-----BEGIN RSA PRIVATE KEY-----\nfake\n-----END RSA PRIVATE KEY-----"
CREDENTIALS = json.dumps(
    {"data": {"data": {"app_id": "123", "github_app_pem": KEY}}}
)


class GithubAppCommandTest(unittest.TestCase):
    def test_load_app_credentials_from_openbao_shape(self):
        seen = []

        def runner(path):
            seen.append(path)
            return CREDENTIALS

        self.assertEqual(
            helper.load_app_credentials(
                "secret/infra/github/agents/test", runner=runner
            ),
            ("123", KEY),
        )
        self.assertEqual(seen, ["secret/infra/github/agents/test"])

    def test_load_app_credentials_accepts_host_only_workflow_push_path(self):
        seen = []

        def runner(path):
            seen.append(path)
            return CREDENTIALS

        self.assertEqual(
            helper.load_app_credentials(
                "secret/infra/github/workflow-push", runner=runner
            ),
            ("123", KEY),
        )
        self.assertEqual(seen, ["secret/infra/github/workflow-push"])

    def test_load_app_credentials_defaults_to_agent_path_env(self):
        seen = []
        with mock.patch.dict(
            os.environ,
            {"AGENT_GITHUB_APP_PATH": "secret/infra/github/agents/alice"},
            clear=True,
        ):
            credentials = helper.load_app_credentials(
                runner=lambda path: seen.append(path) or CREDENTIALS
            )
        self.assertEqual(credentials, ("123", KEY))
        self.assertEqual(seen, ["secret/infra/github/agents/alice"])

    def test_load_app_credentials_rejects_missing_and_invalid_values(self):
        with mock.patch.dict(os.environ, {}, clear=True):
            with self.assertRaises(helper.HelperError):
                helper.load_app_credentials(runner=lambda path: CREDENTIALS)
        with self.assertRaises(helper.HelperError):
            helper.load_app_credentials("not-a-secret-path", runner=lambda path: CREDENTIALS)
        invalid_payloads = [
            "not-json",
            {},
            {"data": []},
            {"data": {"data": []}},
            {"data": {"data": {}}},
            {"data": {"data": {"app_id": "x"}}},
            {"data": {"data": {"app_id": "123"}}},
            {"data": {"data": {"app_id": "123", "github_app_pem": "not a key"}}},
            {"data": {"data": {"app_id": "123", "github_app_pem": 123}}},
        ]
        for raw in invalid_payloads:
            with self.subTest(raw=raw):
                with self.assertRaises(helper.HelperError):
                    helper.load_app_credentials(
                        "secret/infra/github/agents/test",
                        runner=lambda path, raw=raw: raw
                        if isinstance(raw, str)
                        else json.dumps(raw),
                    )

    def test_load_app_credentials_reports_unavailable_openbao(self):
        completed = helper.subprocess.CompletedProcess([], 1, "", "permission denied")
        with mock.patch.object(helper.subprocess, "run", return_value=completed):
            with self.assertRaisesRegex(helper.HelperError, "OpenBao credential"):
                helper.load_app_credentials("secret/infra/github/agents/test")
        with mock.patch.object(
            helper.subprocess, "run", side_effect=FileNotFoundError("bao")
        ):
            with self.assertRaisesRegex(helper.HelperError, "OpenBao credential"):
                helper.load_app_credentials("secret/infra/github/agents/test")

    def test_create_app_jwt_uses_app_id_and_rs256_signature(self):
        jwt = helper.create_app_jwt("123", KEY, now=1000, signer=lambda key, data: b"sig")
        parts = jwt.split(".")
        self.assertEqual(len(parts), 3)
        header = json.loads(base64.urlsafe_b64decode(parts[0] + "=="))
        payload = json.loads(base64.urlsafe_b64decode(parts[1] + "=="))
        self.assertEqual(header, {"alg": "RS256", "typ": "JWT"})
        self.assertEqual(payload, {"iat": 940, "exp": 1540, "iss": "123"})
        self.assertEqual(parts[2], "c2ln")

    def test_token_for_repo_finds_installation_and_mints_token_per_repo(self):
        calls = []
        installations = {
            "podverse/podverse": 42,
            "podverse/metaboost": 77,
        }

        def fake_request(method, path, token, **kwargs):
            calls.append((method, path, token, kwargs.get("body")))
            if path.startswith("/repos/") and path.endswith("/installation"):
                repo = path[len("/repos/") : -len("/installation")]
                return {"id": installations[repo]}
            if path.startswith("/app/installations/") and path.endswith("/access_tokens"):
                installation_id = path.split("/")[3]
                return {"token": TOKEN + installation_id}
            raise AssertionError(path)

        for repo in ("podverse/podverse", "podverse/metaboost"):
            token = helper.token_for_repo(
                repo,
                ("123", KEY),
                request=fake_request,
                signer=lambda key, data: b"sig",
            )
            self.assertEqual(token, TOKEN + str(installations[repo]))

        self.assertEqual(
            [(method, path) for method, path, _token, _body in calls],
            [
                ("GET", "/repos/podverse/podverse/installation"),
                ("POST", "/app/installations/42/access_tokens"),
                ("GET", "/repos/podverse/metaboost/installation"),
                ("POST", "/app/installations/77/access_tokens"),
            ],
        )
        self.assertEqual(calls[1][3], {})
        self.assertEqual(calls[3][3], {})

    def test_token_for_repo_refuses_invalid_repo_installation_and_token(self):
        with self.assertRaises(helper.HelperError):
            helper.find_installation_id("bad", "jwt", request=lambda *a, **k: {})
        with self.assertRaises(helper.HelperError):
            helper.find_installation_id(
                "podverse/podverse",
                "jwt",
                request=lambda *a, **k: {"id": 0},
            )
        with self.assertRaises(helper.HelperError):
            helper.find_installation_id(
                "podverse/podverse",
                "jwt",
                request=lambda *a, **k: {"id": True},
            )
        with self.assertRaises(helper.HelperError):
            helper.mint_installation_token(
                "jwt",
                "42",
                request=lambda *a, **k: {"token": "ghp_" + "a" * 30},
            )
        with self.assertRaises(helper.HelperError):
            helper.mint_installation_token(
                "jwt",
                "42",
                request=lambda *a, **k: {"token": TOKEN + "\n"},
            )

    def test_command_env_injects_token_only_through_gh_token_and_git_header(self):
        env = helper.command_env(
            TOKEN,
            base_env={
                "HOME": "/Users/test",
                "GITHUB_TOKEN": OLD_TOKEN,
                "GH_TOKEN": OLD_TOKEN,
            },
        )
        self.assertEqual(env["GH_TOKEN"], TOKEN)
        self.assertNotIn("GITHUB_TOKEN", env)
        self.assertEqual(env["GH_PROMPT_DISABLED"], "1")
        self.assertEqual(env["GIT_TERMINAL_PROMPT"], "0")
        self.assertEqual(env["GIT_CONFIG_COUNT"], "3")
        self.assertEqual(env["GIT_CONFIG_KEY_0"], "http.extraHeader")
        expected = base64.b64encode(
            ("x-access-token:" + TOKEN).encode("ascii")
        ).decode("ascii")
        self.assertEqual(env["GIT_CONFIG_VALUE_0"], "Authorization: Basic " + expected)
        self.assertEqual(env["GIT_CONFIG_KEY_1"], "url.https://github.com/.insteadOf")
        self.assertEqual(env["GIT_CONFIG_VALUE_1"], "git@github.com:")
        self.assertEqual(env["GIT_CONFIG_KEY_2"], "url.https://github.com/.insteadOf")
        self.assertEqual(env["GIT_CONFIG_VALUE_2"], "ssh://git@github.com/")
        self.assertEqual(env["HOME"], "/Users/test")
        for key, value in env.items():
            if key in ("GH_TOKEN", "GIT_CONFIG_VALUE_0"):
                continue
            self.assertNotIn(TOKEN, key)
            self.assertNotIn(TOKEN, value)
            self.assertNotIn(OLD_TOKEN, value)
        for bad_token in ("ghp_" + "a" * 30, "ghs_", TOKEN + "\n", "", None):
            with self.subTest(token=bad_token):
                with self.assertRaises(helper.HelperError):
                    helper.command_env(bad_token, base_env={})

    def test_main_runs_non_bypass_commands_with_token_in_env_only(self):
        commands = [
            ["gh", "pr", "create", "--title", "x", "--body", "y"],
            ["git", "push", "origin", "feature/x"],
            ["printf", "ok"],
        ]
        for command in commands:
            with self.subTest(command=command):
                stderr = io.StringIO()
                with mock.patch.object(
                    helper, "load_app_credentials", return_value=("123", KEY)
                ), mock.patch.object(
                    helper, "token_for_repo", return_value=TOKEN
                ), mock.patch.object(helper.os, "execvpe") as exec_mock:
                    with contextlib.redirect_stderr(stderr):
                        code = helper.main(
                            [
                                "--repo",
                                "podverse/podverse",
                                "--openbao-path",
                                "secret/infra/github/agents/test",
                                "--",
                                *command,
                            ]
                        )
                self.assertEqual(code, 0)
                exec_mock.assert_called_once()
                file_arg, argv, env = exec_mock.call_args.args
                self.assertEqual(file_arg, command[0])
                self.assertEqual(argv, command)
                self.assertEqual(env["GH_TOKEN"], TOKEN)
                self.assertNotIn("--admin", " ".join(argv))
                self.assertNotIn(TOKEN, " ".join(argv))
                self.assertNotIn(TOKEN, stderr.getvalue())

    def test_main_reports_missing_env_without_running(self):
        stderr = io.StringIO()
        with mock.patch.dict(os.environ, {}, clear=True), mock.patch.object(
            helper.os, "execvpe"
        ) as exec_mock:
            with contextlib.redirect_stderr(stderr):
                code = helper.main(
                    [
                        "--repo",
                        "podverse/podverse",
                        "--",
                        "gh",
                        "pr",
                        "view",
                        "1",
                    ]
                )
        self.assertEqual(code, 2)
        self.assertIn("AGENT_GITHUB_APP_PATH", stderr.getvalue())
        self.assertNotIn(TOKEN, stderr.getvalue())
        exec_mock.assert_not_called()

    def test_main_reports_invalid_credentials_without_running(self):
        stderr = io.StringIO()
        with mock.patch.object(
            helper,
            "load_app_credentials",
            side_effect=helper.HelperError(
                "OpenBao github_app_pem is missing or invalid"
            ),
        ), mock.patch.object(helper.os, "execvpe") as exec_mock:
            with contextlib.redirect_stderr(stderr):
                code = helper.main(
                    [
                        "--repo",
                        "podverse/podverse",
                        "--openbao-path",
                        "secret/infra/github/agents/test",
                        "--",
                        "gh",
                        "pr",
                        "view",
                        "1",
                    ]
                )
        self.assertEqual(code, 2)
        self.assertIn("github_app_pem", stderr.getvalue())
        self.assertNotIn(TOKEN, stderr.getvalue())
        exec_mock.assert_not_called()

    def test_parse_args_uses_agent_path_env_and_requires_repo_and_command(self):
        with mock.patch.dict(
            os.environ,
            {"AGENT_GITHUB_APP_PATH": "secret/infra/github/agents/alice"},
            clear=True,
        ):
            args = helper.parse_args(
                ["--repo", "podverse/bots", "--", "gh", "pr", "view", "1"]
            )
        self.assertEqual(args.repo, "podverse/bots")
        self.assertEqual(args.openbao_path, "secret/infra/github/agents/alice")
        self.assertEqual(args.command, ["gh", "pr", "view", "1"])
        args = helper.parse_args(
            [
                "--repo",
                "podverse/bots",
                "--openbao-path",
                "secret/infra/github/agents/bob",
                "--",
                "git",
                "status",
            ]
        )
        self.assertEqual(args.openbao_path, "secret/infra/github/agents/bob")
        with self.assertRaises(SystemExit):
            helper.parse_args(["--repo", "bad", "--", "gh", "pr", "view", "1"])
        with self.assertRaises(SystemExit):
            helper.parse_args(["--repo", "podverse/bots"])


if __name__ == "__main__":
    unittest.main()
