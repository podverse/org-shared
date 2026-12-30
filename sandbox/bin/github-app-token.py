#!/usr/bin/env python3
"""Mint one short-lived per-operator GitHub App installation token on the host.

Reuses heuristics/functions from llm/scripts/github-app-command.py (#176/#177) and
prints JSON {token, expires_at} to stdout for the org-sandbox host launcher. With
--approle-token-stdin, the short-lived OpenBao AppRole token arrives over stdin and
is passed only to the child bao kv get process; the App private key, OpenBao token,
and podverse-alpha-deploy credentials never leave the host.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path

REPO_RE = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")
OPENBAO_AGENT_PATH_RE = re.compile(
    r"^secret/infra/github/agents/[A-Za-z0-9][A-Za-z0-9._-]*$"
)
TOKEN_RE = re.compile(r"^ghs_\S{8,}$")
ALPHA_DEPLOY_RE = re.compile(r"alpha[-_]?deploy", re.IGNORECASE)
TOKEN_LIFETIME_SECONDS = 60 * 60


class TokenHelperError(RuntimeError):
    pass


def load_command_helper():
    repo_root = Path(__file__).resolve().parent.parent.parent
    helper_path = repo_root / "llm" / "scripts" / "github-app-command.py"
    spec = importlib.util.spec_from_file_location("github_app_command", helper_path)
    if spec is None or spec.loader is None:
        raise TokenHelperError("could not load host GitHub App helper")
    helper = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(helper)
    return helper


def validate_openbao_path(path):
    if not isinstance(path, str):
        raise TokenHelperError("GitHub App OpenBao path is required")
    value = path.strip()
    if ALPHA_DEPLOY_RE.search(value):
        raise TokenHelperError(
            "podverse-alpha-deploy credentials are excluded from org-sandbox"
        )
    if not value or ".." in value or not OPENBAO_AGENT_PATH_RE.match(value):
        raise TokenHelperError(
            "GitHub App path must match secret/infra/github/agents/<handle>"
        )
    return value


def validate_repo(repo):
    if not isinstance(repo, str) or not REPO_RE.match(repo):
        raise TokenHelperError("repository must be owner/name")
    return repo


def read_approle_token(stream=None):
    source = sys.stdin if stream is None else stream
    try:
        payload = json.loads(source.read())
    except (TypeError, ValueError):
        raise TokenHelperError("OpenBao AppRole token input is invalid") from None
    token = payload.get("openbao_token") if isinstance(payload, dict) else None
    if (
        not isinstance(token, str)
        or not token
        or any(ch.isspace() for ch in token)
    ):
        raise TokenHelperError("OpenBao AppRole token input is invalid")
    return token


def make_approle_runner(token, base_env=None, run=None):
    if (
        not isinstance(token, str)
        or not token
        or any(ch.isspace() for ch in token)
    ):
        raise TokenHelperError("OpenBao AppRole token input is invalid")
    base_env = os.environ if base_env is None else base_env
    call = subprocess.run if run is None else run

    def runner(path):
        child_env = dict(base_env)
        for key in ("VAULT_TOKEN", "OPENBAO_TOKEN"):
            child_env.pop(key, None)
        child_env["BAO_TOKEN"] = token
        bao_bin = child_env.get("BAO_BIN") or "bao"
        try:
            out = call(
                [bao_bin, "kv", "get", "-format=json", path],
                capture_output=True,
                text=True,
                timeout=30,
                check=False,
                env=child_env,
            )
        except (OSError, subprocess.SubprocessError):
            raise TokenHelperError("could not read OpenBao credentials") from None
        if out.returncode != 0:
            stderr = (out.stderr or "").lower()
            if "no value found" in stderr:
                raise TokenHelperError(
                    f"OpenBao path not found ({path}); run bao kv list secret/infra/github/agents to verify your handle"
                )
            raise TokenHelperError(
                "OpenBao credential is unavailable via AppRole; rotate secret_id or verify Keychain setup"
            )
        return out.stdout

    return runner


def mint_token(
    repo,
    openbao_path,
    api_url=None,
    helper=None,
    now=None,
    openbao_token=None,
    run=None,
):
    repo = validate_repo(repo)
    app_path = validate_openbao_path(openbao_path)
    if helper is None:
        helper = load_command_helper()
    try:
        if openbao_token is not None:
            credentials = helper.load_app_credentials(
                app_path,
                runner=make_approle_runner(openbao_token, run=run),
            )
        else:
            credentials = helper.load_app_credentials(app_path)
        token = helper.token_for_repo(
            repo,
            credentials,
            api_url=api_url or helper.DEFAULT_API_URL,
        )
    except TokenHelperError:
        raise
    except Exception as exc:
        helper_error = getattr(helper, "HelperError", ())
        message = (
            str(exc)
            if helper_error and isinstance(exc, helper_error)
            else "GitHub App token helper failed"
        )
        message = message.replace(
            "log in with your workstation user (workstation-<handle>) that can read this path",
            "log in with your workstation user (workstation-<handle>) that can read this path "
            "(admin/break-glass actions use operator)",
        )
        raise TokenHelperError(message) from None
    if (
        not isinstance(token, str)
        or not TOKEN_RE.match(token)
        or any(ch.isspace() for ch in token)
    ):
        raise TokenHelperError("helper did not return a ghs_ installation token")
    issued_at = int(time.time() if now is None else now)
    return {"token": token, "expires_at": issued_at + TOKEN_LIFETIME_SECONDS}


def parse_args(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", required=True, help="owner/repository for the installation")
    parser.add_argument(
        "--openbao-path",
        default=os.environ.get("AGENT_GITHUB_APP_PATH", ""),
        help="OpenBao path with app_id and github_app_pem (default: $AGENT_GITHUB_APP_PATH)",
    )
    parser.add_argument(
        "--api-url",
        default=os.environ.get("GITHUB_API_URL", ""),
        help="GitHub API base URL",
    )
    parser.add_argument(
        "--approle-token-stdin",
        action="store_true",
        help="Read the short-lived OpenBao AppRole token JSON from stdin",
    )
    args = parser.parse_args(argv)
    if not args.openbao_path:
        raise TokenHelperError("--openbao-path or AGENT_GITHUB_APP_PATH is required")
    validate_repo(args.repo)
    validate_openbao_path(args.openbao_path)
    return args


def main(argv=None):
    try:
        args = parse_args(argv)
        openbao_token = read_approle_token() if args.approle_token_stdin else None
        result = mint_token(
            args.repo,
            args.openbao_path,
            api_url=args.api_url or None,
            openbao_token=openbao_token,
        )
    except TokenHelperError as exc:
        print("github-app-token: " + str(exc), file=sys.stderr)
        return 2
    print(json.dumps(result, separators=(",", ":")))
    return 0


if __name__ == "__main__":
    sys.exit(main())
