#!/usr/bin/env python3
"""Tests for the alpha-deploy GitHub App helper."""

from __future__ import annotations

import base64
import importlib.util
import json
import unittest
from pathlib import Path

SCRIPT_PATH = Path(__file__).with_name("alpha-deploy-github.py")
SPEC = importlib.util.spec_from_file_location("alpha_deploy_github", SCRIPT_PATH)
helper = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(helper)

TOKEN = "ghs_" + "a" * 30
KEY = "-----BEGIN RSA PRIVATE KEY-----\nfake\n-----END RSA PRIVATE KEY-----"


class AlphaDeployGithubTest(unittest.TestCase):
    def test_load_app_credentials_from_openbao_shape(self):
        payload = json.dumps(
            {"data": {"data": {"app_id": "123", "github_app_pem": KEY}}}
        )
        self.assertEqual(
            helper.load_app_credentials(runner=lambda path: payload),
            ("123", KEY),
        )
        with self.assertRaises(helper.HelperError):
            helper.load_app_credentials(runner=lambda path: "not-json")
        with self.assertRaises(helper.HelperError):
            helper.load_app_credentials(
                runner=lambda path: json.dumps({"data": {"data": {"app_id": "x"}}})
            )

    def test_create_app_jwt_uses_app_id_and_rs256_signature(self):
        jwt = helper.create_app_jwt("123", KEY, now=1000, signer=lambda key, data: b"sig")
        parts = jwt.split(".")
        self.assertEqual(len(parts), 3)
        header = json.loads(base64.urlsafe_b64decode(parts[0] + "=="))
        payload = json.loads(base64.urlsafe_b64decode(parts[1] + "=="))
        self.assertEqual(header, {"alg": "RS256", "typ": "JWT"})
        self.assertEqual(payload, {"iat": 940, "exp": 1540, "iss": "123"})
        self.assertEqual(parts[2], "c2ln")

    def test_token_for_repo_finds_installation_and_mints_token(self):
        calls = []

        def fake_request(method, path, token, **kwargs):
            calls.append((method, path, token, kwargs.get("body")))
            if path == "/repos/podverse/podverse/installation":
                return {"id": 42}
            if path == "/app/installations/42/access_tokens":
                return {"token": TOKEN}
            raise AssertionError(path)

        token = helper.token_for_repo(
            "podverse/podverse",
            ("123", KEY),
            request=fake_request,
            signer=lambda key, data: b"sig",
        )
        self.assertEqual(token, TOKEN)
        self.assertEqual(calls[0][0:2], ("GET", "/repos/podverse/podverse/installation"))
        self.assertEqual(calls[1][0:2], ("POST", "/app/installations/42/access_tokens"))
        self.assertEqual(calls[1][3], {})

    def test_token_for_repo_refuses_invalid_repo_and_token(self):
        with self.assertRaises(helper.HelperError):
            helper.find_installation_id("bad", "jwt", request=lambda *a, **k: {})
        with self.assertRaises(helper.HelperError):
            helper.mint_installation_token(
                "jwt",
                "42",
                request=lambda *a, **k: {"token": "ghp_" + "a" * 30},
            )

    def test_command_env_injects_token_only_in_environment(self):
        env = helper.command_env(TOKEN, base_env={"HOME": "/Users/test"})
        self.assertEqual(env["GH_TOKEN"], TOKEN)
        self.assertEqual(env["GITHUB_TOKEN"], TOKEN)
        self.assertEqual(env["GIT_TERMINAL_PROMPT"], "0")
        self.assertEqual(env["GIT_CONFIG_KEY_0"], "http.extraHeader")
        expected = base64.b64encode(
            ("x-access-token:" + TOKEN).encode("ascii")
        ).decode("ascii")
        self.assertEqual(env["GIT_CONFIG_VALUE_0"], "Authorization: Basic " + expected)
        self.assertEqual(env["HOME"], "/Users/test")

    def test_parse_args_requires_repo_and_command(self):
        args = helper.parse_args(["--repo", "podverse/bots", "--", "gh", "pr", "view", "1"])
        self.assertEqual(args.repo, "podverse/bots")
        self.assertEqual(args.command, ["gh", "pr", "view", "1"])
        with self.assertRaises(SystemExit):
            helper.parse_args(["--repo", "bad", "--", "gh", "pr", "view", "1"])
        with self.assertRaises(SystemExit):
            helper.parse_args(["--repo", "podverse/bots"])


if __name__ == "__main__":
    unittest.main()
