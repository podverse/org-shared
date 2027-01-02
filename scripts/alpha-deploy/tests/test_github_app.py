#!/usr/bin/env python3
"""Tests for the alpha-deploy GitHub App token module."""

from __future__ import annotations

import base64
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import github_app  # noqa: E402

TOKEN = "ghs_" + "a" * 30
KEY = "-----BEGIN RSA PRIVATE KEY-----\nfake\n-----END RSA PRIVATE KEY-----"


class GithubAppTest(unittest.TestCase):
    def test_load_credentials_from_openbao_shape(self):
        payload = json.dumps({"data": {"data": {"app_id": "123", "github_app_pem": KEY}}})
        self.assertEqual(
            github_app.load_app_credentials(runner=lambda path: payload),
            ("123", KEY),
        )
        with self.assertRaises(github_app.HelperError):
            github_app.load_app_credentials(runner=lambda path: "not-json")
        with self.assertRaises(github_app.HelperError):
            github_app.load_app_credentials(
                runner=lambda path: json.dumps({"data": {"data": {"app_id": "x"}}})
            )

    def test_create_jwt(self):
        jwt = github_app.create_app_jwt(
            "123", KEY, now=1000, signer=lambda key, data: b"sig"
        )
        parts = jwt.split(".")
        self.assertEqual(len(parts), 3)
        header = json.loads(base64.urlsafe_b64decode(parts[0] + "=="))
        payload = json.loads(base64.urlsafe_b64decode(parts[1] + "=="))
        self.assertEqual(header, {"alg": "RS256", "typ": "JWT"})
        self.assertEqual(payload, {"iat": 940, "exp": 1540, "iss": "123"})

    def test_token_for_repo(self):
        calls = []

        def fake_request(method, path, token, **kwargs):
            calls.append((method, path, token, kwargs.get("body")))
            if path == "/repos/podverse/podverse/installation":
                return {"id": 42}
            if path == "/app/installations/42/access_tokens":
                return {"token": TOKEN}
            raise AssertionError(path)

        token = github_app.token_for_repo(
            "podverse/podverse",
            ("123", KEY),
            request=fake_request,
            signer=lambda key, data: b"sig",
        )
        self.assertEqual(token, TOKEN)
        self.assertEqual(calls[0][0:2], ("GET", "/repos/podverse/podverse/installation"))
        self.assertEqual(calls[1][0:2], ("POST", "/app/installations/42/access_tokens"))
        self.assertEqual(calls[1][3], {})

    def test_rejects_invalid_repo_and_token(self):
        with self.assertRaises(github_app.HelperError):
            github_app.find_installation_id("bad", "jwt", request=lambda *a, **k: {})
        with self.assertRaises(github_app.HelperError):
            github_app.mint_installation_token(
                "jwt", "42", request=lambda *a, **k: {"token": "ghp_" + "a" * 30}
            )

    def test_command_env_uses_token_and_git_https_rewrite(self):
        env = github_app.command_env(TOKEN, base_env={"HOME": "/Users/test"})
        self.assertEqual(env["GH_TOKEN"], TOKEN)
        self.assertEqual(env["GITHUB_TOKEN"], TOKEN)
        self.assertEqual(env["GIT_TERMINAL_PROMPT"], "0")
        self.assertEqual(env["GH_PROMPT_DISABLED"], "1")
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
        self.assertNotIn(TOKEN, " ".join(env[k] for k in env if k.startswith("GIT_CONFIG_KEY_")))

    def test_app_client_caches_tokens(self):
        created = []

        def fake_loader():
            created.append(1)
            return ("123", KEY)

        client = github_app.AppClient(
            base_env={}, credentials_loader=fake_loader
        )
        # Patch token_for_repo to avoid network in this test.
        original = github_app.token_for_repo
        try:
            github_app.token_for_repo = lambda repo, creds, **kwargs: TOKEN
            self.assertEqual(client.token("podverse/podverse"), TOKEN)
            self.assertEqual(client.token("podverse/podverse"), TOKEN)
            self.assertEqual(len(created), 1)
            env = client.env("podverse/podverse")
            self.assertEqual(env["GH_TOKEN"], TOKEN)
        finally:
            github_app.token_for_repo = original


if __name__ == "__main__":
    unittest.main()
