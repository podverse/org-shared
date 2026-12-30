#!/usr/bin/env python3
"""Tests for the org-sandbox host GitHub App token wrapper."""

from __future__ import annotations

import contextlib
import importlib.util
import io
import json
import subprocess
import unittest
from pathlib import Path
from unittest import mock

WRAPPER_PATH = Path(__file__).resolve().parent.parent / "bin" / "github-app-token.py"
SPEC = importlib.util.spec_from_file_location("github_app_token", WRAPPER_PATH)
wrapper = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(wrapper)

TOKEN = "ghs_" + "a" * 30
KEY = "-----BEGIN RSA PRIVATE KEY-----\nfake\n-----END RSA PRIVATE KEY-----"


class FakeHelper:
    class HelperError(RuntimeError):
        pass

    DEFAULT_API_URL = "https://api.github.com"

    def __init__(self):
        self.credential_paths = []
        self.runners = []
        self.repos = []
        self.api_urls = []

    def load_app_credentials(self, path=None, runner=None):
        self.credential_paths.append(path)
        self.runners.append(runner)
        if runner is not None:
            runner(path)
        return ("123", KEY)

    def token_for_repo(self, repo, credentials, api_url=None):
        self.repos.append(repo)
        self.api_urls.append(api_url)
        return TOKEN


class GithubAppTokenTest(unittest.TestCase):
    def test_validate_openbao_path_accepts_agent_and_rejects_alpha_deploy(self):
        self.assertEqual(
            wrapper.validate_openbao_path("secret/infra/github/agents/alice"),
            "secret/infra/github/agents/alice",
        )
        for path in (
            "",
            "secret/infra/github/agents/",
            "secret/infra/github/agents/../prod",
            "secret/infra/github/agents/bad/handle",
            "secret/infra/github/alpha-deploy",
            "secret/infra/github/agents/alpha-deploy",
            "secret/dev/sandbox/podverse",
        ):
            with self.subTest(path=path):
                with self.assertRaises(wrapper.TokenHelperError):
                    wrapper.validate_openbao_path(path)

    def test_mint_token_reuses_helper_and_returns_expiring_ghs_token(self):
        helper = FakeHelper()
        result = wrapper.mint_token(
            "podverse/podverse",
            "secret/infra/github/agents/alice",
            helper=helper,
            now=1000,
        )
        self.assertEqual(result, {"token": TOKEN, "expires_at": 4600})
        self.assertEqual(helper.credential_paths, ["secret/infra/github/agents/alice"])
        self.assertEqual(helper.repos, ["podverse/podverse"])
        self.assertEqual(helper.api_urls, ["https://api.github.com"])
        self.assertNotIn(KEY, json.dumps(result))

    def test_mint_token_accepts_modern_token_characters(self):
        helper = FakeHelper()
        modern = "ghs_6abc-DEF.123_xyz"
        helper.token_for_repo = lambda *args, **kwargs: modern
        result = wrapper.mint_token(
            "podverse/podverse",
            "secret/infra/github/agents/alice",
            helper=helper,
            now=1000,
        )
        self.assertEqual(result["token"], modern)

    def test_mint_token_validates_repo_and_rejects_non_ghs_token(self):
        helper = FakeHelper()
        with self.assertRaises(wrapper.TokenHelperError):
            wrapper.mint_token("bad-repo", "secret/infra/github/agents/alice", helper=helper)
        helper.token_for_repo = lambda *args, **kwargs: "ghp_" + "a" * 30
        with self.assertRaises(wrapper.TokenHelperError):
            wrapper.mint_token(
                "podverse/podverse",
                "secret/infra/github/agents/alice",
                helper=helper,
            )

    def test_main_prints_json_without_private_key_and_reports_errors(self):
        stdout = io.StringIO()
        with mock.patch.object(
            wrapper,
            "mint_token",
            return_value={"token": TOKEN, "expires_at": 4600},
        ):
            with contextlib.redirect_stdout(stdout):
                code = wrapper.main(
                    [
                        "--repo",
                        "podverse/podverse",
                        "--openbao-path",
                        "secret/infra/github/agents/alice",
                    ]
                )
        self.assertEqual(code, 0)
        self.assertEqual(json.loads(stdout.getvalue()), {"token": TOKEN, "expires_at": 4600})
        self.assertNotIn(KEY, stdout.getvalue())

        stderr = io.StringIO()
        with mock.patch.object(
            wrapper,
            "mint_token",
            side_effect=wrapper.TokenHelperError("OpenBao credential is unavailable"),
        ):
            with contextlib.redirect_stderr(stderr):
                code = wrapper.main(
                    [
                        "--repo",
                        "podverse/podverse",
                        "--openbao-path",
                        "secret/infra/github/agents/alice",
                    ]
                )
        self.assertEqual(code, 2)
        self.assertIn("OpenBao credential", stderr.getvalue())
        self.assertNotIn(TOKEN, stderr.getvalue())
        self.assertNotIn(KEY, stderr.getvalue())

    def test_parse_args_requires_agent_path(self):
        with mock.patch.dict("os.environ", {}, clear=True):
            with self.assertRaises(wrapper.TokenHelperError):
                wrapper.parse_args(["--repo", "podverse/podverse"])

    def test_read_approle_token_validates_stdin_json_without_echoing_it(self):
        token = "hvs.approle-client-token"
        stream = io.StringIO(json.dumps({"openbao_token": token}))
        self.assertEqual(wrapper.read_approle_token(stream), token)
        for raw in ("", "not-json", json.dumps({}), json.dumps({"openbao_token": ""})):
            with self.subTest(raw=raw):
                with self.assertRaises(wrapper.TokenHelperError) as raised:
                    wrapper.read_approle_token(io.StringIO(raw))
                self.assertEqual(raised.exception.__cause__, None)

    def test_approle_runner_sets_BAO_TOKEN_only_for_bao_kv_get(self):
        token = "hvs.approle-client-token"
        calls = []

        def fake_run(args, **kwargs):
            calls.append((args, kwargs))
            return subprocess.CompletedProcess(args, 0, stdout="{}", stderr="")

        runner = wrapper.make_approle_runner(
            token,
            base_env={
                "PATH": "/usr/bin",
                "BAO_ADDR": "https://openbao.example.test",
                "VAULT_TOKEN": "stale-vault",
                "OPENBAO_TOKEN": "stale-openbao",
            },
            run=fake_run,
        )
        self.assertEqual(
            runner("secret/infra/github/agents/alice"),
            "{}",
        )
        args, kwargs = calls[0]
        self.assertEqual(args, ["bao", "kv", "get", "-format=json", "secret/infra/github/agents/alice"])
        self.assertNotIn(token, " ".join(args))
        self.assertEqual(kwargs["env"]["BAO_TOKEN"], token)
        self.assertEqual(kwargs["env"]["BAO_ADDR"], "https://openbao.example.test")
        self.assertNotIn("VAULT_TOKEN", kwargs["env"])
        self.assertNotIn("OPENBAO_TOKEN", kwargs["env"])

        failing_runner = wrapper.make_approle_runner(
            token,
            base_env={"PATH": "/usr/bin"},
            run=lambda *args, **kwargs: subprocess.CompletedProcess(
                args[0], 1, stdout="", stderr=f"failed with {token}"
            ),
        )
        with self.assertRaises(wrapper.TokenHelperError) as raised:
            failing_runner("secret/infra/github/agents/alice")
        self.assertNotIn(token, str(raised.exception))

    def test_mint_token_uses_approle_runner_when_stdin_token_present(self):
        helper = FakeHelper()
        token = "hvs.approle-client-token"
        calls = []

        def fake_run(args, **kwargs):
            calls.append((args, kwargs))
            return subprocess.CompletedProcess(args, 0, stdout="{}", stderr="")

        result = wrapper.mint_token(
            "podverse/podverse",
            "secret/infra/github/agents/alice",
            helper=helper,
            now=1000,
            openbao_token=token,
            run=fake_run,
        )
        self.assertEqual(result["token"], TOKEN)
        self.assertEqual(len(helper.runners), 1)
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0][1]["env"]["BAO_TOKEN"], token)

    def test_main_reads_approle_token_from_stdin(self):
        token = "hvs.approle-client-token"
        stdout = io.StringIO()
        with mock.patch.object(
            wrapper,
            "mint_token",
            return_value={"token": TOKEN, "expires_at": 4600},
        ) as minted:
            with mock.patch("sys.stdin", io.StringIO(json.dumps({"openbao_token": token}))):
                with contextlib.redirect_stdout(stdout):
                    code = wrapper.main(
                        [
                            "--repo",
                            "podverse/podverse",
                            "--openbao-path",
                            "secret/infra/github/agents/alice",
                            "--approle-token-stdin",
                        ]
                    )
        self.assertEqual(code, 0)
        minted.assert_called_once_with(
            "podverse/podverse",
            "secret/infra/github/agents/alice",
            api_url=None,
            openbao_token=token,
        )
        self.assertNotIn(token, stdout.getvalue())


if __name__ == "__main__":
    unittest.main()
