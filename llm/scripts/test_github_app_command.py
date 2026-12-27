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
KEY = "-----BEGIN RSA PRIVATE KEY-----\nfake\n-----END RSA PRIVATE KEY-----"
AGENT_PATH = "secret/infra/github/agents/test-handle"


class GithubAppCommandTest(unittest.TestCase):
    def test_load_app_credentials_from_openbao_shape(self):
        payload = json.dumps(
            {"data": {"data": {"app_id": "123", "github_app_pem": KEY}}}
        )
        seen = []
        self.assertEqual(
            helper.load_app_credentials(
                AGENT_PATH, runner=lambda path: seen.append(path) or payload
            ),
            ("123", KEY),
        )
        self.assertEqual(seen, [AGENT_PATH])

    def test_load_app_credentials_defaults_to_agent_github_app_path(self):
        payload = json.dumps(
            {"data": {"data": {"app_id": "123", "github_app_pem": KEY}}}
        )
        with mock.patch.dict(os.environ, {"AGENT_GITHUB_APP_PATH": AGENT_PATH}):
            seen = []
            credentials = helper.load_app_credentials(
                runner=lambda path: seen.append(path) or payload
            )
        self.assertEqual(credentials, ("123", KEY))
        self.assertEqual(seen, [AGENT_PATH])

    def test_load_app_credentials_rejects_missing_and_invalid_values(self):
        with self.assertRaises(helper.HelperError):
            helper.load_app_credentials("not-a-secret-path", runner=lambda path: "{}")
        with mock.patch.dict(os.environ, {"AGENT_GITHUB_APP_PATH": ""}):
            with self.assertRaises(helper.HelperError):
                helper.load_app_credentials(runner=lambda path: "{}")
        invalid_payloads = [
            "not-json",
            "[]",
            json.dumps({"data": {"data": {}}}),
            json.dumps({"data": {"data": {"app_id": "x", "github_app_pem": KEY}}}),
            json.dumps({"data": {"data": {"app_id": "123"}}}),
            json.dumps(
                {
                    "data": {
                        "data": {"app_id": "123", "github_app_pem": "not-a-key"}
                    }
                }
            ),
            json.dumps(
                {
                    "data": {
                        "data": {"app_id": "123", "github_app_pem": ["not a string"]}
                    }
                }
            ),
        ]
        for payload in invalid_payloads:
            with self.subTest(payload=payload):
                with self.assertRaises(helper.HelperError):
                    helper.load_app_credentials(
                        AGENT_PATH, runner=lambda path, value=payload: value
                    )

    def test_load_app_credentials_reports_missing_or_failed_openbao(self):
        with mock.patch.object(
            helper.subprocess, "run", side_effect=FileNotFoundError("bao")
        ):
            with self.assertRaisesRegex(helper.HelperError, "OpenBao CLI"):
                helper.load_app_credentials(AGENT_PATH)
        completed = helper.subprocess.CompletedProcess(
            ["bao"], 1, stdout="", stderr="not logged in"
        )
        with mock.patch.object(helper.subprocess, "run", return_value=completed):
            with self.assertRaisesRegex(helper.HelperError, "OpenBao credential"):
                helper.load_app_credentials(AGENT_PATH)

    def test_create_app_jwt_uses_app_id_and_rs256_signature(self):
        jwt = helper.create_app_jwt("123", KEY, now=1000, signer=lambda key, data: b"sig")
        parts = jwt.split(".")
        self.assertEqual(len(parts), 3)
        header = json.loads(base64.urlsafe_b64decode(parts[0] + "=="))
        payload = json.loads(base64.urlsafe_b64decode(parts[1] + "=="))
        self.assertEqual(header, {"alg": "RS256", "typ": "JWT"})
        self.assertEqual(payload, {"iat": 940, "exp": 1540, "iss": "123"})
        self.assertEqual(parts[2], "c2ln")
        with self.assertRaises(helper.HelperError):
            helper.create_app_jwt("not-digits", KEY)
        with self.assertRaises(helper.HelperError):
            helper.create_app_jwt("123", "not-a-key")

    def test_token_for_repo_finds_installation_and_mints_token(self):
        calls = []

        def fake_request(method, path, token, **kwargs):
            calls.append((method, path, token, kwargs.get("body"), kwargs.get("api_url")))
            if path == "/repos/podverse/podverse/installation":
                return {"id": 42}
            if path == "/app/installations/42/access_tokens":
                return {"token": TOKEN}
            raise AssertionError(path)

        token = helper.token_for_repo(
            "podverse/podverse",
            ("123", KEY),
            api_url="https://example.test",
            request=fake_request,
            signer=lambda key, data: b"sig",
        )
        self.assertEqual(token, TOKEN)
        self.assertEqual(calls[0][0:2], ("GET", "/repos/podverse/podverse/installation"))
        self.assertEqual(calls[0][4], "https://example.test")
        self.assertEqual(calls[1][0:2], ("POST", "/app/installations/42/access_tokens"))
        self.assertEqual(calls[1][3], {})
        self.assertEqual(calls[1][4], "https://example.test")
        self.assertEqual(calls[0][2], calls[1][2])
        self.assertTrue(calls[0][2].count(".") == 2)

    def test_installation_discovery_is_per_repo_and_rejects_invalid_responses(self):
        seen = []

        def fake_request(method, path, token, **kwargs):
            seen.append(path)
            if path == "/repos/podverse/bots/installation":
                return {"id": 7}
            raise AssertionError(path)

        self.assertEqual(
            helper.find_installation_id("podverse/bots", "jwt", request=fake_request),
            "7",
        )
        self.assertEqual(seen, ["/repos/podverse/bots/installation"])
        with self.assertRaises(helper.HelperError):
            helper.find_installation_id("bad", "jwt", request=lambda *a, **k: {})
        with self.assertRaises(helper.HelperError):
            helper.find_installation_id(
                "podverse/bots", "jwt", request=lambda *a, **k: {}
            )
        with self.assertRaises(helper.HelperError):
            helper.find_installation_id(
                "podverse/bots", "jwt", request=lambda *a, **k: {"id": True}
            )
        with self.assertRaises(helper.HelperError):
            helper.find_installation_id(
                "podverse/bots", "jwt", request=lambda *a, **k: "not-an-object"
            )

    def test_mint_installation_token_rejects_invalid_token_and_id(self):
        with self.assertRaises(helper.HelperError):
            helper.mint_installation_token(
                "jwt",
                "not-digits",
                request=lambda *a, **k: {"token": TOKEN},
            )
        for response in (
            {"token": "ghp_" + "a" * 30},
            {"token": "ghs_short"},
            {"token": None},
            "not-an-object",
        ):
            with self.subTest(response=response):
                with self.assertRaises(helper.HelperError):
                    helper.mint_installation_token(
                        "jwt",
                        "42",
                        request=lambda *a, value=response, **k: value,
                    )

    def test_command_env_injects_token_only_in_environment(self):
        base = {"HOME": "/Users/test"}
        env = helper.command_env(TOKEN, base_env=base)
        self.assertEqual(env["GH_TOKEN"], TOKEN)
        self.assertEqual(env["GITHUB_TOKEN"], TOKEN)
        self.assertEqual(env["GH_PROMPT_DISABLED"], "1")
        self.assertEqual(env["GIT_TERMINAL_PROMPT"], "0")
        self.assertEqual(env["GIT_CONFIG_COUNT"], "1")
        self.assertEqual(env["GIT_CONFIG_KEY_0"], "http.extraHeader")
        expected = base64.b64encode(
            ("x-access-token:" + TOKEN).encode("ascii")
        ).decode("ascii")
        self.assertEqual(env["GIT_CONFIG_VALUE_0"], "Authorization: Basic " + expected)
        self.assertEqual(env["HOME"], "/Users/test")
        self.assertEqual(base, {"HOME": "/Users/test"})
        for bad_token in ("ghp_" + "a" * 30, "ghs_", "", None):
            with self.subTest(token=bad_token):
                with self.assertRaises(helper.HelperError):
                    helper.command_env(bad_token, base_env={})

    def test_parse_args_uses_explicit_or_environment_openbao_path(self):
        args = helper.parse_args(
            [
                "--repo",
                "podverse/bots",
                "--openbao-path",
                AGENT_PATH,
                "--",
                "gh",
                "pr",
                "view",
                "1",
            ]
        )
        self.assertEqual(args.repo, "podverse/bots")
        self.assertEqual(args.openbao_path, AGENT_PATH)
        self.assertEqual(args.command, ["gh", "pr", "view", "1"])
        with mock.patch.dict(os.environ, {"AGENT_GITHUB_APP_PATH": AGENT_PATH}):
            env_args = helper.parse_args(
                ["--repo", "podverse/bots", "--", "git", "push", "origin", "feature/x"]
            )
        self.assertEqual(env_args.openbao_path, AGENT_PATH)
        self.assertEqual(
            env_args.command, ["git", "push", "origin", "feature/x"]
        )

    def test_parse_args_rejects_missing_repo_command_or_credential_path(self):
        for argv, env in (
            (["--repo", "bad", "--openbao-path", AGENT_PATH, "--", "gh", "pr", "view", "1"], {}),
            (["--repo", "podverse/bots", "--openbao-path", AGENT_PATH], {}),
            (
                ["--repo", "podverse/bots", "--openbao-path", "not-secret", "--", "gh", "pr", "view", "1"],
                {},
            ),
            (["--repo", "podverse/bots", "--", "gh", "pr", "view", "1"], {"AGENT_GITHUB_APP_PATH": ""}),
        ):
            with self.subTest(argv=argv, env=env):
                with mock.patch.dict(os.environ, env):
                    with self.assertRaises(SystemExit):
                        with contextlib.redirect_stderr(io.StringIO()):
                            helper.parse_args(argv)

    def test_main_execs_non_bypass_commands_with_token_only_in_environment(self):
        commands = [
            ["gh", "pr", "create", "--fill"],
            ["gh", "issue", "create", "--title", "title", "--body", "body"],
            ["git", "push", "-u", "origin", "feature/workstation-app"],
            ["python3", "scripts/example.py", "arg"],
        ]
        for command in commands:
            with self.subTest(command=command):
                with mock.patch.object(
                    helper,
                    "load_app_credentials",
                    return_value=("123", KEY),
                ) as load:
                    with mock.patch.object(
                        helper, "token_for_repo", return_value=TOKEN
                    ) as token_for_repo:
                        with mock.patch.object(helper.os, "execvpe") as execvpe:
                            code = helper.main(
                                [
                                    "--repo",
                                    "podverse/bots",
                                    "--openbao-path",
                                    AGENT_PATH,
                                    "--",
                                    *command,
                                ]
                            )
                self.assertEqual(code, 0)
                load.assert_called_once_with(AGENT_PATH)
                token_for_repo.assert_called_once()
                self.assertEqual(token_for_repo.call_args.args[0], "podverse/bots")
                execvpe.assert_called_once()
                argv0, argv, env = execvpe.call_args.args
                self.assertEqual(argv0, command[0])
                self.assertEqual(argv, command)
                self.assertEqual(env["GH_TOKEN"], TOKEN)
                self.assertNotIn(TOKEN, " ".join(argv))
                self.assertNotIn("--admin", argv)

    def test_main_uses_agent_github_app_path_and_hides_token_on_error(self):
        with mock.patch.dict(os.environ, {"AGENT_GITHUB_APP_PATH": AGENT_PATH}):
            with mock.patch.object(
                helper, "load_app_credentials", return_value=("123", KEY)
            ) as load:
                with mock.patch.object(
                    helper, "token_for_repo", return_value=TOKEN
                ):
                    with mock.patch.object(helper.os, "execvpe") as execvpe:
                        code = helper.main(
                            ["--repo", "podverse/bots", "--", "gh", "pr", "view", "1"]
                        )
        self.assertEqual(code, 0)
        load.assert_called_once_with(AGENT_PATH)
        execvpe.assert_called_once()
        stderr = io.StringIO()
        with mock.patch.object(
            helper,
            "load_app_credentials",
            side_effect=helper.HelperError("OpenBao app_id is missing or invalid"),
        ):
            with contextlib.redirect_stderr(stderr):
                code = helper.main(
                    [
                        "--repo",
                        "podverse/bots",
                        "--openbao-path",
                        AGENT_PATH,
                        "--",
                        "gh",
                        "pr",
                        "view",
                        "1",
                    ]
                )
        self.assertEqual(code, 2)
        self.assertIn("github-app-command:", stderr.getvalue())
        self.assertNotIn(TOKEN, stderr.getvalue())


if __name__ == "__main__":
    unittest.main()
